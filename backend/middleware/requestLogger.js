const { info, warn } = require('../utils/logger');

/**
 * Request logging middleware
 * Logs method, path, statusCode, duration
 * Sensitive headers/body are redacted automatically
 */
function requestLogger(req, res, next) {
  const start = Date.now();
  const { method, path: url } = req;

  // Log request start at debug level
  // info('Request started', { method, url, ip: req.ip }); // Too verbose for production

  res.on('finish', () => {
    const duration = Date.now() - start;
    const { statusCode } = res;
    const logMethod = statusCode >= 400 ? warn : info;
    logMethod('Request completed', {
      method,
      url,
      statusCode,
      duration,
      requestId: req.id || res.locals.requestId,
    });
  });

  next();
}

module.exports = requestLogger;
