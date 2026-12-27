const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

const INCIDENTS_PATH = path.join(__dirname, '..', 'data', 'incidents.json');

const SYNTHETIC_INCIDENTS = [
  {
    error: "Database connection timeout after 5000ms",
    service: "Database",
    context: "Database connection timeout after 5000ms - could not acquire connection from pool",
    cause: "Database connection pool exhausted or database overloaded",
    solution: "Increase connection pool size, optimize slow queries, check database load",
    severity: "high",
    tags: ["database", "timeout", "connection-pool"],
    source: "synthetic"
  },
  {
    error: "Failed to connect to database: connection refused",
    service: "Database",
    context: "Failed to connect to database: connection refused on port 5432",
    cause: "Database server not running or network connectivity issue",
    solution: "Verify database is running, check network/firewall rules",
    severity: "high",
    tags: ["database", "connection", "network"],
    source: "synthetic"
  },
  {
    error: "SQL query timeout after 30000ms",
    service: "Database",
    context: "SQL query timeout - SELECT * FROM large_table took longer than 30s",
    cause: "Slow query or missing index on large table",
    solution: "Add indexes, optimize query, increase timeout or paginate results",
    severity: "medium",
    tags: ["database", "timeout", "performance"],
    source: "synthetic"
  },
  {
    error: "Database deadlock detected",
    service: "Database",
    context: "Transaction deadlock detected between two concurrent operations",
    cause: "Concurrent transactions competing for same rows in different order",
    solution: "Reorder transaction operations consistently, implement retry logic",
    severity: "high",
    tags: ["database", "deadlock", "concurrency"],
    source: "synthetic"
  },
  {
    error: "Connection pool exhausted - max 100 connections reached",
    service: "Database",
    context: "Cannot acquire connection from pool: max pool size reached",
    cause: "Connection leak or insufficient pool size for workload",
    solution: "Check for connection leaks, increase pool size, implement connection timeout",
    severity: "high",
    tags: ["database", "connection-pool", "resource"],
    source: "synthetic"
  },
  {
    error: "Network socket timeout: no data received",
    service: "Network",
    context: "Network socket timeout after 30000ms - remote host not responding",
    cause: "Network latency or remote service down",
    solution: "Check network connectivity, verify remote service health, increase timeout",
    severity: "medium",
    tags: ["network", "timeout", "socket"],
    source: "synthetic"
  },
  {
    error: "DNS resolution failed for hostname",
    service: "Network",
    context: "DNS lookup failed: getaddrinfo ENOTFOUND api.example.com",
    cause: "DNS server issue or hostname typo",
    solution: "Verify hostname, check DNS configuration, add to /etc/hosts if needed",
    severity: "medium",
    tags: ["network", "dns", "connectivity"],
    source: "synthetic"
  },
  {
    error: "TCP connection reset by peer",
    service: "Network",
    context: "Connection reset by peer - remote closed connection unexpectedly",
    cause: "Remote service crash, firewall reset, or network instability",
    solution: "Check remote service logs, verify firewall rules, implement retry with backoff",
    severity: "medium",
    tags: ["network", "tcp", "connection"],
    source: "synthetic"
  },
  {
    error: "SSL handshake timeout",
    service: "Network",
    context: "SSL handshake timeout - TLS connection could not be established",
    cause: "Certificate issue, incorrect TLS version, or network latency",
    solution: "Verify SSL certificates, check TLS configuration, increase timeout",
    severity: "medium",
    tags: ["network", "ssl", "tls", "security"],
    source: "synthetic"
  },
  {
    error: "HTTP 504 Gateway Timeout",
    service: "Network",
    context: "Gateway timeout - upstream server took too long to respond",
    cause: "Upstream service slow or overloaded",
    solution: "Check upstream service performance, increase gateway timeout, scale service",
    severity: "medium",
    tags: ["network", "http", "timeout", "gateway"],
    source: "synthetic"
  },
  {
    error: "CPU usage at 100% - process unresponsive",
    service: "CPU",
    context: "CPU usage reached 100% - main thread blocked",
    cause: "Infinite loop, CPU-intensive operation, or insufficient resources",
    solution: "Profile CPU usage, optimize hot code paths, add circuit breakers",
    severity: "high",
    tags: ["cpu", "performance", "resource"],
    source: "synthetic"
  },
  {
    error: "High CPU load average: 8.0 on 4-core system",
    service: "CPU",
    context: "Load average 8.0 exceeds core count - system overloaded",
    cause: "Too many concurrent requests or CPU-bound workload",
    solution: "Scale horizontally, optimize CPU-intensive operations, implement autoscaling",
    severity: "medium",
    tags: ["cpu", "load", "performance"],
    source: "synthetic"
  },
  {
    error: "Thread pool exhausted - cannot create more threads",
    service: "CPU",
    context: "Thread pool exhausted - max 200 threads in use",
    cause: "Thread leak, blocking operations in thread pool, or pool size too small",
    solution: "Check for thread leaks, increase pool size, use async operations",
    severity: "high",
    tags: ["cpu", "thread", "resource"],
    source: "synthetic"
  },
  {
    error: "OutOfMemoryError: Java heap space",
    service: "Memory",
    context: "OutOfMemoryError: Java heap space - cannot allocate 256MB",
    cause: "Memory leak, insufficient heap size, or large data in memory",
    solution: "Increase heap size, fix memory leak, optimize memory usage",
    severity: "high",
    tags: ["memory", "oom", "java", "heap"],
    source: "synthetic"
  },
  {
    error: "Out of memory: cannot allocate buffer",
    service: "Memory",
    context: "Out of memory - failed to allocate 1GB buffer",
    cause: "Insufficient memory or memory fragmentation",
    solution: "Reduce memory usage, increase available memory, optimize data structures",
    severity: "high",
    tags: ["memory", "buffer", "resource"],
    source: "synthetic"
  },
  {
    error: "GC overhead limit exceeded",
    service: "Memory",
    context: "Garbage collection overhead limit exceeded - spending too much time in GC",
    cause: "Memory leak or insufficient heap for workload",
    solution: "Increase heap size, fix memory leaks, tune GC settings",
    severity: "high",
    tags: ["memory", "gc", "java", "performance"],
    source: "synthetic"
  },
  {
    error: "Memory leak detected in application",
    service: "Memory",
    context: "Memory usage continuously growing over past 24 hours",
    cause: "Object reference leak, unbounded cache, or resource not released",
    solution: "Profile memory usage, fix leak, implement proper cleanup",
    severity: "high",
    tags: ["memory", "leak", "performance"],
    source: "synthetic"
  },
  {
    error: "Pod memory limit exceeded - OOMKilled",
    service: "Memory",
    context: "Container killed due to memory limit - OOMKilled status",
    cause: "Container exceeded memory limit in Kubernetes",
    solution: "Increase memory limit, optimize memory usage, implement memory limits properly",
    severity: "high",
    tags: ["memory", "kubernetes", "oom", "container"],
    source: "synthetic"
  },
  {
    error: "Application restart due to excessive memory usage",
    service: "Memory",
    context: "Process restarted due to memory pressure - using 95% of available RAM",
    cause: "Memory leak or insufficient memory allocation",
    solution: "Profile memory, fix leak, increase available memory",
    severity: "high",
    tags: ["memory", "restart", "resource"],
    source: "synthetic"
  },
  {
    error: "Database connection pool leak detected",
    service: "Database",
    context: "Connection pool leak - connections not being returned properly",
    cause: "Code not closing database connections in finally block",
    solution: "Ensure connections are always closed, use try-with-resources",
    severity: "high",
    tags: ["database", "connection-pool", "leak"],
    source: "synthetic"
  },
  {
    error: "PostgreSQL too many connections",
    service: "Database",
    context: "FATAL: remaining connection slots are reserved for non-replication superuser connections",
    cause: "Too many concurrent connections to PostgreSQL",
    solution: "Use connection pooling, reduce connection pool size, increase max_connections",
    severity: "high",
    tags: ["database", "postgres", "connection"],
    source: "synthetic"
  },
  {
    error: "MongoDB server selection timeout",
    service: "Database",
    context: "MongoServerSelectionError: Server selection timed out after 30000ms",
    cause: "All MongoDB servers down or network issue",
    solution: "Check MongoDB cluster health, verify network connectivity",
    severity: "high",
    tags: ["database", "mongodb", "timeout"],
    source: "synthetic"
  },
  {
    error: "Redis connection refused - could not connect to port 6379",
    service: "Cache",
    context: "Redis connection refused - service not running",
    cause: "Redis server not running or misconfigured",
    solution: "Start Redis server, check configuration, verify network",
    severity: "high",
    tags: ["cache", "redis", "connection"],
    source: "synthetic"
  },
  {
    error: "Redis out of memory - maxmemory reached",
    service: "Cache",
    context: "OOM command not allowed when used memory > maxmemory",
    cause: "Redis used memory exceeded configured maxmemory",
    solution: "Increase maxmemory, configure eviction policy, add more Redis instances",
    severity: "medium",
    tags: ["cache", "redis", "memory", "oom"],
    source: "synthetic"
  },
  {
    error: "HTTP request failed: connection reset",
    service: "Network",
    context: "Error: connect ECONNRESET - connection reset by server",
    cause: "Server crashed, firewall dropped connection, or network issue",
    solution: "Check server health, verify firewall, implement retry logic",
    severity: "medium",
    tags: ["network", "http", "connection"],
    source: "synthetic"
  },
  {
    error: "Request timeout after 10s",
    service: "Network",
    context: "Request timeout - upstream did not respond in time",
    cause: "Slow upstream service or network latency",
    solution: "Increase timeout, check upstream performance, implement circuit breaker",
    severity: "medium",
    tags: ["network", "timeout", "http"],
    source: "synthetic"
  },
  {
    error: "Disk I/O wait high - disk bottleneck",
    service: "Disk",
    context: "High iowait (60%) - disk is the bottleneck",
    cause: "Slow disk, too many I/O operations, or disk near capacity",
    solution: "Use faster disk (SSD), optimize I/O patterns, add more disk throughput",
    severity: "medium",
    tags: ["disk", "io", "performance"],
    source: "synthetic"
  },
  {
    error: "No space left on device",
    service: "Disk",
    context: "ENOSPC: no space left on device, write failed",
    cause: "Disk partition full",
    solution: "Clean up old files, add more storage, implement disk usage monitoring",
    severity: "high",
    tags: ["disk", "storage", "space"],
    source: "synthetic"
  },
  {
    error: "Disk quota exceeded",
    service: "Disk",
    context: "EDQUOT: disk quota exceeded for user app",
    cause: "User or filesystem quota reached",
    solution: "Increase quota, clean up files, review disk usage",
    severity: "medium",
    tags: ["disk", "quota", "storage"],
    source: "synthetic"
  },
  {
    error: "Too many open files",
    service: "System",
    context: "EMFILE: too many open files - ulimit reached",
    cause: "File descriptor leak or ulimit too low",
    solution: "Increase ulimit, check for file descriptor leaks",
    severity: "high",
    tags: ["system", "resource", "file"],
    source: "synthetic"
  },
  {
    error: "Kafka consumer group lag high",
    service: "Messaging",
    context: "Consumer lag exceeded 10000 messages - processing cannot keep up",
    cause: "Slow consumer, insufficient partitions, or processing bottleneck",
    solution: "Add consumers, optimize processing, increase partitions",
    severity: "medium",
    tags: ["messaging", "kafka", "lag"],
    source: "synthetic"
  },
  {
    error: "RabbitMQ connection lost",
    service: "Messaging",
    context: "Connection to RabbitMQ lost - broker may be down",
    cause: "RabbitMQ broker failure or network partition",
    solution: "Check RabbitMQ health, verify network, reconnect automatically",
    severity: "high",
    tags: ["messaging", "rabbitmq", "connection"],
    source: "synthetic"
  },
  {
    error: "API rate limit exceeded",
    service: "API",
    context: "HTTP 429 Too Many Requests - rate limit exceeded",
    cause: "Too many requests in short time period",
    solution: "Implement exponential backoff, use caching, increase rate limit",
    severity: "medium",
    tags: ["api", "rate-limit", "http"],
    source: "synthetic"
  },
  {
    error: "Authentication token expired",
    service: "Auth",
    context: "401 Unauthorized - JWT token has expired",
    cause: "Token lifetime expired, not refreshed in time",
    solution: "Implement token refresh, increase token lifetime, re-authenticate",
    severity: "medium",
    tags: ["auth", "jwt", "token"],
    source: "synthetic"
  },
  {
    error: "Service unavailable: circuit breaker open",
    service: "Resilience",
    context: "Circuit breaker is open - preventing cascading failures",
    cause: "Downstream service failing, circuit breaker protecting system",
    solution: "Check downstream service, wait for recovery, implement fallback",
    severity: "high",
    tags: ["resilience", "circuit-breaker", "fault-tolerance"],
    source: "synthetic"
  },
  {
    error: "Kubernetes pod crash loop backoff",
    service: "Kubernetes",
    context: "Pod repeatedly crashing and restarting - crashLoopBackOff status",
    cause: "Application error, missing config, or resource issue",
    solution: "Check pod logs, verify config, increase resource limits",
    severity: "high",
    tags: ["kubernetes", "pod", "crash"],
    source: "synthetic"
  },
  {
    error: "Container image pull failed",
    service: "Kubernetes",
    context: "Failed to pull container image - image may not exist",
    cause: "Invalid image name, registry auth issue, or network problem",
    solution: "Verify image exists, check registry credentials, check network",
    severity: "high",
    tags: ["kubernetes", "container", "image"],
    source: "synthetic"
  },
  {
    error: "ELASTICSEARCH cluster health red",
    service: "Search",
    context: "Elasticsearch cluster status red - primary shards unassigned",
    cause: "Node failure, disk space issue, or cluster split brain",
    solution: "Check node health, add nodes, fix shard allocation",
    severity: "high",
    tags: ["elasticsearch", "search", "cluster"],
    source: "synthetic"
  },
  {
    error: "Prometheus alerting: high request latency",
    service: "Monitoring",
    context: "P99 latency exceeded 5000ms for /api/users endpoint",
    cause: "Slow database query, resource contention, or code inefficiency",
    solution: "Profile endpoint, optimize queries, add caching",
    severity: "medium",
    tags: ["monitoring", "latency", "performance"],
    source: "synthetic"
  }
];

function generateEmbeddingPlaceholder() {
  return Array(768).fill(0).map(() => (Math.random() * 2 - 1) * 0.5);
}

function createSyntheticIncidents() {
  const timestamp = new Date().toISOString();
  
  return SYNTHETIC_INCIDENTS.map(incident => ({
    id: randomUUID(),
    source_line_id: null,
    source_event_id: null,
    error: incident.error,
    service: incident.service,
    context: incident.context,
    cause: incident.cause,
    root_cause: incident.cause,
    solution: incident.solution,
    prevention: `Monitor ${incident.service.toLowerCase()} metrics, set up alerts for ${incident.tags.join(', ')} issues`,
    severity: incident.severity,
    level: incident.severity === 'high' ? 'error' : incident.severity === 'medium' ? 'warning' : 'info',
    confidence: incident.severity === 'high' ? '82%' : incident.severity === 'medium' ? '68%' : '54%',
    source: incident.source,
    related_ids: [],
    metadata: {},
    feedback: { helpful: 0, notHelpful: 0 },
    tags: incident.tags,
    message: incident.context,
    text: `${incident.error} ${incident.context}`.trim(),
    created_at: timestamp,
    timestamp: timestamp,
    embedding: generateEmbeddingPlaceholder()
  }));
}

async function main() {
  if (!fs.existsSync(INCIDENTS_PATH)) {
    console.error('[error] Incidents file not found:', INCIDENTS_PATH);
    process.exit(1);
  }

  const existingData = fs.readFileSync(INCIDENTS_PATH, 'utf8');
  let existingIncidents = [];
  
  try {
    existingIncidents = JSON.parse(existingData);
  } catch (error) {
    console.error('[error] Failed to parse existing incidents:', error.message);
    process.exit(1);
  }

  const existingTags = new Set(existingIncidents.flatMap(inc => inc.tags || []));
  const newIncidents = createSyntheticIncidents();
  
  const filteredNew = newIncidents.filter(inc => {
    const hasNewTag = inc.tags.some(tag => !existingTags.has(tag));
    return hasNewTag;
  });
  
  console.log(`[info] Adding ${filteredNew.length} new multi-domain incidents (filtered for new tags)`);
  
  const updatedIncidents = [...existingIncidents, ...filteredNew];
  
  fs.writeFileSync(INCIDENTS_PATH, JSON.stringify(updatedIncidents, null, 2));
  console.log(`[done] Updated incidents.json with ${updatedIncidents.length} total incidents`);
}

if (require.main === module) {
  main().catch(error => {
    console.error('[error]', error.message);
    process.exit(1);
  });
}

module.exports = { createSyntheticIncidents, SYNTHETIC_INCIDENTS };