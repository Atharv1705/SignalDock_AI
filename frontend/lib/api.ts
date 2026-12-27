// Use the backend directly when configured.
// The Next.js dev rewrite proxy can drop long-running LLM requests on Windows.
// The proxy is configured in next.config.js to forward /api/* → backend.
const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '';

export interface AlertInput {
  type: string;
  value: string;
  threshold: string;
}

export interface LogEntry {
  service?: string;
  level?: string;
  severity?: string;
  message?: string;
  timestamp?: string;
  error_type?: string;
  stack_trace?: string;
  source?: string;
  [key: string]: unknown;
}

export interface SimilarIncident {
  id: string;
  service: string;
  level: string;
  message: string;
  similarity: number;
  root_cause: string;
  solution: string;
  reason?: string | null;
}

export interface KnowledgeSource {
  id: string;
  collection: string;
  title: string;
  content: string;
  similarity: number;
  tags: string[];
  reason?: string | null;
}

export interface RemediationAction {
  action: string;
  command: string;
  rationale: string;
  risk?: string;
  impact?: string;
  when_to_use?: string;
  automated?: boolean;
}

export interface RetrievalMetadata {
  topScore: number;
  keywordMatchScore: number;
  qualityMatchCount: number;
  detectedDomains: string[];
  thresholdUsed: number;
  contextIncluded: number;
}

export interface WhyThisMatch {
  explanation: string;
  matchFactors: Array<{ factor: string; description: string; weight: string }>;
  topMatchId?: string;
  topMatchService?: string;
  thresholdUsed?: number;
  top_keywords?: string[];
  similarity?: number;
  context_agreement?: number;
  evidence_sources?: Array<{ id: string; collection?: string; score: number; snippet: string }>;
}

export interface CorrelationSummary {
  total_logs: number;
  groups_found: number;
  group_selected: number;
  services: string[];
  error_types: string[];
  highest_level: string;
  time_window_ms: number;
}

export interface AnalysisResult {
  system?: string;
  failure_mode?: string;
  operational_cause?: string;
  evidence?: string[];
  root_cause: string;
  solution: string;
  confidence: string;
  prevention: string;
  similar_incidents: SimilarIncident[];
  knowledge_sources: KnowledgeSource[];
  remediation_actions: RemediationAction[];
  correlated_alert?: {
    type: string;
    value: string;
    threshold: string;
    correlated_logs: number;
  } | null;
  correlated_logs_count?: number;
  correlation_summary?: CorrelationSummary;
  why_this_match?: WhyThisMatch;
  retrieval_metadata?: RetrievalMetadata;
}

export interface Incident {
  id: string;
  service: string;
  level: string;
  severity: string;
  message: string;
  error_type: string;
  stack_trace: string | null;
  timestamp: string;
  created_at: string;
  root_cause: string;
  solution: string;
  confidence: string;
  prevention: string;
  similar_incidents: SimilarIncident[];
  knowledge_sources?: KnowledgeSource[];
  remediation_actions?: RemediationAction[];
  correlated_logs_count?: number;
  feedback?: { helpful: number; notHelpful: number };
  retrieval_metadata?: RetrievalMetadata;
  source?: string;
}

export interface Stats {
  total: number;
  critical: number;
  avgConfidence: number;
  byService: Record<string, number>;
  bySeverity: Record<string, number>;
  bySource: Record<string, number>;
  last7Days: Record<string, number>;
  collections: Record<string, number>;
}

export interface SystemMetrics {
  // Top-level KPIs
  retrieval_accuracy: string;
  avg_confidence: string;
  feedback_rate: string;
  feedback_positive_rate: string;
  // Detailed
  analyses: { total: number; errors: number; error_rate: string };
  retrieval: {
    hits: number;
    misses: number;
    accuracy: string;
    avg_top_score: number | null;
    avg_context_matches: number | null;
  };
  confidence: { avg: number | null; p50: number; p10: number; samples: number };
  feedback: {
    total: number;
    positive: number;
    negative: number;
    rate: string;
    positive_rate: string;
  };
  performance: {
    avg_response_ms: number | null;
    p50_ms: number;
    p95_ms: number;
    p99_ms: number;
    samples: number;
  };
  domain_coverage: Record<string, number>;
  hourly_volume: Array<{ hour: string; count: number }>;
  started_at: string;
  last_updated: string | null;
}

export interface AnalyzePayload {
  log?: LogEntry;
  logs?: LogEntry[];
  alert?: AlertInput;
}

export interface IncidentsResponse {
  count: number;
  total: number;
  page: number;
  totalPages: number;
  incidents: Incident[];
}

async function fetchAPI<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const controller = new AbortController();
  // 120s timeout for LLM inference endpoints, 15s for everything else
  const isLLM = endpoint.includes('/analyze') && options?.method === 'POST';
  const timeoutMs = isLLM ? 120000 : 15000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...options?.headers,
      },
    });

    clearTimeout(timer);

    if (!response.ok) {
      const text = await response.text();
      let msg = `HTTP ${response.status}`;
      try { msg = JSON.parse(text).error || msg; } catch { /* use status */ }
      throw new Error(msg);
    }

    return response.json() as Promise<T>;
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Request timed out after ${timeoutMs / 1000}s`);
    }
    throw err;
  }
}

export const api = {
  async analyzeLog(payload: AnalyzePayload): Promise<{ analysis: AnalysisResult; incident_id: string }> {
    return fetchAPI('/api/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async storeLog(log: LogEntry): Promise<{ success: boolean; id: string }> {
    return fetchAPI('/api/logs', {
      method: 'POST',
      body: JSON.stringify(log),
    });
  },

  async storeLogBatch(logs: LogEntry[]): Promise<{ success: boolean; count: number; logs: LogEntry[] }> {
    return fetchAPI('/api/logs/batch', {
      method: 'POST',
      body: JSON.stringify({ logs }),
    });
  },

  async simulateCloudWatch(input?: { logGroup?: string; service?: string }) {
    return fetchAPI<{ success: boolean; simulated: number; log_group: string; logs: LogEntry[] }>(
      '/api/logs/cloudwatch/simulate',
      {
        method: 'POST',
        body: JSON.stringify(input || {}),
      }
    );
  },

  async getIncidents(params?: {
    service?: string;
    level?: string;
    severity?: string;
    search?: string;
    page?: number;
    limit?: number;
  }): Promise<IncidentsResponse> {
    const query = new URLSearchParams();
    if (params?.service) query.set('service', params.service);
    if (params?.level) query.set('level', params.level);
    if (params?.severity) query.set('severity', params.severity);
    if (params?.search) query.set('search', params.search);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));

    return fetchAPI<IncidentsResponse>(
      `/api/incidents${query.toString() ? `?${query.toString()}` : ''}`
    );
  },

  async getStats() {
    return fetchAPI<{ success: boolean; stats: Stats }>('/api/incidents/stats');
  },

  async getMetrics() {
    return fetchAPI<{ success: boolean; metrics: SystemMetrics }>('/api/incidents/metrics');
  },

  async getAnalyzeMetrics() {
    return fetchAPI<{ success: boolean; metrics: SystemMetrics }>('/api/analyze/metrics');
  },

  async getInsights() {
    return fetchAPI<{
      success: boolean;
      insights: {
        total_incidents: number;
        by_service: Record<string, number>;
        by_severity: Record<string, number>;
        feedback_summary: { helpful: number; notHelpful: number };
        top_issues: Array<{ issue: string; count: number }>;
      };
    }>('/api/analyze/insights');
  },

  async submitFeedback(incidentId: string, helpful: boolean) {
    return fetchAPI<{ success: boolean }>(`/api/incidents/${incidentId}/feedback`, {
      method: 'PUT',
      body: JSON.stringify({ helpful }),
    });
  },

  async streamBatch(logs: LogEntry[]): Promise<{ success: boolean; count: number; message: string }> {
    return fetchAPI('/api/stream', {
      method: 'POST',
      body: JSON.stringify({ logs }),
    });
  },

  async healthCheck() {
    return fetchAPI<{
      status: string;
      ollama: boolean;
      models: string[];
      embeddings: { model: string; cached_vectors: number; dimension: number };
      collections: Record<string, number>;
      stream_clients: number;
      vector_index: { totalVectors: number; collections: Record<string, number>; builtAt: string };
      metrics_summary: SystemMetrics;
      circuit_breakers: Array<{ name: string; state: string; failureCount: number }>;
    }>('/api/health');
  },

  getLogStreamUrl() {
    // EventSource requires an absolute URL
    const base = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';
    return `${base}/api/logs/stream`;
  },
};

export default api;
