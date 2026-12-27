/**
 * Dataset Expansion Script
 *
 * Generates synthetic incident data across multiple domains:
 * - Database (connection pool, deadlock, slow query)
 * - Network (timeout, DNS, socket)
 * - CPU (high load, thread exhaustion)
 * - Memory (OOM, heap leak, GC)
 * - Disk (IO, space, corruption)
 * - Auth (permission, token, rate limit)
 * - API (5xx, gateway, rate limiting)
 *
 * Output: normalized incidents with embeddings
 */

const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');
const { generateEmbedding } = require('./services/embeddingService');
const { buildIncidentText } = require('./services/retrievalService');

const DATA_DIR = path.join(__dirname, 'data');
const PROCESSED_DIR = path.join(DATA_DIR, 'processed');
const INCIDENTS_PATH = path.join(PROCESSED_DIR, 'incidents.json');

// Domain templates
const DOMAIN_TEMPLATES = {
  database: [
    {
      error: 'Connection pool exhausted: timeout waiting for connection after 30s',
      message: 'Unable to acquire JDBC connection from pool',
      cause: 'Connection pool size too small for request volume',
      solution: 'Increase max pool size and enable connection leak detection',
      severity: 'high',
      tags: ['database', 'connection', 'pool'],
    },
    {
      error: 'Deadlock detected in transaction',
      message: 'Transaction rolled back due to deadlock',
      cause: 'Concurrent updates to same rows without proper locking',
      solution: 'Implement retry logic with exponential backoff',
      severity: 'high',
      tags: ['database', 'deadlock', 'transaction'],
    },
    {
      error: 'Query timeout: SELECT exceeded 30s limit',
      message: 'Slow query detected on users table',
      cause: 'Missing index on frequently queried column',
      solution: 'Add composite index and optimize query plan',
      severity: 'medium',
      tags: ['database', 'performance', 'query'],
    },
    {
      error: 'Database replica lagging behind primary',
      message: 'Read replica 30s behind primary',
      cause: 'Heavy write workload not being replicated',
      solution: 'Check replication threads and network connectivity',
      severity: 'medium',
      tags: ['database', 'replication', 'lag'],
    },
  ],

  network: [
    {
      error: 'SocketTimeoutException: Read timed out',
      message: 'Connection to payment-gateway timed out after 5000ms',
      cause: 'Network congestion or downstream service degradation',
      solution: 'Implement circuit breaker and retry with backoff',
      severity: 'high',
      tags: ['network', 'timeout', 'circuit-breaker'],
    },
    {
      error: 'DNS resolution failed for api.partner.com',
      message: 'Unable to resolve external service hostname',
      cause: 'DNS server misconfiguration or network partition',
      solution: 'Check /etc/resolv.conf and DNS server health',
      severity: 'critical',
      tags: ['network', 'dns', 'resolution'],
    },
    {
      error: 'Connection reset by peer',
      message: 'TCP connection unexpectedly closed by remote host',
      cause: 'Idle connection timeout on load balancer',
      solution: 'Enable TCP keepalive and adjust LB timeout settings',
      severity: 'medium',
      tags: ['network', 'tcp', 'keepalive'],
    },
  ],

  cpu: [
    {
      error: 'Thread pool exhaustion',
      message: 'All 100 worker threads busy, rejecting new tasks',
      cause: 'CPU-bound task saturation, insufficient thread pool size',
      solution: 'Scale horizontally and optimize CPU-intensive operations',
      severity: 'high',
      tags: ['cpu', 'thread', 'pool'],
    },
    {
      error: 'CPU saturation at 98% for 5+ minutes',
      message: 'Process CPU usage exceeds threshold',
      cause: 'N+1 query pattern causing excessive DB load',
      solution: 'Implement query batching and add caching layer',
      severity: 'high',
      tags: ['cpu', 'load', 'performance'],
    },
    {
      error: 'Process stuck in infinite loop',
      message: 'CPU spike detected in worker process',
      cause: 'Unhandled edge case in parsing logic',
      solution: 'Add input validation and circuit breaker',
      severity: 'critical',
      tags: ['cpu', 'loop', 'bug'],
    },
  ],

  memory: [
    {
      error: 'OutOfMemoryError: Java heap space',
      message: 'JVM heap exhausted, triggering GC thrashing',
      cause: 'Memory leak in caching layer (unbounded HashMap)',
      solution: 'Implement LRU cache with size limits and TTL',
      severity: 'critical',
      tags: ['memory', 'oom', 'heap'],
    },
    {
      error: 'Container memory limit exceeded',
      message: 'K8s pod killed due to memory limit breach',
      cause: 'Large batch processing job exceeding 2Gi limit',
      solution: 'Increase memory limit and implement streaming',
      severity: 'high',
      tags: ['memory', 'container', 'kubernetes'],
    },
    {
      error: 'Memory fragmentation detected',
      message: 'Native memory usage growing unbounded',
      cause: 'Direct ByteBuffer leaks in Netty pipeline',
      solution: 'Upgrade Netty version and enable buffer pooling',
      severity: 'high',
      tags: ['memory', 'leak', 'native'],
    },
  ],

  disk: [
    {
      error: 'No space left on device',
      message: 'Disk usage > 95% on /var/log partition',
      cause: 'Log rotation not configured, logs accumulating',
      solution: 'Configure logrotate and add disk monitoring alert',
      severity: 'critical',
      tags: ['disk', 'space', 'logs'],
    },
    {
      error: 'Disk I/O latency > 500ms',
      message: 'Slow disk writes causing transaction delays',
      cause: 'EBS volume at maximum IOPS capacity',
      solution: 'Provision higher IOPS volume and implement async writes',
      severity: 'high',
      tags: ['disk', 'io', 'latency'],
    },
    {
      error: 'File descriptor limit reached',
      message: 'Cannot open new socket: Too many open files',
      cause: 'File descriptor leak in file upload handler',
      solution: 'Ensure streams are properly closed in finally blocks',
      severity: 'high',
      tags: ['disk', 'fd', 'leak'],
    },
  ],

  auth: [
    {
      error: 'Invalid JWT token: signature expired',
      message: 'Authentication failed: token expired at 2024-01-01T00:00:00Z',
      cause: 'Clock skew between auth service and resource server',
      solution: 'Synchronize clocks via NTP and add clock skew tolerance',
      severity: 'high',
      tags: ['auth', 'jwt', 'token'],
    },
    {
      error: 'Permission denied: insufficient scope',
      message: 'User lacks required role: admin',
      cause: 'RBAC policy not updated after role change',
      solution: 'Refresh user permissions cache on role update',
      severity: 'medium',
      tags: ['auth', 'rbac', 'permission'],
    },
    {
      error: 'Too many authentication attempts',
      message: 'Account locked after 5 failed login attempts',
      cause: 'Brute force attack or credential stuffing',
      solution: 'Implement CAPTCHA and progressive delay',
      severity: 'high',
      tags: ['auth', 'security', 'rate-limit'],
    },
  ],

  api: [
    {
      error: 'HTTP 502 Bad Gateway',
      message: 'Upstream service unavailable, connection refused',
      cause: 'Downstream service crashed or not running',
      solution: 'Check service health and restart if needed',
      severity: 'high',
      tags: ['api', '502', 'upstream'],
    },
    {
      error: 'HTTP 429 Too Many Requests',
      message: 'Rate limit exceeded: 1000 requests/minute',
      cause: 'Burst traffic from misconfigured client',
      solution: 'Implement client-side rate limiting and exponential backoff',
      severity: 'medium',
      tags: ['api', 'rate-limit', '429'],
    },
    {
      error: 'HTTP 503 Service Unavailable',
      message: 'Service in maintenance mode, rejecting requests',
      cause: 'Scheduled maintenance or deployment',
      solution: 'Wait for maintenance completion or check service status',
      severity: 'medium',
      tags: ['api', '503', 'maintenance'],
    },
  ],
};

const SERVICES = ['api-gateway', 'auth-service', 'database', 'cache-service', 'worker-service', 'hdfs'];

function generateIncidentsFromDomain(domain, count) {
  const templates = DOMAIN_TEMPLATES[domain];
  const incidents = [];

  for (let i = 0; i < count; i++) {
    const template = templates[Math.floor(Math.random() * templates.length)];

    // Vary service
    const service = domain === 'memory' || domain === 'cpu'
      ? 'worker-service'
      : domain === 'database' || domain === 'disk'
      ? 'database'
      : domain === 'network' || domain === 'auth'
      ? 'api-gateway'
      : SERVICES[Math.floor(Math.random() * SERVICES.length)];

    // Vary timestamp (last 30 days)
    const daysAgo = Math.floor(Math.random() * 30);
    const timestamp = new Date();
    timestamp.setDate(timestamp.getDate() - daysAgo);
    timestamp.setHours(Math.floor(Math.random() * 24));
    timestamp.setMinutes(Math.floor(Math.random() * 60));

    const incident = {
      id: uuidv4(),
      service,
      error: template.error,
      message: template.message,
      cause: template.cause,
      solution: template.solution,
      severity: template.severity,
      tags: template.tags,
      level: template.severity === 'critical' || template.severity === 'high' ? 'error' : 'warning',
      error_type: extractErrorType(template.error),
      context: `Domain: ${domain}. Severity: ${template.severity}. Additional context for similar incident.`,
      root_cause: template.cause,
      prevention: `Monitor for ${template.tags[0]}-related issues and set up automated alerts.`,
      source: 'synthetic',
      timestamp: timestamp.toISOString(),
      created_at: timestamp.toISOString(),
    };

    // Generate text for embedding
    incident.text = buildIncidentText(incident);

    incidents.push(incident);
  }

  return incidents;
}

function extractErrorType(error) {
  const lower = error.toLowerCase();
  if (lower.includes('timeout')) return 'TimeoutError';
  if (lower.includes('connection') || lower.includes('socket')) return 'ConnectionError';
  if (lower.includes('oom') || lower.includes('memory')) return 'OutOfMemoryError';
  if (lower.includes('deadlock')) return 'DeadlockError';
  if (lower.includes('permission')) return 'PermissionDenied';
  if (lower.includes('disk') || lower.includes('space')) return 'DiskSpaceError';
  return 'Unknown';
}

async function expandDataset() {
  // Load existing
  let incidents = [];
  try {
    if (fs.existsSync(INCIDENTS_PATH)) {
      incidents = JSON.parse(fs.readFileSync(INCIDENTS_PATH, 'utf8'));
      console.log(`[expand] Loaded ${incidents.length} existing incidents`);
    }
  } catch (e) {
    console.log('[expand] No existing incidents, starting fresh');
  }

  const existingCount = incidents.length;
  const targetTotal = 500;
  const toGenerate = Math.max(0, targetTotal - existingCount);

  console.log(`[expand] Current: ${existingCount}, Target: ${targetTotal}, To generate: ${toGenerate}`);

  if (toGenerate === 0) {
    console.log('[expand] Dataset already at target size');
  } else {
    // Distribute generation across domains
    const domainCounts = {
      database: 80,
      network: 70,
      cpu: 70,
      memory: 70,
      disk: 60,
      auth: 60,
      api: 60,
    };

    let totalGenerated = 0;
    for (const [domain, count] of Object.entries(domainCounts)) {
      if (totalGenerated >= toGenerate) break;

      const actualCount = Math.min(count, toGenerate - totalGenerated);
      const domainIncidents = generateIncidentsFromDomain(domain, actualCount);
      incidents.push(...domainIncidents);
      totalGenerated += domainIncidents.length;

      console.log(`[expand] Generated ${domainIncidents.length} ${domain} incidents`);
    }

    console.log(`[expand] Total incidents: ${incidents.length}`);
  }

  // Generate embeddings for all incidents (existing + new)
  console.log('[expand] Ensuring embeddings for all incidents...');
  const { ensureCollectionEmbeddings } = require('./services/embeddingService');

  const batchSize = 50;
  let totalRegenerated = 0;
  for (let i = 0; i < incidents.length; i += batchSize) {
    const batch = incidents.slice(i, i + batchSize);
    const result = await ensureCollectionEmbeddings(
      'incidents',
      batch,
      (item) => item.text,
      (updated) => {
        // Update incidents array
        incidents.splice(i, batch.length, ...updated);
        // Persist
        fs.writeFileSync(INCIDENTS_PATH, JSON.stringify(incidents, null, 2));
      }
    );
    totalRegenerated += result.regenerated;
    console.log(`[expand] Processed batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(incidents.length / batchSize)} (regenerated: ${result.regenerated})`);
  }

  // Save final dataset
  fs.writeFileSync(INCIDENTS_PATH, JSON.stringify(incidents, null, 2));
  console.log(`[expand] Dataset saved. Total: ${incidents.length}, Regenerated embeddings: ${totalRegenerated}`);

  // Rebuild vector index
  console.log('[expand] Rebuilding vector index...');
  const { buildVectorIndex } = require('./services/vectorStore');
  buildVectorIndex();

  return incidents;
}

// Run if called directly
if (require.main === module) {
  expandDataset()
    .then(() => console.log('[expand] Complete'))
    .catch(err => {
      console.error('[expand] Failed:', err);
      process.exit(1);
    });
}

module.exports = {
  generateIncidentsFromDomain,
  expandDataset,
  DOMAIN_TEMPLATES,
};
