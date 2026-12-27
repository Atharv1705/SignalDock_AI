const express = require('express');
const { processLog, normalizeBatch, validateLogPayload } = require('../services/logProcessor');
const { saveLog, saveLogs } = require('../services/storageService');
const { broadcast, registerClient, unregisterClient } = require('../services/streamService');
const { info, warn, error: logError } = require('../utils/logger');

const router = express.Router();

router.post('/', (req, res, next) => {
  try {
    const error = validateLogPayload(req.body);
    if (error) {
      return res.status(400).json({ success: false, error });
    }

    const processedLog = processLog(req.body);
    saveLog(processedLog);
    broadcast('log_ingested', processedLog);

    res.status(201).json({
      success: true,
      id: processedLog.id,
      log: processedLog,
      message: 'Log stored successfully',
    });
  } catch (error) {
    next(error);
  }
});

router.post('/batch', (req, res, next) => {
  try {
    const { logs } = req.body;
    if (!Array.isArray(logs) || logs.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Batch ingestion requires a non-empty logs array',
      });
    }

    if (logs.length > 500) {
      return res.status(400).json({
        success: false,
        error: 'Batch ingestion is limited to 500 logs per request',
      });
    }

    const normalizedLogs = normalizeBatch(logs);
    saveLogs(normalizedLogs);
    normalizedLogs.forEach((log) => broadcast('log_ingested', log));

    res.status(201).json({
      success: true,
      count: normalizedLogs.length,
      logs: normalizedLogs,
    });
  } catch (error) {
    next(error);
  }
});

router.post('/cloudwatch/simulate', (req, res, next) => {
  try {
    const { logGroup = '/aws/devops/demo', service = 'api-gateway' } = req.body || {};
    const simulatedLogs = normalizeBatch([
      {
        service,
        level: 'warning',
        source: 'cloudwatch',
        message: `[${logGroup}] Elevated latency observed for ${service}`,
      },
      {
        service,
        level: 'error',
        source: 'cloudwatch',
        message: `[${logGroup}] Connection timeout to downstream database`,
      },
      {
        service,
        level: 'critical',
        source: 'cloudwatch',
        message: `[${logGroup}] Error budget consumed due to elevated 5xx responses`,
      },
    ]);

    saveLogs(simulatedLogs);
    simulatedLogs.forEach((log) => broadcast('cloudwatch_log', log));

    res.json({
      success: true,
      simulated: simulatedLogs.length,
      log_group: logGroup,
      logs: simulatedLogs,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  registerClient(res);
  res.write(`event: connected\ndata: ${JSON.stringify({ status: 'connected' })}\n\n`);

  req.on('close', () => {
    unregisterClient(res);
  });
});

module.exports = router;
