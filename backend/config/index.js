/**
 * Centralized Configuration
 * All environment variables with defaults and validation
 */

const REQUIRED_ENV = ['OLLAMA_BASE_URL', 'OLLAMA_EMBEDDING_MODEL', 'OLLAMA_LLM_MODEL'];

const { error: logError } = require('../utils/logger');

function validate() {
  const missing = [];
  for (const key of REQUIRED_ENV) {
    if (!process.env[key]) {
      missing.push(key);
    }
  }
  if (missing.length > 0) {
    logError('Missing required environment variables', { missing });
  }
  return missing.length === 0;
}

module.exports = {
  // Server
  PORT: parseInt(process.env.PORT || '3001', 10),
  HOST: process.env.HOST || '0.0.0.0',
  NODE_ENV: process.env.NODE_ENV || 'development',

  // Ollama
  OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
  OLLAMA_EMBEDDING_MODEL: process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text',
  OLLAMA_LLM_MODEL: process.env.OLLAMA_LLM_MODEL || 'llama3:8b',

  // Request limits
  REQUEST_SIZE_LIMIT: process.env.REQUEST_SIZE_LIMIT || '2mb',
  MAX_LOG_PAYLOAD_SIZE: parseInt(process.env.MAX_LOG_PAYLOAD_SIZE || '100000', 10),

  // Retry
  MAX_RETRIES: parseInt(process.env.MAX_RETRIES || '3', 10),
  RETRY_INITIAL_DELAY: parseInt(process.env.RETRY_INITIAL_DELAY || '1000', 10),
  RETRY_MAX_DELAY: parseInt(process.env.RETRY_MAX_DELAY || '10000', 10),

  // Circuit Breaker
  CIRCUIT_BREAKER_TIMEOUT: parseInt(process.env.CIRCUIT_BREAKER_TIMEOUT || '30000', 10),
  CIRCUIT_BREAKER_RESET_TIMEOUT: parseInt(process.env.CIRCUIT_BREAKER_RESET_TIMEOUT || '60000', 10),

  // Cache
  EMBEDDING_CACHE_SIZE: parseInt(process.env.EMBEDDING_CACHE_SIZE || '1000', 10),

  // Retrieval
  RETRIEVAL_DEFAULT_LIMIT: parseInt(process.env.RETRIEVAL_DEFAULT_LIMIT || '5', 10),
  RETRIEVAL_DEFAULT_THRESHOLD: parseFloat(process.env.RETRIEVAL_DEFAULT_THRESHOLD || '0.25'),
  CONTEXT_QUALITY_THRESHOLD: parseFloat(process.env.CONTEXT_QUALITY_THRESHOLD || '0.65'),

  // Logging
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',

  validate,
};
