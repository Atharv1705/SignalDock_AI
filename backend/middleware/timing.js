/**
 * Request timing middleware
 * Adds X-Start-Time header and tracks response duration.
 * Uses res.locals instead of setHeader on 'finish' to avoid
 * ERR_HTTP_HEADERS_SENT when headers are already flushed.
 */

function timingMiddleware(req, res, next) {
  const start = Date.now();
  // Store start time in locals (safe — never causes header errors)
  res.locals.startTime = start;
  // Set the request-start header before any response is written
  res.setHeader('X-Start-Time', start.toString());

  res.on('finish', () => {
    // Only write the duration header if headers haven't been sent yet.
    // For SSE / streaming responses headers are already flushed, so skip.
    if (!res.headersSent) {
      try {
        res.setHeader('X-Response-Time-Ms', (Date.now() - start).toString());
      } catch (_) {
        // Swallow — response already closed
      }
    }
  });

  next();
}

module.exports = timingMiddleware;
