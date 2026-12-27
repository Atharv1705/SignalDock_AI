const express = require('express');
const { processLog, normalizeBatch, validateLogPayload } = require('../services/logProcessor');
const { saveLog, saveLogs } = require('../services/storageService');
const { broadcast } = require('../services/streamService');
const { info, warn, error: logError } = require('../utils/logger');

const router = express.Router();

/**
 * POST /api/stream
 * Accept batch logs, process sequentially with backpressure handling
 */
router.post('/', async (req, res, next) => {
  try {
    const { logs } = req.body;

    if (!logs || !Array.isArray(logs) || logs.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Request body must contain non-empty logs array',
      });
    }

    if (logs.length > 1000) {
      return res.status(400).json({
        success: false,
        error: 'Maximum 1000 logs per batch',
      });
    }

    // Validate each log (batched)
    const errors = [];
    for (let i = 0; i < logs.length; i++) {
      const validation = validateLogPayload(logs[i]);
      if (validation) {
        errors.push({ index: i, error: validation });
      }
    }

    if (errors.length > 0) {
      return res.status(400).json({
        success: false,
        error: 'Validation failed',
        details: errors,
      });
    }

    // Process in chunks to avoid blocking
    const BATCH_SIZE = 100;
    const processed = [];

    for (let i = 0; i < logs.length; i += BATCH_SIZE) {
      const chunk = logs.slice(i, i + BATCH_SIZE);
      const normalized = normalizeBatch(chunk);
      saveLogs(normalized);

      // Broadcast each
      normalized.forEach((log) => {
        broadcast('log_ingested', log);
      });

      processed.push(...normalized);

      // Yield to event loop
      await new Promise((resolve) => setImmediate(resolve));
    }

    info('Batch processed', {
      total: logs.length,
      batches: Math.ceil(logs.length / BATCH_SIZE),
    });

    res.json({
      success: true,
      count: processed.length,
      logs: processed.slice(0, 10), // Return first 10 for confirmation
      message: `Processed ${processed.length} logs`,
    });
  } catch (error) {
    logError('Stream processing failed', { error: error.message });
    next(error);
  }
});

/**
 * POST /api/stream/simulate
 * Simulate high-velocity log stream
 */
router.post('/simulate', async (req, res, next) => {
  try {
    const { count = 50, service = 'api-gateway' } = req.body;

    const simulatedLogs = Array.from({ length: Math.min(count, 500) }, (_, i) => ({
      service,
      level: i % 10 === 0 ? 'error' : 'info',
      message: `Simulated log stream entry ${i + 1}`,
      error_type: i % 10 === 0 ? 'TimeoutError' : null,
      timestamp: new Date().toISOString(),
    }));

    const normalized = normalizeBatch(simulatedLogs);
    saveLogs(normalized);
    normalized.forEach((log) => broadcast('log_ingested', log));

    res.json({
      success: true,
      simulated: normalized.length,
      service,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
