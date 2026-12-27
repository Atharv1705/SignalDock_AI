/**
 * Structured logger with sensitive data redaction
 * Centralized logging for the entire application
 */

const SENSITIVE_KEYS = new Set([
  'password',
  'token',
  'api_key',
  'secret',
  'Authorization',
  'authorization',
  'cookie',
  'set-cookie',
]);

const REDACTED = '[REDACTED]';

/**
 * Redact sensitive fields from objects
 * @param {Object} obj - Object to sanitize
 * @returns {Object}
 */
function sanitizeObject(obj, depth = 0) {
  if (depth > 5) return { ...obj, __sanitized: true }; // Prevent circular refs

  if (typeof obj !== 'object' || obj === null) {
    return obj;
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizeObject(item, depth + 1));
  }

  const sanitized = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(key)) {
      sanitized[key] = REDACTED;
    } else if (typeof value === 'object' && value !== null) {
      sanitized[key] = sanitizeObject(value, depth + 1);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

/**
 * Create structured log entry
 */
function log(level, message, meta = {}) {
  const timestamp = new Date().toISOString();
  const sanitizedMeta = sanitizeObject(meta);

  const entry = {
    timestamp,
    level: level.toUpperCase(),
    message,
    ...sanitizedMeta,
  };

  // Use console[level] when available, fallback to console.log
  const logger = console[level] || console.log;
  logger(JSON.stringify(entry));
}

function info(message, meta) {
  log('info', message, meta);
}

function warn(message, meta) {
  log('warn', message, meta);
}

function error(message, meta) {
  log('error', message, meta);
}

function debug(message, meta) {
  if (process.env.NODE_ENV === 'development') {
    log('debug', message, meta);
  }
}

module.exports = {
  info,
  warn,
  error,
  debug,
  log,
  sanitizeObject,
};
