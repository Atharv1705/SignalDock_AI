const express = require('express');
const axios = require('axios');
const { getEmbeddingCacheStats } = require('../services/embeddingService');
const { getCollectionStats } = require('../services/storageService');
const { getClientCount } = require('../services/streamService');
const { getAllCircuitBreakerStatus } = require('../utils/circuitBreaker');
const { getVectorStoreStats } = require('../services/vectorStore');
const { getMetrics } = require('../services/metricsService');
const { info, error: logError } = require('../utils/logger');

const router = express.Router();
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';

router.get('/', async (req, res) => {
  const startTime = process.uptime();
  const health = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime_seconds: Math.floor(process.uptime()),
    ollama: false,
    models: [],
    embeddings: getEmbeddingCacheStats(),
    collections: getCollectionStats(),
    stream_clients: getClientCount(),
    circuit_breakers: getAllCircuitBreakerStatus(),
    vector_index: getVectorStoreStats(),
    metrics_summary: getMetrics(),
  };

  try {
    const response = await axios.get(`${OLLAMA_BASE_URL}/api/tags`, {
      timeout: 5000,
    });
    health.ollama = true;
    health.models = response.data?.models?.map((model) => model.name) || [];
    info('Health check OK', { ollama: true, modelCount: health.models.length });
  } catch (error) {
    health.status = 'degraded';
    health.ollama_error = 'Unable to connect to Ollama';
    logError('Health check failed', { error: error.message });
  }

  // Determine status
  let statusCode = 200;
  if (!health.ollama) {
    statusCode = 503;
    health.status = 'critical';
  } else if (health.circuit_breakers.some(cb => cb.state === 'OPEN')) {
    health.status = 'degraded';
    statusCode = 200; // still OK but degraded
  }

  res.status(statusCode).json(health);
});

module.exports = router;
