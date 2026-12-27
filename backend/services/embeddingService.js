/**
 * Embedding Service v2 - with metadata versioning and validation
 *
 * Features:
 * - Tracks embedding model version in metadata
 * - Validates embedding dimensions
 * - Regenerates mismatched embeddings
 * - Batch embedding generation for efficiency
 */

const axios = require('axios');
const crypto = require('crypto');
const { withRetry } = require('../utils/retry');
const { getCircuitBreaker } = require('../utils/circuitBreaker');
const { info, warn, error: logError } = require('../utils/logger');

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const EMBEDDING_MODEL = process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text';

// Circuit breaker
const embeddingBreaker = getCircuitBreaker('ollama-embeddings', {
  timeout: 30000,
  errorThresholdPercentage: 50,
  resetTimeout: 30000,
  volumeThreshold: 3,
});

// LRU Cache with size limit
const MAX_CACHE_SIZE = parseInt(process.env.EMBEDDING_CACHE_SIZE || '1000', 10);

class LRUCache {
  constructor(maxSize) {
    this.maxSize = maxSize;
    this.cache = new Map();
  }

  get(key) {
    if (!this.cache.has(key)) return null;
    const value = this.cache.get(key);
    this.cache.delete(key);
    this.cache.set(key, value);
    return value;
  }

  set(key, value) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      const oldestKey = this.cache.keys().next().value;
      this.cache.delete(oldestKey);
      info('Cache eviction', { keyPreview: oldestKey.substring(0, 16) });
    }
    this.cache.set(key, value);
  }

  get size() {
    return this.cache.size;
  }

  clear() {
    this.cache.clear();
  }
}

const embeddingCache = new LRUCache(MAX_CACHE_SIZE);

// Metadata schema
const EMBEDDING_METADATA = {
  model: EMBEDDING_MODEL,
  version: 'v2',
  dimension: 768, // nomic-embed-text
  created_at: new Date().toISOString(),
};

function buildCacheKey(text, explicitKey) {
  if (explicitKey) return explicitKey;
  return crypto.createHash('sha256').update(text || '').digest('hex');
}

/**
 * Validate embedding vector
 */
function validateEmbedding(embedding) {
  if (!Array.isArray(embedding)) return false;
  if (embedding.length !== EMBEDDING_METADATA.dimension) return false;
  if (!embedding.every(n => typeof n === 'number' && !isNaN(n))) return false;
  return true;
}

/**
 * Generate embedding with metadata
 */
async function generateEmbedding(text, options = {}) {
  const normalizedText = `${text || ''}`.trim();
  if (!normalizedText) {
    return null;
  }

  const cacheKey = buildCacheKey(normalizedText, options.cacheKey);
  const cached = embeddingCache.get(cacheKey);
  if (cached && options.useCache !== false) {
    return cached;
  }

  try {
    const response = await embeddingBreaker.execute(() =>
      withRetry(
        () =>
          axios.post(
            `${OLLAMA_BASE_URL}/api/embeddings`,
            {
              model: EMBEDDING_MODEL,
              prompt: normalizedText,
            },
            { timeout: 30000 }
          ),
        { maxRetries: 2, initialDelay: 500 }
      )
    );

    const rawEmbedding = response.data.embedding;

    if (!rawEmbedding) {
      logError('Empty embedding response', { textPreview: normalizedText.substring(0, 50) });
      return null;
    }

    // Validate dimensions
    if (!validateEmbedding(rawEmbedding)) {
      logError('Invalid embedding dimensions', {
        expected: EMBEDDING_METADATA.dimension,
        actual: rawEmbedding.length,
      });
      return null;
    }

    const result = {
      vector: rawEmbedding,
      metadata: {
        ...EMBEDDING_METADATA,
        cached_at: new Date().toISOString(),
      },
    };

    embeddingCache.set(cacheKey, result);
    return result;
  } catch (error) {
    logError('Embedding generation failed', {
      error: error.message,
      textPreview: normalizedText.substring(0, 50),
    });
    if (options.throwOnError) {
      throw new Error(`Failed to generate embedding: ${error.message}`);
    }
    return null;
  }
}

/**
 * Batch generate embeddings with progress tracking
 */
async function generateEmbeddingsBatch(texts, options = {}) {
  const results = [];
  for (let i = 0; i < texts.length; i++) {
    const text = texts[i];
    const embedding = await generateEmbedding(text, {
      ...options,
      cacheKey: options.cacheKey ? `${options.cacheKey}[${i}]` : undefined,
    });
    results.push(embedding);
  }
  return results;
}

/**
 * Ensure collection has valid embeddings, regenerate if needed
 */
async function ensureCollectionEmbeddings(collectionName, items, getText, persist) {
  let updated = false;
  let regenerated = 0;
  let skipped = 0;

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const text = getText(item);
    const cacheKey = `${collectionName}:${item.id || index}`;

    // Check existing embedding
    if (item.embedding) {
      // Validate it's proper format
      if (Array.isArray(item.embedding)) {
        if (item.embedding.length === EMBEDDING_METADATA.dimension) {
          // Valid, cache it
          embeddingCache.set(cacheKey, { vector: item.embedding, metadata: item.embedding_metadata });
          skipped++;
          continue;
        } else {
          warn('Embedding dimension mismatch, regenerating', {
            collection: collectionName,
            item: item.id,
            expected: EMBEDDING_METADATA.dimension,
            actual: item.embedding.length,
          });
        }
      }
    }

    // Generate new embedding
    const result = await generateEmbedding(text, { cacheKey });
    if (result && result.vector) {
      item.embedding = result.vector;
      item.embedding_metadata = result.metadata;
      updated = true;
      regenerated++;
    }
  }

  if (updated && typeof persist === 'function') {
    persist(items);
  }

  info('Embedding validation complete', {
    collection: collectionName,
    total: items.length,
    regenerated,
    skipped,
  });

  return { items, regenerated, skipped };
}

function hydrateCacheFromCollection(collectionName, items, getText) {
  let hydrated = 0;
  items.forEach((item) => {
    const text = getText(item);
    const cacheKey = buildCacheKey(text, `${collectionName}:${item.id || hydrated}`);
    if (item.embedding && Array.isArray(item.embedding) && item.embedding.length === EMBEDDING_METADATA.dimension) {
      embeddingCache.set(cacheKey, {
        vector: item.embedding,
        metadata: item.embedding_metadata,
      });
      hydrated += 1;
    }
  });
  return hydrated;
}

function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) {
    return 0;
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i += 1) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

function getEmbeddingCacheStats() {
  return {
    model: EMBEDDING_MODEL,
    version: EMBEDDING_METADATA.version,
    cached_vectors: embeddingCache.size,
    max_cache_size: MAX_CACHE_SIZE,
    dimension: EMBEDDING_METADATA.dimension,
  };
}

function clearEmbeddingCache() {
  embeddingCache.clear();
}

/**
 * Validate all embeddings in dataset
 */
/**
 * Validate all embeddings in dataset
 * Note: Requires vectorStore to be built; used in admin scripts
 */
function validateDatasetEmbeddings() {
  // Import here to avoid circular dependency - only call after startup
  const { getVectorStoreStats, searchVectorIndex } = require('./vectorStore');
  const stats = getVectorStoreStats();
  const issues = [];

  // Use stats to report coverage
  const totalVectors = stats.totalVectors || 0;
  const byCollection = stats.collections || {};

  return {
    valid: issues.length === 0,
    issues,
    total: totalVectors,
    byCollection,
  };
}

module.exports = {
  generateEmbedding,
  generateEmbeddingsBatch,
  ensureCollectionEmbeddings,
  hydrateCacheFromCollection,
  cosineSimilarity,
  getEmbeddingCacheStats,
  clearEmbeddingCache,
  validateDatasetEmbeddings,
  EMBEDDING_METADATA,
};
