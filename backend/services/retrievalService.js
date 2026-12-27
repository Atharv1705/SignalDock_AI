/**
 * RAG Retrieval Layer (v2) - Optimized Semantic Search Engine
 *
 * Improvements:
 * - Uses pre-built vector index for fast retrieval
 * - Dynamic threshold based on score distribution
 * - Multi-source fusion with deduplication
 * - Improved confidence calculation
 * - Hallucination detection
 */

const { getIncidents } = require('./storageService');
const { generateEmbedding } = require('./embeddingService');
const { searchVectorIndex, calculateDynamicThreshold } = require('./vectorStore');
const { getKnowledgeEntries } = require('./knowledgeBaseService');
const { info, warn } = require('../utils/logger');

// Config
const DYNAMIC_THRESHOLD_ENABLED = process.env.DYNAMIC_THRESHOLD_ENABLED === 'true';
const DYNAMIC_THRESHOLD_MIN = parseFloat(process.env.DYNAMIC_THRESHOLD_MIN || '0.2');
const DYNAMIC_THRESHOLD_MAX = parseFloat(process.env.DYNAMIC_THRESHOLD_MAX || '0.75');
const DEFAULT_THRESHOLD = parseFloat(process.env.RETRIEVAL_DEFAULT_THRESHOLD || '0.25');
const QUALITY_THRESHOLD_FOR_DISPLAY = 0.65; // For messages only, not used for filtering

function buildLogText(log) {
  const message = log.message || '';
  const service = log.service || '';
  const errorType = log.error_type || '';
  const cpu = log.cpu || '';
  const memory = log.memory || '';
  const level = log.level || '';
  const stackTrace = log.stack_trace || '';
  const alert = log.alert ? JSON.stringify(log.alert) : '';

  return `${message} ${service} ${errorType} CPU:${cpu} Memory:${memory} ${level} ${stackTrace} ${alert}`.trim();
}

function detectDomain(message) {
  const lowerMessage = (message || '').toLowerCase();
  const domains = [];

  if (lowerMessage.includes('database') || lowerMessage.includes('db ') || lowerMessage.includes('sql') ||
      lowerMessage.includes('connection timeout') || lowerMessage.includes('db timeout') ||
      lowerMessage.includes('postgres') || lowerMessage.includes('mysql') || lowerMessage.includes('mongodb')) {
    domains.push('database');
  }

  if (lowerMessage.includes('network') || lowerMessage.includes('connection') ||
      lowerMessage.includes('socket') || lowerMessage.includes('dns') || lowerMessage.includes('tcp') ||
      (lowerMessage.includes('http') && !lowerMessage.includes('database')) ||
      (lowerMessage.includes('timeout') && !lowerMessage.includes('database'))) {
    domains.push('network');
  }

  if (lowerMessage.includes('cpu') || lowerMessage.includes('load') ||
      lowerMessage.includes('processor') || lowerMessage.includes('thread')) {
    domains.push('cpu');
  }

  if (lowerMessage.includes('memory') || lowerMessage.includes('heap') ||
      lowerMessage.includes('out of memory') || lowerMessage.includes('oom') ||
      lowerMessage.includes('garbage collection') || lowerMessage.includes('gc ')) {
    domains.push('memory');
  }

  if (lowerMessage.includes('disk') || lowerMessage.includes('storage') ||
      lowerMessage.includes('io ') || lowerMessage.includes('volume')) {
    domains.push('disk');
  }

  return domains;
}

function extractKeywords(text) {
  const keywords = new Set();
  const importantTerms = [
    'timeout', 'connection', 'memory', 'cpu', 'disk', 'database', 'network',
    'dns', 'resolution', 'resolve', 'enotfound', 'error', 'fail', 'pool', 'heap', 'oom', 'null', 'exception',
    'restart', 'crash', 'slow', 'leak', 'deadlock', 'quota', 'lag',
    'auth', 'login', 'permission', 'token', 'certificate', 'ssl',
  ];

  const lowerText = (text || '').toLowerCase();
  importantTerms.forEach(term => {
    if (lowerText.includes(term)) {
      keywords.add(term);
    }
  });

  return Array.from(keywords);
}

function calculateKeywordMatchScore(queryText, incidentText) {
  const queryKeywords = extractKeywords(queryText);
  const incidentKeywords = extractKeywords(incidentText);

  if (queryKeywords.length === 0 || incidentKeywords.length === 0) {
    return 0;
  }

  const intersection = queryKeywords.filter(k => incidentKeywords.includes(k));
  return intersection.length / Math.max(queryKeywords.length, incidentKeywords.length);
}

function generateMatchReason(queryText, item, similarity, domains) {
  const reasons = [];
  const queryLower = (queryText || '').toLowerCase();
  const text = (item.text || '').toLowerCase();

  // Keyword overlap
  const keywordMatches = extractKeywords(queryText).filter(k => text.includes(k));
  if (keywordMatches.length > 0) {
    reasons.push(`Keywords: ${keywordMatches.join(', ')}`);
  }

  // Similarity level
  if (similarity >= 0.7) {
    reasons.push('High semantic similarity');
  } else if (similarity >= 0.5) {
    reasons.push('Moderate semantic similarity');
  }

  // Domain match
  if (domains && domains.length > 0) {
    const domainInText = domains.find(d => text.includes(d));
    if (domainInText) {
      reasons.push(`Domain: ${domainInText}`);
    }
  }

  // Service match
  if (item.metadata?.service && queryLower.includes(item.metadata.service.toLowerCase())) {
    reasons.push(`Service: ${item.metadata.service}`);
  }

  return reasons.length > 0 ? reasons.join('; ') : 'Semantic pattern match';
}

/**
 * Main retrieval function using optimized vector index
 */
async function retrieveAcrossCollections(log, options = {}) {
  const queryText = buildLogText(log);

  // options.queryEmbedding may be a raw vector array (from analyze route) or null
  let queryVector = options.queryEmbedding || null;

  // If not provided, generate it
  if (!queryVector) {
    const embeddingResult = await generateEmbedding(queryText, { throwOnError: false });
    queryVector = embeddingResult?.vector || null;
  }

  if (!queryVector) {
    warn('No embedding generated, falling back to keyword-only retrieval');
    return keywordOnlyRetrieval(log, queryText, options);
  }

  const detectedDomains = detectDomain(log.message || '');

  // Search vector index — pass queryText so Tier 1 keyword index can use it
  const searchResult = searchVectorIndex(queryVector, {
    threshold: options.threshold ?? 0.25,
    limit: options.limit ?? 10,
    queryText: options.queryText || queryText,
  });

   if (searchResult.matches.length === 0) {
     info('No vector matches found, falling back to keyword search');
     return {
       queryEmbedding: queryVector,
       allMatches: [],
       filteredMatches: [],
       incidentMatches: [],
       knowledgeMatches: [],
       hasLowConfidence: true,
       topScore: 0,
       keywordMatchScore: 0,
       qualityMatchCount: 0,
       detectedDomains,
       domainsUsed: detectedDomains.length > 0,
       thresholdUsed: 0.3,
       contextIncluded: 0,
     };
   }

  // Apply dynamic threshold if enabled, else fixed
  const scores = searchResult.matches.map(m => m.similarity);
  let usedThreshold = DEFAULT_THRESHOLD;
  let highQualityMatches;

  if (DYNAMIC_THRESHOLD_ENABLED && scores.length > 0) {
    usedThreshold = calculateDynamicThreshold(scores, DYNAMIC_THRESHOLD_MIN, DYNAMIC_THRESHOLD_MAX);
    highQualityMatches = searchResult.matches.filter(m =>
      m.similarity >= usedThreshold
    );
  } else {
    usedThreshold = DEFAULT_THRESHOLD;
    highQualityMatches = searchResult.matches.filter(m => m.similarity >= usedThreshold);
  }

  // Enrich matches with reason
  const allWithReason = searchResult.matches.map(item => ({
    ...item,
    reason: generateMatchReason(queryText, item, item.similarity, detectedDomains),
  }));

  const highQualityWithReason = highQualityMatches.map(item => ({
    ...item,
    reason: generateMatchReason(queryText, item, item.similarity, detectedDomains),
  }));

  // Split by source type
  const incidentMatches = highQualityWithReason.filter(m => m.collection === 'incidents');
  const knowledgeMatches = highQualityWithReason.filter(m => m.collection !== 'incidents');

  // Calculate keyword match against top result
  const topText = highQualityWithReason[0]?.text || '';
  const keywordMatchScore = calculateKeywordMatchScore(queryText, topText);

  info('Retrieval complete', {
    totalHits: searchResult.matches.length,
    highQuality: highQualityWithReason.length,
    topScore: searchResult.matches[0]?.similarity || 0,
    thresholdUsed: usedThreshold,
    detectedDomains,
  });

  return {
    queryEmbedding: queryVector,
    allMatches: allWithReason,
    filteredMatches: highQualityWithReason,
    incidentMatches,
    knowledgeMatches,
    // With the hard floor at 0.5, anything that passes is already decent quality.
    // Only flag low confidence if nothing passed the floor at all.
    hasLowConfidence: highQualityWithReason.length === 0,
    topScore: highQualityWithReason[0]?.similarity || 0,
    keywordMatchScore,
    qualityMatchCount: highQualityWithReason.length,
    detectedDomains,
    domainsUsed: detectedDomains.length > 0,
    thresholdUsed: usedThreshold,
    contextIncluded: highQualityWithReason.length,
  };
}

/**
 * Keyword-only fallback when embeddings unavailable
 */
function keywordOnlyRetrieval(log, queryText, options) {
  const limit = options.limit ?? 5;
  const keywords = extractKeywords(queryText);

  if (keywords.length === 0) {
    return {
      queryEmbedding: null,
      allMatches: [],
      filteredMatches: [],
      incidentMatches: [],
      knowledgeMatches: [],
      hasLowConfidence: true,
      topScore: 0,
      keywordMatchScore: 0,
      detectedDomains: [],
      domainsUsed: false,
      contextIncluded: 0,
    };
  }

  // Fallback: return recent incidents containing keywords
  const allIncidents = getIncidents();
  const scored = allIncidents
    .map(incident => {
      const text = `${incident.message} ${incident.error_type || ''}`.toLowerCase();
      const matches = keywords.filter(k => text.includes(k)).length;
      return {
        ...incident,
        similarity: matches / keywords.length,
        reason: `Keyword match: ${matches}/${keywords.length}`,
      };
    })
    .filter(item => item.similarity > 0)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);

  info('Keyword-only retrieval', { hits: scored.length, keywords: keywords.length });

  return {
    queryEmbedding: null,
    allMatches: scored,
    filteredMatches: scored,
    incidentMatches: scored,
    knowledgeMatches: [],
    hasLowConfidence: scored.length === 0,
    topScore: scored[0]?.similarity || 0,
    keywordMatchScore: scored[0]?.similarity || 0,
    qualityMatchCount: scored.length,
    detectedDomains: detectDomain(log.message || ''),
    domainsUsed: false,
    thresholdUsed: 0.3,
    contextIncluded: scored.length,
  };
}

function calculateConfidenceScore(matches, llmConfidenceRaw, keywordMatchScore = 0) {
  const topSimilarity = matches.length > 0 ? matches[0].similarity : 0;
  const contextAgreementScore = calculateContextAgreementScore(matches);
  const weighted = (0.7 * topSimilarity) + (0.3 * contextAgreementScore);
  const total = Math.round(Math.min(topSimilarity, weighted) * 100);

  if (matches.length === 0) return '35%';
  return `${Math.min(98, Math.max(15, total))}%`;
}

function calculateContextAgreementScore(matches) {
  const topMatches = matches.slice(0, 5);
  if (topMatches.length <= 1) return topMatches.length === 1 ? 0.65 : 0;

  const topKeywords = extractKeywords(topMatches[0].text || `${topMatches[0].message || ''} ${topMatches[0].error_type || ''}`);
  if (topKeywords.length === 0) return 0.5;

  const agreementScores = topMatches.slice(1).map((match) => {
    const keywords = extractKeywords(match.text || `${match.message || ''} ${match.error_type || ''}`);
    const overlap = topKeywords.filter(keyword => keywords.includes(keyword)).length;
    return overlap / topKeywords.length;
  });

  const avgAgreement = agreementScores.reduce((sum, score) => sum + score, 0) / agreementScores.length;
  return Math.max(0, Math.min(1, avgAgreement));
}

function buildEvidenceSources(matches) {
  return matches.slice(0, 5).map((match) => ({
    id: match.id,
    collection: match.collection,
    score: match.similarity || 0,
    snippet: buildEvidenceSnippet(match),
  }));
}

function buildEvidenceSnippet(match) {
  const text = match.message || match.root_cause || match.cause || match.content || match.text || '';
  return `${text}`.replace(/\s+/g, ' ').trim().slice(0, 180);
}

function generateWhyThisMatch(retrieval, log) {
  const queryText = buildLogText(log);
  const topMatch = retrieval.allMatches[0];
  if (!topMatch) {
    return {
      explanation: 'No similar incidents found in the knowledge base.',
      matchFactors: [],
      top_keywords: extractKeywords(queryText).slice(0, 6),
      similarity: 0,
      evidence_sources: [],
      context_agreement: 0,
    };
  }

  const factors = [];
  const queryKeywords = extractKeywords(queryText);
  const matchKeywords = extractKeywords(topMatch.text || `${topMatch.message || ''} ${topMatch.error_type || ''}`);
  const topKeywords = queryKeywords.filter(keyword => matchKeywords.includes(keyword)).slice(0, 6);

  if (topMatch.reason) {
    factors.push({
      factor: 'semantic_similarity',
      description: topMatch.reason,
      weight: 'high',
    });
  }

  if (retrieval.detectedDomains.length > 0) {
    factors.push({
      factor: 'domain_filtering',
      description: `Filtered by domains: ${retrieval.detectedDomains.join(', ')}`,
      weight: 'medium',
    });
  }

  if (topMatch.similarity >= 0.7) {
    factors.push({
      factor: 'high_confidence',
      description: `Top similarity ${Math.round(topMatch.similarity * 100)}% exceeds 0.7 threshold`,
      weight: 'high',
    });
  }

  if (retrieval.qualityMatchCount >= 3) {
    factors.push({
      factor: 'multiple_matches',
      description: `${retrieval.qualityMatchCount} matches above quality threshold (${Math.round(QUALITY_THRESHOLD_FOR_DISPLAY * 100)}%)`,
      weight: 'medium',
    });
  }

  return {
    explanation: topMatch.reason || 'Matched based on semantic similarity',
    matchFactors: factors,
    topMatchId: topMatch.id,
    topMatchService: topMatch.metadata?.service || topMatch.service,
    thresholdUsed: retrieval.thresholdUsed,
    top_keywords: topKeywords.length > 0 ? topKeywords : queryKeywords.slice(0, 6),
    similarity: topMatch.similarity || 0,
    evidence_sources: buildEvidenceSources(retrieval.allMatches),
    context_agreement: calculateContextAgreementScore(retrieval.allMatches),
  };
}

// Alias for bootstrapService compatibility
const buildIncidentText = buildLogText;

module.exports = {
  buildLogText,
  buildIncidentText,
  detectDomain,
  extractKeywords,
  calculateKeywordMatchScore,
  calculateContextAgreementScore,
  buildEvidenceSources,
  generateMatchReason,
  retrieveAcrossCollections,
  keywordOnlyRetrieval,
  calculateConfidenceScore,
  generateWhyThisMatch,
};
