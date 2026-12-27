const axios = require('axios');

/**
 * Dependency Health Checker
 * Validates critical dependencies before server starts
 */

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const EMBEDDING_MODEL = process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text';
const LLM_MODEL = process.env.OLLAMA_LLM_MODEL || 'llama3:8b';

/**
 * Check if Ollama is running and has required models
 * @returns {Promise<{healthy: boolean, error?: string, models?: string[]}>}
 */
async function checkOllamaHealth() {
  try {
    const response = await axios.get(`${OLLAMA_BASE_URL}/api/tags`, {
      timeout: 10000,
    });

    const models = response.data?.models?.map((m) => m.name) || [];

    const hasEmbeddingModel = models.some((name) =>
      name.toLowerCase().includes(EMBEDDING_MODEL.toLowerCase().replace(':8b', ''))
    );
    const hasLLMModel = models.some((name) =>
      name.toLowerCase().includes(LLM_MODEL.toLowerCase().replace(':8b', ''))
    );

    const missing = [];
    if (!hasEmbeddingModel) missing.push(EMBEDDING_MODEL);
    if (!hasLLMModel) missing.push(LLM_MODEL);

    if (missing.length > 0) {
      return {
        healthy: false,
        error: `Missing required Ollama models: ${missing.join(', ')}. Run: ollama pull ${missing.join(' ')}`,
      };
    }

    return {
      healthy: true,
      models: [...new Set([...models])],
    };
  } catch (error) {
    if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND') {
      return {
        healthy: false,
        error: `Cannot connect to Ollama at ${OLLAMA_BASE_URL}. Ensure Ollama is running.`,
      };
    }
    return {
      healthy: false,
      error: `Ollama check failed: ${error.message}`,
    };
  }
}

/**
 * Validate all dependencies needed for operation
 * @returns {Promise<{ready: boolean, errors: string[]}>}
 */
async function validateDependencies() {
  const errors = [];

  // Check Ollama
  const ollama = await checkOllamaHealth();
  if (!ollama.healthy) {
    errors.push(ollama.error || 'Ollama health check failed');
  }

  return {
    ready: errors.length === 0,
    errors,
    ollama,
  };
}

module.exports = {
  checkOllamaHealth,
  validateDependencies,
};
