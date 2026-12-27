const { v4: uuidv4 } = require('uuid');
const { warn, error: logError } = require('../utils/logger');

function processLog(input) {
  const rawLog = normalizeInput(input);
  const message = sanitizeMessage(rawLog.message || rawLog.msg || rawLog.content || 'No message provided');

  return {
    id: rawLog.id || uuidv4(),
    service: rawLog.service || detectService(message),
    level: normalizeLevel(rawLog.level || rawLog.severity || inferLevelFromMessage(message)),
    severity: normalizeSeverity(rawLog.level || rawLog.severity || inferLevelFromMessage(message)),
    message,
    normalized: `${rawLog.service || detectService(message)} ${message}`.trim(),
    error_type: rawLog.error_type || extractErrorType({ ...rawLog, message }),
    stack_trace: sanitizeMessage(rawLog.stack_trace || rawLog.stack || rawLog.stacktrace || ''),
    timestamp: rawLog.timestamp || new Date().toISOString(),
    metadata: rawLog.metadata || rawLog.meta || extractMetadata(rawLog),
    source: rawLog.source || 'manual',
    raw: typeof input === 'string' ? input : JSON.stringify(rawLog),
  };
}

function normalizeBatch(logs) {
  return logs.map(processLog);
}

function normalizeInput(input) {
  if (typeof input === 'string') {
    try {
      return JSON.parse(input);
    } catch (error) {
      return { message: input };
    }
  }

  return { ...(input || {}) };
}

function sanitizeMessage(value) {
  return `${value || ''}`.replace(/\s+/g, ' ').trim();
}

function normalizeLevel(level) {
  const normalized = `${level || ''}`.toLowerCase();
  if (['critical', 'fatal', 'crit'].includes(normalized)) return 'critical';
  if (['error', 'err'].includes(normalized)) return 'error';
  if (['warning', 'warn'].includes(normalized)) return 'warning';
  if (['debug', 'trace'].includes(normalized)) return 'debug';
  return 'info';
}

function normalizeSeverity(level) {
  const normalized = normalizeLevel(level);
  if (normalized === 'critical' || normalized === 'error') return 'high';
  if (normalized === 'warning') return 'medium';
  return 'low';
}

function inferLevelFromMessage(message) {
  const upper = `${message || ''}`.toUpperCase();
  if (upper.includes('CRITICAL') || upper.includes('FATAL')) return 'critical';
  if (upper.includes('ERROR')) return 'error';
  if (upper.includes('WARN')) return 'warning';
  return 'info';
}

function detectService(message) {
  const msg = `${message || ''}`.toLowerCase();
  if (msg.includes('api') || msg.includes('gateway'))                          return 'api-gateway';
  if (msg.includes('database') || msg.includes('db') || msg.includes('postgres')) return 'database';
  if (msg.includes('redis') || msg.includes('cache'))                          return 'cache-service';
  if (msg.includes('kubernetes') || msg.includes('k8s'))                       return 'kubernetes';
  if (msg.includes('auth') || msg.includes('login') || msg.includes('ssh'))    return 'ssh-server';
  if (msg.includes('worker') || msg.includes('queue'))                         return 'worker-service';
  if (msg.includes('hdfs') || msg.includes('namenode') || msg.includes('datanode')) return 'hdfs';
  if (msg.includes('spark') || msg.includes('executor') || msg.includes('driver')) return 'apache-spark';
  if (msg.includes('hadoop') || msg.includes('yarn') || msg.includes('mapreduce')) return 'hadoop';
  if (msg.includes('zookeeper') || msg.includes('quorum') || msg.includes('znode')) return 'zookeeper';
  if (msg.includes('openstack') || msg.includes('nova') || msg.includes('neutron')) return 'openstack';
  if (msg.includes('apache') || msg.includes('httpd') || msg.includes('mod_'))  return 'apache-httpd';
  if (msg.includes('proxy') || msg.includes('proxifier'))                       return 'proxy-service';
  if (msg.includes('windows') || msg.includes('cbs') || msg.includes('winsxs')) return 'windows-system';
  if (msg.includes('kernel') || msg.includes('sshd') || msg.includes('pam'))   return 'linux-kernel';
  if (msg.includes('android') || msg.includes('windowmanager') || msg.includes('activitymanager')) return 'android-system';
  return 'unknown';
}

function extractErrorType(log) {
  const message = `${log.message || ''}`.toLowerCase();
  const stack = `${log.stack_trace || ''}`.toLowerCase();
  const text = `${message} ${stack}`;

  if (text.includes('outofmemory') || text.includes('heap')) return 'OutOfMemoryError';
  if (text.includes('timeout') || text.includes('timed out')) return 'TimeoutError';
  if (text.includes('connection') || text.includes('socket')) return 'ConnectionError';
  if (text.includes('permission') || text.includes('forbidden')) return 'PermissionDenied';
  if (text.includes('disk') || text.includes('storage') || text.includes('block')) return 'DiskSpaceError';
  if (text.includes('cpu') || text.includes('load')) return 'HighCPUUsage';
  return 'Unknown';
}

function extractMetadata(log) {
  const metadata = {};
  const keys = ['host', 'region', 'environment', 'user_id', 'request_id', 'trace_id', 'source', 'cluster'];

  keys.forEach((key) => {
    if (log[key] !== undefined) {
      metadata[key] = log[key];
    }
  });

  return Object.keys(metadata).length ? metadata : null;
}

function validateLogPayload(input) {
  if (!input) {
    return 'No log payload provided';
  }

  const serialized = typeof input === 'string' ? input : JSON.stringify(input);
  if (serialized.length > 100000) {
    return 'Log payload exceeds maximum size';
  }

  return null;
}

module.exports = {
  processLog,
  normalizeBatch,
  validateLogPayload,
};
