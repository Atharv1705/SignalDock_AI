/**
 * Evaluation Metrics Service
 *
 * Tracks every dimension needed to evaluate a RAG system:
 *
 *   retrieval_accuracy  — % of analyses where retrieval returned ≥1 result
 *   avg_confidence      — mean confidence score across all analyses
 *   feedback_rate       — % of analyses that received user feedback
 *   feedback_positive   — % of feedback that was positive ("helpful")
 *   p50/p95/p99 latency — response time percentiles
 *   top_score_avg       — average top similarity score (retrieval quality)
 *   context_quality     — avg qualityMatchCount per analysis
 *   domain_coverage     — which domains are being queried
 *   error_rate          — % of analyses that threw an error
 *   hourly_volume       — analyses per hour (rolling 24h)
 *
 * Endpoint: GET /api/analyze/metrics  (also /api/incidents/metrics)
 */

'use strict';

const fs   = require('fs');
const path = require('path');
const { info, error: logError } = require('../utils/logger');

const DATA_DIR     = path.join(__dirname, '../data');
const METRICS_FILE = path.join(DATA_DIR, 'processed', 'metrics.json');

// ── In-memory state ───────────────────────────────────────────────────────────
let m = freshState();

function freshState() {
  return {
    // Counters
    total_analyses:    0,
    total_errors:      0,
    total_feedback:    0,
    feedback_positive: 0,
    feedback_negative: 0,

    // Retrieval
    retrieval_hits:    0,   // ≥1 result returned
    retrieval_misses:  0,   // 0 results
    top_score_sum:     0,   // sum of topScore values (for avg)
    context_quality_sum: 0, // sum of qualityMatchCount

    // Confidence
    confidence_sum:    0,
    confidence_history: [],  // last 500 values (for percentiles)

    // Latency (ms)
    response_times:    [],   // last 500 values

    // Domain coverage
    domain_counts:     {},   // domain → count

    // Hourly volume — array of { hour: 'YYYY-MM-DDTHH', count }
    hourly_volume:     [],

    // Metadata
    started_at:        new Date().toISOString(),
    last_updated:      null,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, idx)];
}

function sortedCopy(arr) {
  return [...arr].sort((a, b) => a - b);
}

function currentHour() {
  return new Date().toISOString().slice(0, 13); // 'YYYY-MM-DDTHH'
}

function bumpHourlyVolume() {
  const hour = currentHour();
  const last = m.hourly_volume[m.hourly_volume.length - 1];
  if (last && last.hour === hour) {
    last.count++;
  } else {
    m.hourly_volume.push({ hour, count: 1 });
    // Keep only last 24 hours
    if (m.hourly_volume.length > 24) m.hourly_volume.shift();
  }
}

function cappedPush(arr, value, cap = 500) {
  arr.push(value);
  if (arr.length > cap) arr.shift();
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Called after every successful analysis.
 *
 * @param {object} opts
 * @param {string}  opts.confidence       e.g. "78%"
 * @param {number}  opts.responseTimeMs
 * @param {object}  opts.retrievalResult  from retrieveAcrossCollections()
 */
function recordAnalysis({ confidence, responseTimeMs, retrievalResult }) {
  m.total_analyses++;
  bumpHourlyVolume();

  // Confidence
  const confVal = parseInt(confidence, 10) || 0;
  m.confidence_sum += confVal;
  cappedPush(m.confidence_history, confVal);

  // Retrieval
  const hasMatches = retrievalResult?.allMatches?.length > 0;
  if (hasMatches) {
    m.retrieval_hits++;
    m.top_score_sum     += retrievalResult.topScore || 0;
    m.context_quality_sum += retrievalResult.qualityMatchCount || 0;
  } else {
    m.retrieval_misses++;
  }

  // Latency
  if (responseTimeMs > 0) cappedPush(m.response_times, responseTimeMs);

  // Domain coverage
  const domains = retrievalResult?.detectedDomains || [];
  domains.forEach(d => { m.domain_counts[d] = (m.domain_counts[d] || 0) + 1; });

  m.last_updated = new Date().toISOString();
  persistMetrics();
}

/**
 * Called when user submits feedback.
 */
function recordFeedback(incidentId, helpful) {
  m.total_feedback++;
  if (helpful) m.feedback_positive++;
  else         m.feedback_negative++;
  m.last_updated = new Date().toISOString();
  persistMetrics();
}

/**
 * Called when an analysis throws an unhandled error.
 */
function recordError() {
  m.total_errors++;
  m.last_updated = new Date().toISOString();
  persistMetrics();
}

/**
 * Returns the full evaluation metrics snapshot.
 * This is the shape returned by GET /api/analyze/metrics.
 */
function getMetrics() {
  const total = m.total_analyses;

  // Retrieval accuracy
  const retrieval_total   = m.retrieval_hits + m.retrieval_misses;
  const retrieval_accuracy = retrieval_total > 0
    ? Math.round((m.retrieval_hits / retrieval_total) * 10000) / 100   // e.g. 87.50
    : null;

  // Confidence
  const avg_confidence = total > 0
    ? Math.round(m.confidence_sum / total)
    : null;
  const sortedConf = sortedCopy(m.confidence_history);
  const confidence_p50 = percentile(sortedConf, 50);
  const confidence_p10 = percentile(sortedConf, 10);

  // Latency
  const sortedTimes = sortedCopy(m.response_times);
  const avg_response_ms = sortedTimes.length > 0
    ? Math.round(sortedTimes.reduce((a, b) => a + b, 0) / sortedTimes.length)
    : null;

  // Feedback
  const feedback_rate = total > 0
    ? Math.round((m.total_feedback / total) * 10000) / 100
    : null;
  const feedback_positive_rate = m.total_feedback > 0
    ? Math.round((m.feedback_positive / m.total_feedback) * 10000) / 100
    : null;

  // Context quality
  const avg_top_score = m.retrieval_hits > 0
    ? Math.round((m.top_score_sum / m.retrieval_hits) * 1000) / 1000
    : null;
  const avg_context_quality = m.retrieval_hits > 0
    ? Math.round((m.context_quality_sum / m.retrieval_hits) * 100) / 100
    : null;

  // Error rate
  const error_rate = total > 0
    ? Math.round((m.total_errors / total) * 10000) / 100
    : null;

  return {
    // ── Top-level KPIs (interview gold) ──────────────────────────────────────
    retrieval_accuracy:    retrieval_accuracy !== null ? `${retrieval_accuracy}%` : 'N/A',
    avg_confidence:        avg_confidence     !== null ? `${avg_confidence}%`     : 'N/A',
    feedback_rate:         feedback_rate      !== null ? `${feedback_rate}%`      : 'N/A',
    feedback_positive_rate:feedback_positive_rate !== null ? `${feedback_positive_rate}%` : 'N/A',

    // ── Detailed breakdown ────────────────────────────────────────────────────
    analyses: {
      total:          total,
      errors:         m.total_errors,
      error_rate:     error_rate !== null ? `${error_rate}%` : 'N/A',
    },
    retrieval: {
      hits:              m.retrieval_hits,
      misses:            m.retrieval_misses,
      accuracy:          retrieval_accuracy !== null ? `${retrieval_accuracy}%` : 'N/A',
      avg_top_score:     avg_top_score,
      avg_context_matches: avg_context_quality,
    },
    confidence: {
      avg:  avg_confidence,
      p50:  confidence_p50,
      p10:  confidence_p10,
      samples: m.confidence_history.length,
    },
    feedback: {
      total:         m.total_feedback,
      positive:      m.feedback_positive,
      negative:      m.feedback_negative,
      rate:          feedback_rate !== null ? `${feedback_rate}%` : 'N/A',
      positive_rate: feedback_positive_rate !== null ? `${feedback_positive_rate}%` : 'N/A',
    },
    performance: {
      avg_response_ms,
      p50_ms: percentile(sortedTimes, 50),
      p95_ms: percentile(sortedTimes, 95),
      p99_ms: percentile(sortedTimes, 99),
      samples: sortedTimes.length,
    },
    domain_coverage: m.domain_counts,
    hourly_volume:   m.hourly_volume,

    // ── Meta ──────────────────────────────────────────────────────────────────
    started_at:   m.started_at,
    last_updated: m.last_updated,
  };
}

function getPositiveRate() {
  if (m.total_feedback === 0) return null;
  return Math.round((m.feedback_positive / m.total_feedback) * 100) / 100;
}

// ── Persistence ───────────────────────────────────────────────────────────────
function loadMetrics() {
  try {
    fs.mkdirSync(path.join(DATA_DIR, 'processed'), { recursive: true });
    if (fs.existsSync(METRICS_FILE)) {
      const saved = JSON.parse(fs.readFileSync(METRICS_FILE, 'utf8'));
      Object.assign(m, saved);
      info('Metrics loaded', { total_analyses: m.total_analyses });
    }
  } catch (err) {
    logError('Failed to load metrics', { error: err.message });
  }
}

function persistMetrics() {
  try {
    fs.mkdirSync(path.join(DATA_DIR, 'processed'), { recursive: true });
    fs.writeFileSync(METRICS_FILE, JSON.stringify(m, null, 2));
  } catch (err) {
    logError('Failed to persist metrics', { error: err.message });
  }
}

function resetMetrics() {
  m = freshState();
  persistMetrics();
  info('Metrics reset');
}

// Load on module init
loadMetrics();

module.exports = {
  recordAnalysis,
  recordFeedback,
  recordError,
  getMetrics,
  getPositiveRate,
  loadMetrics,
  resetMetrics,
};
