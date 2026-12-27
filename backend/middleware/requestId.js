const { v4: uuidv4 } = require('uuid');

/**
 * Middleware to assign a unique request ID to each request
 * Added to res.locals for use in logging and responses
 */
function requestIdMiddleware(req, res, next) {
  const requestId = req.headers['x-request-id'] || uuidv4();
  req.id = requestId;
  res.locals.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);
  next();
}

module.exports = requestIdMiddleware;
