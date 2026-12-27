const { error: logError } = require('../utils/logger');

function errorHandler(err, req, res, next) {
  const requestId = req.headers['x-request-id'] || req.id || 'unknown';
  logError('Request failed', {
    error: err.message,
    statusCode: err.statusCode || 500,
    method: req.method,
    path: req.path,
    requestId,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
  });

  const statusCode = err.statusCode || 500;
  const message = err.message || 'Internal Server Error';

  res.status(statusCode).json({
    success: false,
    error: message,
    requestId,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
}

module.exports = errorHandler;