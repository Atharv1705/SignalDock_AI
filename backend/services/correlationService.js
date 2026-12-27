/**
 * Advanced Log Correlation Engine
 *
 * Handles multiple logs and groups them by:
 * - Service
 * - Time window (configurable)
 * - Error similarity (semantic grouping)
 * - Dependency chains
 *
 * Outputs: consolidated log group for analysis
 */

const { v4: uuidv4 } = require('uuid');
const { info, debug } = require('../utils/logger');

// Config from environment
const DEFAULT_WINDOW_MS = parseInt(process.env.CORRELATION_WINDOW_MS || '300000', 10); // 5 min
const MIN_GROUP_SIZE = parseInt(process.env.MIN_GROUP_SIZE || '1', 10);

/**
 * Process multiple logs and group them into correlated sets
 */
function correlateLogs(logs, options = {}) {
  if (!Array.isArray(logs) || logs.length === 0) {
    return { groups: [], ungrouped: [] };
  }

  const windowMs = options.windowMs || DEFAULT_WINDOW_MS;
  const minGroupSize = options.minGroupSize || MIN_GROUP_SIZE;

  // Step 1: Group by service + error type + time window
  const timeGroups = groupByTimeAndService(logs, windowMs);

  // Step 2: Merge semantically similar groups
  const mergedGroups = mergeSimilarGroups(timeGroups, logs);

  // Step 3: Filter small groups if requested
  const significant = mergedGroups.filter(g => g.logs.length >= minGroupSize);

  info('Log correlation complete', {
    total: logs.length,
    groups: significant.length,
    avgGroupSize: significant.reduce((sum, g) => sum + g.logs.length, 0) / Math.max(significant.length, 1),
  });

  return {
    groups: significant,
    ungrouped: [], // future: keep outliers
    summary: {
      totalLogs: logs.length,
      groupedCount: significant.reduce((sum, g) => sum + g.logs.length, 0),
      groupCount: significant.length,
    },
  };
}

/**
 * Group logs by service, error type, and time bucket
 */
function groupByTimeAndService(logs, windowMs) {
  const groups = new Map();

  logs.forEach((log) => {
    const timestamp = new Date(log.timestamp || Date.now()).getTime();
    const bucket = Math.floor(timestamp / windowMs);
    const service = log.service || 'unknown';
    const errorType = log.error_type || 'Unknown';
    const key = `${service}|${errorType}|${bucket}`;

    if (!groups.has(key)) {
      groups.set(key, {
        id: uuidv4(),
        service,
        error_type: errorType,
        level: 'info',
        bucket,
        start_time: new Date(timestamp - (timestamp % windowMs)).toISOString(),
        end_time: new Date(timestamp + windowMs).toISOString(),
        logs: [],
        correlated_alerts: [],
      });
    }

    groups.get(key).logs.push(log);
  });

  // Calculate highest severity per group
  const severityOrder = { critical: 4, error: 3, warning: 2, info: 1, debug: 0 };
  groups.forEach((group) => {
    group.level = group.logs.reduce((highest, log) => {
      const current = severityOrder[log.level?.toLowerCase()] || 0;
      return current > highest ? current : highest;
    }, 0);

    // Convert numeric back to string
    const reversed = Object.fromEntries(Object.entries(severityOrder).map(([k, v]) => [v, k]));
    group.level = reversed[group.level] || 'info';
  });

  return Array.from(groups.values()).sort((a, b) => b.logs.length - a.logs.length);
}

/**
 * Merge groups that are semantically similar
 * Uses simple keyword overlap for now
 */
function mergeSimilarGroups(groups, allLogs) {
  if (groups.length <= 1) return groups;

  const merged = [];
  const used = new Set();

  for (let i = 0; i < groups.length; i++) {
    if (used.has(i)) continue;

    const current = groups[i];
    const currentKeywords = extractGroupKeywords(current);

    let mergedGroup = { ...current, logs: [...current.logs] };

    for (let j = i + 1; j < groups.length; j++) {
      if (used.has(j)) continue;

      const other = groups[j];
      const otherKeywords = extractGroupKeywords(other);

      // Check semantic similarity
      const overlap = currentKeywords.filter(k => otherKeywords.includes(k)).length;
      const union = new Set([...currentKeywords, ...otherKeywords]).size;
      const jaccard = union > 0 ? overlap / union : 0;

      // Merge if similarity > 0.5 and time windows close
      const timeGap = Math.abs(
        new Date(other.start_time).getTime() - new Date(current.start_time).getTime()
      );

      if (jaccard >= 0.5 && timeGap <= 300000) { // 5 min
        // Merge
        mergedGroup.logs.push(...other.logs);
        mergedGroup.correlated_alerts.push(...other.correlated_alerts);
        used.add(j);
      }
    }

    // Re-summarize merged group
    mergedGroup = summarizeGroup(mergedGroup);
    merged.push(mergedGroup);
    used.add(i);
  }

  return merged.sort((a, b) => b.logs.length - a.logs.length);
}

/**
 * Extract representative keywords from a group
 */
function extractGroupKeywords(group) {
  const keywords = new Set();
  const importantTerms = [
    'timeout', 'connection', 'memory', 'cpu', 'disk', 'database',
    'error', 'fail', 'pool', 'heap', 'oom', 'exception', 'crash',
    'network', 'socket', 'auth', 'permission', 'deadlock',
  ];

  group.logs.forEach((log) => {
    const text = `${log.message || ''} ${log.error_type || ''}`.toLowerCase();
    importantTerms.forEach(term => {
      if (text.includes(term)) keywords.add(term);
    });
  });

  return Array.from(keywords);
}

/**
 * Summarize a group into a single representative log
 */
function summarizeGroup(group) {
  if (group.logs.length === 0) return group;

  // Use first log as base
  const primaryLog = group.logs[0];

  // Merge messages
  const messages = group.logs.map(l => l.message).filter(Boolean);
  const mergedMessage = messages.length > 1
    ? `${messages[0]} (+${messages.length - 1} similar)`
    : messages[0];

  // Highest severity
  const severityOrder = { critical: 4, error: 3, warning: 2, info: 1, debug: 0 };
  const highestSeverity = group.logs.reduce((highest, log) => {
    const current = severityOrder[log.level?.toLowerCase()] || 0;
    return current > highest ? current : highest;
  }, 0);
  const reversed = { 4: 'critical', 3: 'error', 2: 'warning', 1: 'info', 0: 'debug' };
  const level = reversed[highestSeverity] || 'info';

  // Count correlated alerts
  const alertCount = group.correlated_alerts.length;

  return {
    ...primaryLog,
    level,
    message: mergedMessage,
    logs: group.logs,
    correlated_logs: group.logs.length,
    correlated_alerts: group.correlated_alerts,
    alert_count: alertCount,
    start_time: group.start_time,
    end_time: group.end_time,
    related_logs: group.logs,
  };
}

/**
 * Extract correlation features from a log group
 */
function extractCorrelationFeatures(group) {
  const {
    service,
    error_type,
    logs,
    correlated_alerts = [],
  } = group;

  const keywords = new Set();
  const errorTypes = new Set();

  logs.forEach(log => {
    if (log.error_type) errorTypes.add(log.error_type);
    extractKeywords(log.message || '').forEach(k => keywords.add(k));
  });

  return {
    service,
    primaryErrorType: error_type,
    errorTypes: Array.from(errorTypes),
    keywords: Array.from(keywords),
    logCount: logs.length,
    alertCount: correlated_alerts.length,
    severityDistribution: logs.reduce((acc, log) => {
      acc[log.level?.toLowerCase() || 'unknown'] = (acc[log.level?.toLowerCase() || 'unknown'] || 0) + 1;
      return acc;
    }, {}),
  };
}

function extractKeywords(text) {
  const keywords = new Set();
  const importantTerms = [
    'timeout', 'connection', 'memory', 'cpu', 'disk', 'database', 'network',
    'error', 'fail', 'pool', 'heap', 'oom', 'exception', 'crash', 'slow', 'leak',
  ];
  const lower = (text || '').toLowerCase();
  importantTerms.forEach(term => {
    if (lower.includes(term)) keywords.add(term);
  });
  return Array.from(keywords);
}

/**
 * Correlate an alert with a set of logs
 * Returns enriched alert object if correlation found, null otherwise
 */
function correlateAlertWithLogs(alert, logs) {
  if (!alert || !logs || logs.length === 0) return null;

  const alertType = (alert.type || '').toLowerCase();
  const alertValue = alert.value || '';
  const alertThreshold = alert.threshold || '';

  // Find logs that relate to this alert type
  const relatedLogs = logs.filter((log) => {
    const msg = (log.message || '').toLowerCase();
    const errType = (log.error_type || '').toLowerCase();
    const text = `${msg} ${errType}`;

    if (alertType.includes('cpu') && (text.includes('cpu') || text.includes('load'))) return true;
    if (alertType.includes('memory') && (text.includes('memory') || text.includes('heap') || text.includes('oom'))) return true;
    if (alertType.includes('db') && (text.includes('database') || text.includes('connection') || text.includes('pool'))) return true;
    if (alertType.includes('disk') && (text.includes('disk') || text.includes('storage'))) return true;
    if (alertType.includes('network') && (text.includes('network') || text.includes('timeout') || text.includes('socket'))) return true;

    return false;
  });

  return {
    type: alert.type,
    value: alertValue,
    threshold: alertThreshold,
    correlated_logs: relatedLogs.length || logs.length,
    severity: relatedLogs.length > 0 ? 'high' : 'medium',
  };
}

module.exports = {
  correlateLogs,
  groupByTimeAndService,
  mergeSimilarGroups,
  summarizeGroup,
  extractGroupKeywords,
  extractCorrelationFeatures,
  correlateAlertWithLogs,
};
