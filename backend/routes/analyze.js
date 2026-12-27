const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { processLog, normalizeBatch, validateLogPayload } = require('../services/logProcessor');
const { generateEmbedding } = require('../services/embeddingService');
const { retrieveAcrossCollections, calculateConfidenceScore, generateWhyThisMatch } = require('../services/retrievalService');
const { generateRCA } = require('../services/rcaService');
const { saveIncident, saveAlert, updateIncident, getIncidents } = require('../services/storageService');
const { correlateAlertWithLogs, correlateLogs, summarizeGroup } = require('../services/correlationService');
const { generateRemediationActions } = require('../services/remediationService');
const { broadcast } = require('../services/streamService');
const { recordAnalysis, recordFeedback, recordError, getMetrics } = require('../services/metricsService');
const { info, warn, error: logError } = require('../utils/logger');

const router = express.Router();

router.post('/', async (req, res, next) => {
  try {
    const { log: singleLog, logs: rawLogs, alert } = req.body || {};

    if (singleLog) {
      const validationError = validateLogPayload(singleLog);
      if (validationError) {
        return res.status(400).json({
          success: false,
          error: validationError,
        });
      }
    }

    if (rawLogs && (!Array.isArray(rawLogs) || rawLogs.length === 0)) {
      return res.status(400).json({
        success: false,
        error: 'logs must be a non-empty array when provided',
      });
    }

    if (!singleLog && !rawLogs) {
      return res.status(400).json({
        success: false,
        error: 'Provide either log or logs for analysis',
      });
    }

     const normalizedLogs = rawLogs ? normalizeBatch(rawLogs) : [processLog(singleLog)];

     // Use advanced correlation for multiple logs
     const correlationResult = correlateLogs(normalizedLogs);
     const groups = correlationResult.groups;
     const selectedGroup = groups.length > 0 ? groups[0] : { logs: normalizedLogs };

     const correlatedAlert = correlateAlertWithLogs(alert, normalizedLogs);
     if (correlatedAlert) {
       selectedGroup.correlated_alerts = selectedGroup.correlated_alerts || [];
       selectedGroup.correlated_alerts.push(correlatedAlert);
       saveAlert({
         id: uuidv4(),
         ...correlatedAlert,
         service: normalizedLogs[0]?.service || 'unknown',
         timestamp: new Date().toISOString(),
       });
     }

     const analysisLog = summarizeGroup(selectedGroup, correlatedAlert);

     // Build correlation summary for the response
     const correlationSummary = {
       total_logs:      normalizedLogs.length,
       groups_found:    correlationResult.groups.length,
       group_selected:  selectedGroup.logs ? selectedGroup.logs.length : 1,
       services:        [...new Set(normalizedLogs.map(l => l.service).filter(Boolean))],
       error_types:     [...new Set(normalizedLogs.map(l => l.error_type).filter(Boolean))],
       highest_level:   analysisLog.level,
       time_window_ms:  parseInt(process.env.CORRELATION_WINDOW_MS || '300000', 10),
     };

    let queryEmbedding = null;
    let queryText = '';
    try {
      queryText = `${analysisLog.message} ${analysisLog.service} ${analysisLog.error_type || ''}`.trim();
      const embeddingResult = await generateEmbedding(queryText, {
        cacheKey: `analysis:${analysisLog.id}`,
      });
      // generateEmbedding returns { vector, metadata } — extract the raw vector
      queryEmbedding = embeddingResult?.vector || null;
    } catch (error) {
      warn('Embedding generation failed, continuing without retrieval', {
        error: error.message,
        service: analysisLog.service,
      });
    }

    const retrieval = await retrieveAcrossCollections(analysisLog, {
      queryEmbedding,
      queryText,   // passed separately so vectorStore Tier 1 can use it
      limit: 5,
      threshold: 0.2,
    });

    let rca;
    const contextForLLM = retrieval.hasLowConfidence ? [] : retrieval.filteredMatches;

    if (retrieval.hasLowConfidence) {
      info('Low similarity detected, using focused RCA', {
        topScore: retrieval.topScore,
        detectedDomains: retrieval.detectedDomains,
      });
      rca = await generateRCA(analysisLog, []);
    } else {
      rca = await generateRCA(analysisLog, contextForLLM);
    }
    
    let confidence = calculateConfidenceScore(retrieval.allMatches, rca.confidence, retrieval.keywordMatchScore);
    if ((rca.system === 'unknown' || rca.failure_mode === 'unclassified operational failure') && (rca.evidence || []).length === 0) {
      const numericConfidence = parseInt(confidence, 10);
      confidence = `${Math.min(Number.isNaN(numericConfidence) ? 45 : numericConfidence, 45)}%`;
    }
    const remediation_actions = generateRemediationActions(
      { ...rca, confidence },
      analysisLog,
      correlatedAlert
    );

    const incident = {
      id: uuidv4(),
      service: analysisLog.service,
      level: analysisLog.level,
      severity: analysisLog.severity,
      message: analysisLog.message,
      error_type: analysisLog.error_type,
      stack_trace: analysisLog.stack_trace || null,
      timestamp: analysisLog.timestamp,
      created_at: new Date().toISOString(),
      metadata: analysisLog.metadata,
      raw: analysisLog.raw,
      text: analysisLog.message,
      correlated_logs: normalizedLogs,
      correlated_logs_count: analysisLog.correlated_logs,
      alert: correlatedAlert,
      embedding: queryEmbedding,
      system: rca.system,
      failure_mode: rca.failure_mode,
      operational_cause: rca.operational_cause,
      evidence: rca.evidence || [],
      root_cause: rca.root_cause,
      cause: rca.root_cause,
      solution: rca.solution,
      prevention: rca.prevention,
      confidence,
      source: analysisLog.source || 'incident',
      related_ids: retrieval.incidentMatches.map((item) => item.id),
      feedback: { helpful: 0, notHelpful: 0 },
      similar_incidents: retrieval.incidentMatches.map(formatIncidentMatch),
      knowledge_sources: retrieval.knowledgeMatches.map(formatKnowledgeMatch),
      remediation_actions,
       retrieval_metadata: {
         topScore: retrieval.topScore,
         keywordMatchScore: retrieval.keywordMatchScore,
         qualityMatchCount: retrieval.qualityMatchCount,
         detectedDomains: retrieval.detectedDomains,
         thresholdUsed: retrieval.thresholdUsed,
         contextIncluded: contextForLLM.length,
       },
    };

    saveIncident(incident);
    broadcast('incident_analyzed', incident);

    // Record metrics (async, don't block response)
    try {
      const startTime = req.headers['x-start-time'] ? parseInt(req.headers['x-start-time'], 10) : Date.now();
      recordAnalysis({
        confidence,
        retrievalResult: retrieval,
        responseTimeMs: Date.now() - startTime,
      });
    } catch (err) {
      warn('Failed to record metrics', { error: err.message });
    }

    res.json({
      success: true,
      analysis: {
        system: incident.system,
        failure_mode: incident.failure_mode,
        operational_cause: incident.operational_cause,
        evidence: incident.evidence,
        root_cause: incident.root_cause,
        solution: incident.solution,
        confidence: incident.confidence,
        prevention: incident.prevention,
        similar_incidents: incident.similar_incidents,
        knowledge_sources: incident.knowledge_sources,
        remediation_actions,
        correlated_alert: correlatedAlert,
        correlated_logs_count: incident.correlated_logs_count,
        correlation_summary: correlationSummary,
        why_this_match: generateWhyThisMatch(retrieval, analysisLog),
        retrieval_metadata: incident.retrieval_metadata,
      },
      incident_id: incident.id,
    });
  } catch (error) {
    recordError();
    next(error);
  }
});

function formatIncidentMatch(item) {
  return {
    id: item.id,
    service: item.service,
    level: item.level || item.severity || 'info',
    message: item.message || item.context || item.error || 'No message available',
    similarity: item.similarity,
    reason: item.reason || null,
    root_cause: item.root_cause || item.cause || 'No cause recorded',
    solution: item.solution || 'No solution recorded',
  };
}

function formatKnowledgeMatch(item) {
  return {
    id: item.id,
    collection: item.collection,
    source: item.source,
    title: item.title,
    content: item.content,
    similarity: item.similarity,
    reason: item.reason || null,
    tags: item.tags || [],
  };
}

// POST /api/analyze/feedback — convenience alias (same as PUT /api/incidents/:id/feedback)
router.post('/feedback', async (req, res, next) => {
  try {
    const { incident_id, helpful } = req.body || {};

    if (!incident_id || typeof helpful !== 'boolean') {
      return res.status(400).json({
        success: false,
        error: 'Provide incident_id (string) and helpful (boolean)',
      });
    }

    const updated = updateIncident(incident_id, {
      feedback: { helpful: helpful ? 1 : 0, notHelpful: helpful ? 0 : 1 },
    });

    if (!updated) {
      return res.status(404).json({
        success: false,
        error: 'Incident not found',
      });
    }

    // Record metric — use incident_id from body, not req.params.id (which is undefined here)
    recordFeedback(incident_id, helpful);

    info('Incident feedback recorded', { incident_id, helpful });

    res.json({
      success: true,
      message: `Incident marked as ${helpful ? 'helpful' : 'not helpful'}`,
      incident_id,
    });
  } catch (error) {
    recordError();
    next(error);
  }
});

/**
 * GET /api/analyze/metrics
 * Full RAG evaluation metrics — retrieval accuracy, confidence, latency, feedback
 */
router.get('/metrics', (req, res, next) => {
  try {
    res.json({ success: true, metrics: getMetrics() });
  } catch (error) {
    next(error);
  }
});

router.get('/insights', async (req, res, next) => {
  try {
    const incidents = getIncidents();
    
    const insights = {
      total_incidents: incidents.length,
      by_service: {},
      by_severity: {},
      feedback_summary: { helpful: 0, notHelpful: 0 },
      top_issues: [],
    };

    incidents.forEach(inc => {
      const svc = inc.service || 'unknown';
      insights.by_service[svc] = (insights.by_service[svc] || 0) + 1;
      
      const sev = inc.severity || 'unknown';
      insights.by_severity[sev] = (insights.by_severity[sev] || 0) + 1;
      
      if (inc.feedback) {
        insights.feedback_summary.helpful += inc.feedback.helpful || 0;
        insights.feedback_summary.notHelpful += inc.feedback.notHelpful || 0;
      }
    });

    const issueCounts = {};
    incidents.forEach(inc => {
      const cause = inc.root_cause || inc.cause || 'unknown';
      issueCounts[cause] = (issueCounts[cause] || 0) + 1;
    });

    insights.top_issues = Object.entries(issueCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([issue, count]) => ({ issue, count }));

    res.json({
      success: true,
      insights,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
