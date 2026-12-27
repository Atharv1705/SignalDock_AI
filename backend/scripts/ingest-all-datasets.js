/**
 * ingest-all-datasets.js
 * Ingests all 15 structured CSV log datasets from data/raw/ into a unified
 * incidents.json in data/processed/.
 *
 * Usage:
 *   node scripts/ingest-all-datasets.js [--limit N] [--merge]
 *   --limit N   Max incidents per source file (default 150)
 *   --merge     Merge with existing processed/incidents.json
 */
'use strict';
const fs      = require('fs');
const path    = require('path');
const axios   = require('axios');
const { randomUUID } = require('crypto');

const args    = process.argv.slice(2);
const LIMIT   = parseInt(args[args.indexOf('--limit') + 1], 10) || 150;
const MERGE   = args.includes('--merge');
// --embed flag: generate embeddings during ingestion (requires Ollama running)
const EMBED   = args.includes('--embed');
const RAW_DIR  = path.join(__dirname, '..', 'data', 'raw');
const OUT_FILE = path.join(__dirname, '..', 'data', 'processed', 'incidents.json');

// Ollama config (mirrors embeddingService.js)
const OLLAMA_BASE_URL    = process.env.OLLAMA_BASE_URL    || 'http://localhost:11434';
const EMBEDDING_MODEL    = process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text';
const EMBEDDING_DIM      = 768;
const EMBED_CONCURRENCY  = 8;   // parallel requests to Ollama
const EMBED_BATCH_SIZE   = 50;  // save to disk every N embeddings

// ── Dataset definitions ──────────────────────────────────────────────────────
const DATASETS = [
  { file:'Android_2k.log_structured.csv',    source:'android',    service:'android-system',           domain:'mobile',      getLevel:r=>nl(r.Level),                              getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||'' },
  { file:'Apache_2k.log_structured.csv',     source:'apache',     service:'apache-httpd',             domain:'network',     getLevel:r=>nl(r.Level),                              getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>'' },
  { file:'Hadoop_2k.log_structured.csv',     source:'hadoop',     service:'hadoop',                   domain:'distributed', getLevel:r=>nl(r.Level),                              getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||r.Process||'' },
  { file:'HDFS_2k.log_structured.csv',       source:'hdfs',       service:'hdfs',                     domain:'storage',     getLevel:r=>nl(r.Level),                              getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||'' },
  { file:'HealthApp_2k.log_structured.csv',  source:'healthapp',  service:'health-app',               domain:'application', getLevel:_r=>'info',                                  getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||'' },
  { file:'HPC_2k.log_structured.csv',        source:'hpc',        service:'hpc-cluster',              domain:'compute',     getLevel:r=>nl(r.Flag||r.State||''),                  getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||r.Node||'' },
  { file:'Linux_2k.log_structured.csv',      source:'linux',      service:'linux-kernel',             domain:'os',          getLevel:r=>nl(r.Level),                              getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||'' },
  { file:'Mac_2k.log_structured.csv',        source:'mac',        service:'macos-system',             domain:'os',          getLevel:_r=>'info',                                  getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||'' },
  { file:'OpenSSH_2k.log_structured.csv',    source:'openssh',    service:'ssh-server',               domain:'auth',        getLevel:_r=>'info',                                  getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||'' },
  { file:'OpenStack_2k.log_structured.csv',  source:'openstack',  service:'openstack',                domain:'cloud',       getLevel:r=>nl(r.Level),                              getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||'' },
  { file:'Proxifier_2k.log_structured.csv',  source:'proxifier',  service:'proxy-service',            domain:'network',     getLevel:_r=>'info',                                  getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Program||'' },
  { file:'Spark_2k.log_structured.csv',      source:'spark',      service:'apache-spark',             domain:'distributed', getLevel:r=>nl(r.Level),                              getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||'' },
  { file:'Thunderbird_2k.log_structured.csv',source:'thunderbird',service:'thunderbird-supercomputer',domain:'compute',     getLevel:r=>nl(r.Level||(r.Label==='-1'?'error':'')), getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||r.Location||'' },
  { file:'Windows_2k.log_structured.csv',    source:'windows',    service:'windows-system',           domain:'os',          getLevel:r=>nl(r.Level),                              getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||'' },
  { file:'Zookeeper_2k.log_structured.csv',  source:'zookeeper',  service:'zookeeper',                domain:'distributed', getLevel:r=>nl(r.Level),                              getContent:r=>r.Content||r.EventTemplate||'', getComponent:r=>r.Component||r.Node||'' },
];

// ── RCA knowledge base ───────────────────────────────────────────────────────
const RCA = [
  { kw:['authentication failure','invalid user','failed password','unauthorized','permission denied','invalid credentials','brute force'],
    root_cause:'Authentication failure due to invalid credentials or brute-force attempt.',
    solution:'Block the offending IP, rotate credentials, and review PAM/SSH configuration.',
    prevention:'Enable fail2ban, enforce MFA, and audit SSH access logs regularly.',
    severity:'high', tags:['auth','security'] },
  { kw:['connection refused','connection reset','connection timed out','no route to host','network unreachable','connection error'],
    root_cause:'Network connectivity failure — target service is unreachable or refusing connections.',
    solution:'Verify the target service is running, check firewall rules, and inspect network routing.',
    prevention:'Implement health checks, circuit breakers, and alerting on connection error rates.',
    severity:'high', tags:['network','connectivity'] },
  { kw:['timeout','timed out','deadline exceeded','request timeout','socket timeout','notification time out'],
    root_cause:'Request or operation exceeded the configured timeout threshold.',
    solution:'Increase timeout limits, optimise slow operations, and scale the service.',
    prevention:'Set SLO-based timeout budgets and alert on p99 latency breaches.',
    severity:'medium', tags:['performance','timeout'] },
  { kw:['out of memory','outofmemoryerror','heap space','gc overhead','cannot allocate memory',' oom '],
    root_cause:'Process exhausted available memory — heap overflow or memory leak detected.',
    solution:'Restart the affected process, increase heap/container memory limits, and profile for leaks.',
    prevention:'Set memory limits with headroom, enable GC monitoring, and add OOM alerting.',
    severity:'high', tags:['memory','resource'] },
  { kw:['disk full','no space left','disk failure','i/o error','storage error','missing block','under-replicated'],
    root_cause:'Disk or storage subsystem failure — insufficient space or I/O error.',
    solution:'Free disk space, replace failing disks, and rebalance storage across nodes.',
    prevention:'Monitor disk utilisation with alerts at 80% and 90% thresholds.',
    severity:'high', tags:['disk','storage'] },
  { kw:['cpu','high load','load average','processor throttle','overload'],
    root_cause:'CPU saturation causing degraded performance or service throttling.',
    solution:'Scale horizontally, identify CPU-intensive processes, and optimise hot code paths.',
    prevention:'Alert on sustained CPU usage above 80% and pre-scale before traffic peaks.',
    severity:'medium', tags:['cpu','performance'] },
  { kw:['deadlock','transaction rollback','connection pool exhausted','db error','sql error','query failed'],
    root_cause:'Database error — query failure, deadlock, or connection pool exhaustion.',
    solution:'Kill blocking queries, increase connection pool size, and optimise slow queries.',
    prevention:'Monitor query latency, set connection pool limits, and add deadlock detection.',
    severity:'high', tags:['database','performance'] },
  { kw:['replication','replica','under-replicated','missing block','sync failed','replicate'],
    root_cause:'Data replication failure — blocks or replicas are missing or out of sync.',
    solution:'Trigger replication repair, verify node health, and check available disk space.',
    prevention:'Monitor replication factor and alert on under-replicated blocks.',
    severity:'medium', tags:['replication','storage'] },
  { kw:['crash','killed','segfault','core dump','fatal error','abort','panic','unhandled exception'],
    root_cause:'Service process crashed due to unhandled exception, segfault, or fatal error.',
    solution:'Restart the service, collect core dumps, and analyse stack traces for root cause.',
    prevention:'Add crash monitoring, automatic restart policies, and exception alerting.',
    severity:'high', tags:['crash','reliability'] },
  { kw:['ssl','tls','certificate','handshake failed','expired cert','cert error'],
    root_cause:'SSL/TLS certificate error — expired, invalid, or misconfigured certificate.',
    solution:'Renew or replace the certificate and verify the certificate chain.',
    prevention:"Automate certificate renewal and alert 30 days before expiry.",
    severity:'high', tags:['ssl','security'] },
  { kw:['node down','node failure','host unreachable','heartbeat lost','lost contact','node lost'],
    root_cause:'Cluster node failure — node is unreachable or has stopped sending heartbeats.',
    solution:'Investigate node health, restart the node agent, and rebalance workloads.',
    prevention:'Implement node health checks, auto-recovery, and cluster-level alerting.',
    severity:'high', tags:['cluster','reliability'] },
  { kw:['configuration error','invalid config','misconfigured','config not found','parse error','invalid parameter'],
    root_cause:'Configuration error — invalid, missing, or malformed configuration.',
    solution:'Validate and correct the configuration, then restart the affected service.',
    prevention:'Use config validation in CI/CD pipelines and version-control all configuration.',
    severity:'medium', tags:['config','reliability'] },
  { kw:['rate limit','too many requests','429','throttled','quota exceeded'],
    root_cause:'Rate limit or quota exceeded — too many requests in a given time window.',
    solution:'Implement exponential backoff, increase quota limits, or scale the service.',
    prevention:'Add client-side rate limiting, monitor API usage, and set quota alerts.',
    severity:'medium', tags:['performance','api'] },
  { kw:['service unavailable','503','502','bad gateway','upstream','downstream failure'],
    root_cause:'Upstream or downstream service is unavailable, causing cascading failures.',
    solution:'Check dependent service health, enable fallback logic, and restart if needed.',
    prevention:'Implement circuit breakers, retries with backoff, and dependency health checks.',
    severity:'high', tags:['availability','network'] },
  { kw:['leader election','quorum','split brain','consensus','vote','election timeout'],
    root_cause:'Distributed consensus failure — leader election or quorum could not be established.',
    solution:'Ensure odd number of nodes, check network partitions, and restart affected nodes.',
    prevention:'Monitor quorum health, use odd-numbered clusters, and alert on election timeouts.',
    severity:'high', tags:['cluster','distributed'] },
];
const RCA_DEFAULT = {
  root_cause:'Unexpected system event requiring investigation.',
  solution:'Review recent logs, verify service health, and restart if safe.',
  prevention:'Improve observability coverage and document this incident pattern.',
  severity:'low', tags:['system']
};

// ── Helpers ───────────────────────────────────────────────────────────────────
function nl(raw) {
  const v = (raw || '').toLowerCase().trim();
  if (['critical','fatal','crit','emerg','alert'].includes(v)) return 'critical';
  if (['error','err','severe','-1','fail'].includes(v))        return 'error';
  if (['warn','warning'].includes(v))                          return 'warning';
  if (['debug','trace','verbose'].includes(v))                 return 'debug';
  return 'info';
}

function levelToSeverity(level) {
  if (level === 'critical' || level === 'error') return 'high';
  if (level === 'warning') return 'medium';
  return 'low';
}

/**
 * Fix 2: Boost severity from content signals.
 * Even if the log level is INFO, certain keywords indicate a real problem.
 */
function boostSeverityFromContent(baseSeverity, content) {
  const lower = (content || '').toLowerCase();

  // Hard high-severity signals
  const highSignals = [
    'error', 'fail', 'failed', 'failure', 'exception', 'crash', 'fatal',
    'panic', 'abort', 'killed', 'segfault', 'oom', 'out of memory',
    'connection refused', 'connection reset', 'no route to host',
    'authentication failure', 'permission denied', 'unauthorized',
    'disk full', 'no space left', 'i/o error', 'deadlock',
    'node down', 'node failure', 'heartbeat', 'lost contact',
    'ssl error', 'certificate', 'handshake failed',
    'service unavailable', 'bad gateway', '503', '502',
  ];

  // Medium-severity signals
  const mediumSignals = [
    'warn', 'warning', 'timeout', 'timed out', 'slow', 'latency',
    'retry', 'retrying', 'reconnect', 'degraded', 'throttle',
    'replication', 'under-replicated', 'missing block',
    'cpu', 'high load', 'overload', 'queue full', 'backpressure',
    'config', 'invalid', 'parse error', 'not found',
  ];

  if (highSignals.some(s => lower.includes(s))) return 'high';
  if (baseSeverity === 'high') return 'high';
  if (mediumSignals.some(s => lower.includes(s))) return 'medium';
  return baseSeverity;
}

function matchRCA(content) {
  const lower = (content || '').toLowerCase();
  for (const r of RCA) {
    if (r.kw.some(k => lower.includes(k))) return r;
  }
  return RCA_DEFAULT;
}

function buildTags(content, domain, component) {
  const tags = new Set();
  const lower = (content + ' ' + component).toLowerCase();
  const matchers = [
    { tag:'network',     kw:['network','connection','socket','dns','tcp','http','proxy'] },
    { tag:'auth',        kw:['auth','login','password','credential','ssh','permission'] },
    { tag:'database',    kw:['database','db','sql','query','transaction'] },
    { tag:'disk',        kw:['disk','storage','volume','io','block','hdfs'] },
    { tag:'memory',      kw:['memory','heap','oom','gc','ram'] },
    { tag:'cpu',         kw:['cpu','load','processor','thread'] },
    { tag:'security',    kw:['ssl','tls','cert','firewall','intrusion','attack'] },
    { tag:'cluster',     kw:['node','cluster','replica','shard','leader','election'] },
    { tag:'performance', kw:['timeout','latency','slow','throttle','overload'] },
    { tag:'crash',       kw:['crash','fatal','panic','abort','segfault'] },
  ];
  matchers.forEach(({ tag, kw }) => { if (kw.some(k => lower.includes(k))) tags.add(tag); });
  if (domain) tags.add(domain);
  if (tags.size === 0) tags.add('system');
  return Array.from(tags);
}

function deriveErrorType(content) {
  const lower = (content || '').toLowerCase();
  if (lower.includes('outofmemory') || lower.includes('heap'))          return 'OutOfMemoryError';
  if (lower.includes('timeout') || lower.includes('timed out'))         return 'TimeoutError';
  if (lower.includes('connection refused') || lower.includes('socket')) return 'ConnectionError';
  if (lower.includes('permission') || lower.includes('unauthorized'))   return 'PermissionDenied';
  if (lower.includes('disk') || lower.includes('no space'))             return 'DiskSpaceError';
  if (lower.includes('cpu') || lower.includes('load'))                  return 'HighCPUUsage';
  if (lower.includes('crash') || lower.includes('fatal'))               return 'ServiceCrash';
  if (lower.includes('ssl') || lower.includes('certificate'))           return 'SSLError';
  if (lower.includes('authentication') || lower.includes('auth fail'))  return 'AuthenticationError';
  if (lower.includes('deadlock'))                                        return 'DeadlockError';
  return 'Unknown';
}

function confidenceFor(severity) {
  if (severity === 'high')   return '82%';
  if (severity === 'medium') return '68%';
  return '54%';
}

// ── CSV parser ────────────────────────────────────────────────────────────────
function parseCSVLine(line) {
  const values = [];
  let current = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i], nx = line[i + 1];
    if (ch === '"') {
      if (inQ && nx === '"') { current += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === ',' && !inQ) {
      values.push(current.trim()); current = '';
    } else {
      current += ch;
    }
  }
  values.push(current.trim());
  return values;
}

async function parseCSV(filePath) {
  const text = await fs.promises.readFile(filePath, 'utf8');
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return [];
  const headers = parseCSVLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = parseCSVLine(lines[i]);
    if (vals.length !== headers.length) continue;
    const row = {};
    headers.forEach((h, idx) => { row[h] = vals[idx]; });
    rows.push(row);
  }
  return rows;
}

// ── Transform a single CSV row into a unified incident ────────────────────────
function transformRow(row, dataset) {
  const content   = dataset.getContent(row);
  const component = dataset.getComponent(row);
  const level     = dataset.getLevel(row);
  const rcaSev    = matchRCA(content).severity;

  // Fix 2: three-layer severity: log level → RCA match → content boost
  const levelSev  = levelToSeverity(level);
  const sevOrder  = { high: 3, medium: 2, low: 1 };
  const rcaBased  = sevOrder[rcaSev] >= sevOrder[levelSev] ? rcaSev : levelSev;
  const finalSev  = boostSeverityFromContent(rcaBased, content);
  const finalLvl  = finalSev === 'high' ? 'error' : finalSev === 'medium' ? 'warning' : 'info';

  const rca = matchRCA(content);

  const msgParts  = [];
  if (component) msgParts.push('[' + component + ']');
  msgParts.push(content || 'No message');
  const message   = msgParts.join(' ').trim();

  const text      = ((row.EventTemplate || content) + ' ' + component).trim();
  const tags      = [...new Set([...buildTags(content, dataset.domain, component), ...(rca.tags || [])])];

  return {
    id:              randomUUID(),
    source_line_id:  row.LineId  || null,
    source_event_id: row.EventId || null,
    service:         dataset.service,
    source:          dataset.source,
    domain:          dataset.domain,
    level:           finalLvl,
    severity:        finalSev,
    message,
    text,
    error_type:      deriveErrorType(content),
    root_cause:      rca.root_cause,
    cause:           rca.root_cause,
    solution:        rca.solution,
    prevention:      rca.prevention,
    confidence:      confidenceFor(finalSev),
    tags,
    metadata: {
      event_id:       row.EventId       || null,
      event_template: row.EventTemplate || null,
      component:      component         || null,
      source_file:    dataset.file,
    },
    feedback:    { helpful: 0, notHelpful: 0 },
    related_ids: [],
    embedding:   null,   // populated by embedIncidents() when --embed flag is used
    created_at:  new Date().toISOString(),
    timestamp:   new Date().toISOString(),
  };
}

// ── Deduplicate by EventTemplate within each source ───────────────────────────
function dedupeByTemplate(rows) {
  const seen = new Map();
  for (const row of rows) {
    const key = row.text || row.message;
    if (!seen.has(key)) seen.set(key, row);
  }
  return Array.from(seen.values());
}

// ── Fisher-Yates shuffle ──────────────────────────────────────────────────────
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ── Fix 1: Embedding generation during ingestion ─────────────────────────────

/**
 * Call Ollama to get a single embedding vector.
 * Returns float[] or null on failure.
 */
async function fetchEmbedding(text) {
  try {
    const res = await axios.post(
      `${OLLAMA_BASE_URL}/api/embeddings`,
      { model: EMBEDDING_MODEL, prompt: text },
      { timeout: 30000 }
    );
    const vec = res.data?.embedding;
    if (!Array.isArray(vec) || vec.length !== EMBEDDING_DIM) return null;
    return vec;
  } catch {
    return null;
  }
}

/**
 * Generate embeddings for all incidents in parallel batches.
 * Saves progress to disk every EMBED_BATCH_SIZE embeddings so a crash
 * doesn't lose all work.
 */
async function embedIncidents(incidents) {
  console.log(`\n[embed] Generating embeddings for ${incidents.length} incidents`);
  console.log(`        model=${EMBEDDING_MODEL}  concurrency=${EMBED_CONCURRENCY}`);

  let done = 0;
  let failed = 0;

  // Process in chunks of EMBED_CONCURRENCY
  for (let i = 0; i < incidents.length; i += EMBED_CONCURRENCY) {
    const chunk = incidents.slice(i, i + EMBED_CONCURRENCY);

    await Promise.all(
      chunk.map(async (inc) => {
        if (inc.embedding && Array.isArray(inc.embedding) && inc.embedding.length === EMBEDDING_DIM) {
          done++;
          return; // already has a valid embedding
        }
        const vec = await fetchEmbedding(inc.text || inc.message || '');
        if (vec) {
          inc.embedding = vec;
          done++;
        } else {
          failed++;
        }
      })
    );

    // Progress + periodic save
    if ((i + EMBED_CONCURRENCY) % EMBED_BATCH_SIZE === 0 || i + EMBED_CONCURRENCY >= incidents.length) {
      const pct = Math.round(((i + EMBED_CONCURRENCY) / incidents.length) * 100);
      console.log(`        ${Math.min(i + EMBED_CONCURRENCY, incidents.length)}/${incidents.length} (${pct}%)  ok=${done} fail=${failed}`);
      // Save progress so a crash doesn't lose everything
      await fs.promises.writeFile(OUT_FILE, JSON.stringify(incidents, null, 2), 'utf8');
    }
  }

  const embedded = incidents.filter(i => Array.isArray(i.embedding) && i.embedding.length === EMBEDDING_DIM).length;
  console.log(`[embed] Done — ${embedded}/${incidents.length} embedded  (${failed} failed)`);
  return incidents;
}

// ── Process one dataset file ──────────────────────────────────────────────────
async function processDataset(dataset, limit) {
  const filePath = path.join(RAW_DIR, dataset.file);
  if (!fs.existsSync(filePath)) {
    console.warn(`  [skip] File not found: ${dataset.file}`);
    return [];
  }

  console.log(`  [read] ${dataset.file}`);
  const rows = await parseCSV(filePath);
  console.log(`         ${rows.length} rows parsed`);

  const transformed = rows.map(r => transformRow(r, dataset));
  const deduped     = dedupeByTemplate(transformed);
  const selected    = shuffle(deduped).slice(0, limit);

  // Stats
  const bySev = selected.reduce((a, i) => { a[i.severity] = (a[i.severity]||0)+1; return a; }, {});
  console.log(`         ${selected.length} incidents kept  (high:${bySev.high||0} med:${bySev.medium||0} low:${bySev.low||0})`);

  return selected;
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log('');
  console.log('=== ingest-all-datasets ===');
  console.log(`Limit per source : ${LIMIT}`);
  console.log(`Merge mode       : ${MERGE}`);
  console.log(`Embed mode       : ${EMBED} ${EMBED ? '(will call Ollama)' : '(skip — use --embed to generate)'}`);
  console.log(`Output           : ${OUT_FILE}`);
  console.log('');

  // Load existing incidents if merging
  let existing = [];
  if (MERGE && fs.existsSync(OUT_FILE)) {
    try {
      existing = JSON.parse(await fs.promises.readFile(OUT_FILE, 'utf8'));
      console.log(`[merge] Loaded ${existing.length} existing incidents`);
    } catch (e) {
      console.warn('[merge] Could not read existing file, starting fresh');
    }
  }

  // Process all datasets
  const allNew = [];
  for (const dataset of DATASETS) {
    const incidents = await processDataset(dataset, LIMIT);
    allNew.push(...incidents);
  }

  console.log('');
  console.log(`[combine] New incidents from all sources: ${allNew.length}`);

  // Merge + global dedupe by message text
  const combined = [...existing, ...allNew];
  const globalSeen = new Map();
  for (const inc of combined) {
    const key = (inc.text || inc.message || '').slice(0, 120);
    if (!globalSeen.has(key)) globalSeen.set(key, inc);
  }
  let final = Array.from(globalSeen.values());

  // Sort: high severity first, then medium, then low
  const sevOrder = { high: 3, medium: 2, low: 1 };
  final.sort((a, b) => (sevOrder[b.severity] || 0) - (sevOrder[a.severity] || 0));

  // Fix 1: Generate embeddings during ingestion if --embed flag is set
  if (EMBED) {
    final = await embedIncidents(final);
  }

  // Ensure output directory exists and write
  await fs.promises.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.promises.writeFile(OUT_FILE, JSON.stringify(final, null, 2), 'utf8');

  // Summary
  const bySrc = final.reduce((a, i) => { a[i.source] = (a[i.source] || 0) + 1; return a; }, {});
  const bySev = final.reduce((a, i) => { a[i.severity] = (a[i.severity] || 0) + 1; return a; }, {});
  const withEmb = final.filter(i => Array.isArray(i.embedding) && i.embedding.length === EMBEDDING_DIM).length;

  console.log('');
  console.log('=== Summary ===');
  console.log(`Total incidents  : ${final.length}`);
  console.log(`With embeddings  : ${withEmb} / ${final.length}`);
  console.log(`By severity      : high=${bySev.high || 0}  medium=${bySev.medium || 0}  low=${bySev.low || 0}`);
  console.log('By source:');
  Object.entries(bySrc).sort((a, b) => b[1] - a[1]).forEach(([src, cnt]) => {
    console.log(`  ${src.padEnd(24)} ${cnt}`);
  });
  console.log('');
  console.log(`[done] Written to ${OUT_FILE}`);
  console.log('');
  if (!EMBED) {
    console.log('TIP: Run with --embed to pre-generate embeddings (faster server startup):');
    console.log('  node scripts/ingest-all-datasets.js --embed');
    console.log('');
  }
  console.log('Next step: restart the backend to rebuild the vector index.');
  console.log('  node server.js');
}

if (require.main === module) {
  main().catch(err => {
    console.error('[fatal]', err.message);
    process.exitCode = 1;
  });
}

module.exports = { parseCSV, transformRow, dedupeByTemplate, processDataset, main };
