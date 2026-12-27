/**
 * Retry utility with exponential backoff and jitter
 * Used for resilient external API calls (Ollama)
 */

const DEFAULT_MAX_RETRIES = parseInt(process.env.MAX_RETRIES || '3', 10);
const DEFAULT_INITIAL_DELAY = parseInt(process.env.RETRY_INITIAL_DELAY || '1000', 10);
const DEFAULT_MAX_DELAY = parseInt(process.env.RETRY_MAX_DELAY || '10000', 10);

/**
 * Wrap an async function with retry logic
 * @param {Function} fn - Async function to retry
 * @param {Object} options - Retry options
 * @returns {Promise<any>}
 */
async function withRetry(fn, options = {}) {
  const {
    maxRetries = DEFAULT_MAX_RETRIES,
    initialDelay = DEFAULT_INITIAL_DELAY,
    maxDelay = DEFAULT_MAX_DELAY,
    retryableErrors = ['ECONNABORTED', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'ECONNRESET'],
    onRetry = null,
  } = options;

  let lastError;
  let attempt = 0;

  while (attempt <= maxRetries) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      const shouldRetry = retryableErrors.some((code) =>
        error.code?.includes(code) ||
        error.message?.toLowerCase().includes(code.toLowerCase())
      );

      if (!shouldRetry || attempt >= maxRetries) {
        break;
      }

      // Exponential backoff with jitter
      const delay = Math.min(
        initialDelay * Math.pow(2, attempt) + Math.random() * 1000,
        maxDelay
      );

    if (onRetry) {
      onRetry(attempt + 1, delay, error);
    }

    // Use logger if available, but avoid dependency cycle (retry used by services that use logger)
    // We'll just use console.debug for retry logs as they are low priority
    console.debug(`[retry] Attempt ${attempt + 1} failed, retrying in ${Math.round(delay)}ms: ${error.message}`);
    await new Promise((resolve) => setTimeout(resolve, delay));
      attempt += 1;
    }
  }

  throw lastError;
}

/**
 * Create a retry wrapper for axios calls
 */
function createRetryAxios(axiosInstance, defaultOptions = {}) {
  return async (config) => {
    return withRetry(
      () => axiosInstance(config),
      defaultOptions
    );
  };
}

module.exports = {
  withRetry,
  createRetryAxios,
  DEFAULT_MAX_RETRIES,
  DEFAULT_INITIAL_DELAY,
  DEFAULT_MAX_DELAY,
};
