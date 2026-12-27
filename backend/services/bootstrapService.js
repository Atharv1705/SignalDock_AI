const {
  loadDataStore,
  replaceIncidents,
  replaceKnowledgeCollection,
  replaceLogs,
  replaceVectorStore,
} = require('./storageService');
const { buildIncidentText } = require('./retrievalService');
const { buildKnowledgeText, getKnowledgeEntries } = require('./knowledgeBaseService');
const { ensureCollectionEmbeddings, getEmbeddingCacheStats } = require('./embeddingService');
const { buildVectorIndex, validateVectorStore, getVectorStoreStats } = require('./vectorStore');
const { info, warn, error: logError } = require('../utils/logger');

async function bootstrapData() {
  const snapshot = loadDataStore();
  snapshot.incidents = normalizeIncidentCollection(snapshot.incidents);
  snapshot.logs = normalizeLogCollection(snapshot.logs);
  replaceIncidents(snapshot.incidents);
  replaceLogs(snapshot.logs);
  
  info('Data store loaded', {
    incidents: snapshot.incidents.length,
    logs: snapshot.logs.length,
    alerts: snapshot.alerts.length,
    runbooks: snapshot.runbooks.length,
    docs: snapshot.docs.length,
    githubIssues: snapshot.githubIssues.length,
  });

  info('Ensuring embeddings for incidents');
  await ensureCollectionEmbeddings('incidents', snapshot.incidents, buildIncidentText, replaceIncidents);

  info('Ensuring embeddings for knowledge base');
  await ensureCollectionEmbeddings('runbooks', snapshot.runbooks, buildKnowledgeText, (items) =>
    replaceKnowledgeCollection('runbooks', items)
  );
  await ensureCollectionEmbeddings('docs', snapshot.docs, buildKnowledgeText, (items) =>
    replaceKnowledgeCollection('docs', items)
  );
  await ensureCollectionEmbeddings('githubIssues', snapshot.githubIssues, buildKnowledgeText, (items) =>
    replaceKnowledgeCollection('githubIssues', items)
  );

   const vectorStore = buildUnifiedVectorStore(snapshot.incidents);
   replaceVectorStore(vectorStore);

   const stats = getEmbeddingCacheStats();
   info('Embedding cache ready', stats);

   const incidentsWithEmbeddings = snapshot.incidents.filter(i => i.embedding?.length > 0).length;
   info('Embedding coverage', {
     withEmbeddings: incidentsWithEmbeddings,
     total: snapshot.incidents.length,
   });

   // Build optimized vector index
   info('Building vector index...');
   buildVectorIndex();

   // Validate embeddings
   const validation = validateVectorStore();
   if (!validation.valid) {
     warn('Vector store validation issues', {
       issueCount: validation.issues.length,
       firstFew: validation.issues.slice(0, 5),
     });
   } else {
     info('Vector store validation passed', validation.stats);
   }

   const vStats = getVectorStoreStats();
   info('Vector store ready', vStats);
 }

function normalizeIncidentCollection(incidents) {
  return incidents.map((incident) => {
    const severity = incident.severity || inferSeverityFromLegacyIncident(incident);
    const confidence = incident.confidence || getDefaultConfidenceForSeverity(severity);
    const source = incident.source || 'hdfs';
    const related_ids = incident.related_ids || [];
    return {
      ...incident,
      service: incident.service || 'unknown',
      message: incident.message || incident.context || incident.error || 'No message recorded',
      context: incident.context || incident.message || incident.error || '',
      root_cause: incident.root_cause || incident.cause || 'Historical incident record',
      cause: incident.cause || incident.root_cause || 'Historical incident record',
      prevention: incident.prevention || 'Monitor for recurrence and document recovery steps.',
      level: incident.level || mapSeverityToLevel(severity),
      severity,
      confidence,
      source,
      domain: incident.domain || 'unknown',
      text: incident.text || buildIncidentText({
        ...incident,
        severity,
        root_cause: incident.root_cause || incident.cause,
      }),
      metadata: {
        source_line_id: incident.source_line_id || null,
        source_event_id: incident.source_event_id || null,
        ...(incident.metadata || {}),
      },
      feedback: normalizeFeedback(incident.feedback),
      related_ids,
      created_at: incident.created_at || incident.timestamp || new Date().toISOString(),
      timestamp: incident.timestamp || incident.created_at || new Date().toISOString(),
      tags: incident.tags || [],
    };
  });
}

function normalizeLogCollection(logs) {
  return logs.map((log) => ({
    ...log,
    raw: log.raw || log.message || '',
    normalized: log.normalized || log.message || '',
    service: log.service || 'unknown',
    severity: log.severity || inferSeverityFromLegacyIncident(log),
  }));
}

function inferSeverityFromLegacyIncident(incident) {
  const level = `${incident.level || ''}`.toLowerCase();
  if (['critical', 'error'].includes(level)) return 'high';
  if (level === 'warning') return 'medium';
  return 'low';
}

function mapSeverityToLevel(severity) {
  if (severity === 'high') return 'error';
  if (severity === 'medium') return 'warning';
  return 'info';
}

function getDefaultConfidenceForSeverity(severity) {
  if (severity === 'high') return '82%';
  if (severity === 'medium') return '68%';
  return '54%';
}

function normalizeFeedback(feedback) {
  if (feedback && typeof feedback === 'object') {
    return {
      helpful: feedback.helpful || 0,
      notHelpful: feedback.notHelpful || 0,
    };
  }

  return {
    helpful: feedback === true ? 1 : 0,
    notHelpful: feedback === false ? 1 : 0,
  };
}

function buildUnifiedVectorStore(incidents) {
  const incidentEntries = incidents.map((incident) => ({
    id: incident.id,
    text: incident.text || buildIncidentText(incident),
    source: incident.source || 'incident',
    embedding: incident.embedding || [],
    metadata: {
      collection: 'incidents',
      service: incident.service,
      severity: incident.severity,
      tags: incident.tags || [],
      related_ids: incident.related_ids || [],
    },
  }));

  const knowledgeEntries = getKnowledgeEntries().map((entry) => ({
    id: entry.id,
    text: entry.text,
    source: entry.source,
    embedding: entry.embedding || [],
    metadata: entry.metadata,
  }));

  return [...incidentEntries, ...knowledgeEntries];
}

module.exports = {
  bootstrapData,
};
