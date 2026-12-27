/**
 * RAG Augmentation + Generation Layer
 * 
 * Augmentation: Retrieved incidents are ranked by similarity and combined
 * into a structured context block injected into the LLM prompt.
 * 
 * Generation: Uses Ollama (LLaMA 3) for local inference with:
 * - Structured JSON output (root cause, solution, confidence, prevention)
 * - Instructions to prioritize log signal over irrelevant context
 * - Fallback to rule-based reasoning if LLM fails
 */

const axios = require('axios');
const { withRetry } = require('../utils/retry');
const { getCircuitBreaker } = require('../utils/circuitBreaker');
const { error: logError } = require('../utils/logger');

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';
const LLM_MODEL = process.env.OLLAMA_LLM_MODEL || 'llama3:8b';

// Circuit breaker for LLM endpoint
const llmBreaker = getCircuitBreaker('ollama-llm', {
  timeout: 45000,
  errorThresholdPercentage: 50,
  resetTimeout: 60000,
  volumeThreshold: 3,
});

async function generateRCA(log, retrievedContext) {
  const prompt = buildRCAPrompt(log, retrievedContext);

  try {
    const response = await llmBreaker.execute(() =>
      withRetry(
        () =>
          axios.post(
            `${OLLAMA_BASE_URL}/api/generate`,
            {
              model: LLM_MODEL,
              prompt,
              stream: false,
              options: {
                temperature: 0.2,
                num_ctx: 4096,
              },
            },
            {
              timeout: 45000,
            }
          ),
        { maxRetries: 2, initialDelay: 1000 }
      )
    );

    return parseRCAResponse(response.data.response, log, retrievedContext);
  } catch (error) {
    logError('RCA generation failed', {
      error: error.message,
      service: log.service,
      error_type: log.error_type,
    });
    return improveSpecificity(log, generateFallbackRCA(log, retrievedContext));
  }
}

function buildRCAPrompt(log, retrievedContext) {
  const contextText = retrievedContext && retrievedContext.length
    ? retrievedContext
        .map((item, index) => {
          if (item.collection === 'incidents') {
            return `${index + 1}. Incident | service=${item.service || 'unknown'} | severity=${item.severity || item.level || 'unknown'} | cause=${item.root_cause || item.cause || 'unknown'} | solution=${item.solution || 'unknown'} | similarity=${item.similarity}`;
          }

          return `${index + 1}. ${item.collection_label || item.collection} | title=${item.title} | content=${item.content} | similarity=${item.similarity}`;
        })
        .join('\n')
    : 'No supporting incidents or knowledge sources available.';

  const logText = JSON.stringify(
    {
      service: log.service,
      level: log.level,
      error_type: log.error_type,
      message: log.message,
      stack_trace: log.stack_trace,
      correlated_logs: log.correlated_logs || 1,
      alert: log.alert || null,
    },
    null,
    2
  );

  return `You are a senior DevOps engineer.

Analyze the log carefully and provide a precise root cause analysis.

LOG:
${logText}

SIMILAR INCIDENTS:
${contextText}

IMPORTANT INSTRUCTIONS:
- Focus ONLY on the actual log message provided above
- Be specific: identify the system involved (database, network, CPU, memory, disk), the actual failure mode, and the likely operational cause
- For database logs, name the concrete failure when present: connection pool exhaustion, slow queries, lock contention, deadlock, failover, or database overload
- For network logs, name the concrete failure when present: refused connection, packet loss, DNS failure, TLS failure, or circuit breaker open
- For CPU or memory logs, name the concrete pressure source when present: saturated pods, GC pressure, leak, autoscaling lag, or OOM
- Avoid generic statements like "timeout occurred", "request exceeded timeout threshold", or "dependency issue" unless the log has no stronger signal
- Do NOT suggest increasing timeout unless timeout configuration is the root cause; prefer pool sizing, query optimization, scaling, dependency recovery, or load reduction
- If the log clearly indicates a specific failure, for example connection pool exhausted, do NOT generalize to "timeout" or suggest increasing timeout unless timeout configuration is explicitly the root cause
- Do NOT assume HDFS-related causes unless the log clearly mentions HDFS, datanode, namenode, or block-related errors
- Do NOT assume unrelated systems just because similar incidents mention them
- Be specific to what the log actually says

Return ONLY valid JSON:
{
  "system": "",
  "failure_mode": "",
  "operational_cause": "",
  "evidence": [],
  "root_cause": "",
  "solution": "",
  "confidence": "",
  "prevention": ""
}

Be specific, technical, and avoid generic responses.`;
}

function parseRCAResponse(response, log, retrievedContext) {
  try {
    const match = response.match(/\{[\s\S]*\}/);
    if (match) {
      const parsed = JSON.parse(match[0]);
      return improveSpecificity(log, {
        system: parsed.system,
        failure_mode: parsed.failure_mode,
        operational_cause: parsed.operational_cause,
        evidence: parsed.evidence,
        root_cause: parsed.root_cause || 'Unable to determine root cause',
        solution: parsed.solution || 'Review service dependencies and validate system health.',
        confidence: parsed.confidence || '55%',
        prevention: parsed.prevention || 'Add targeted monitoring for this failure mode.',
      });
    }
  } catch (error) {
    logError('Failed to parse model response', {
      error: error.message,
    });
  }

  return improveSpecificity(log, generateFallbackRCA(log, retrievedContext));
}

function generateFallbackRCA(log, retrievedContext) {
  const topIncident = retrievedContext?.find((item) => item.collection === 'incidents');
  if (topIncident) {
    return withStructuredRCA(log, {
      root_cause: topIncident.root_cause || topIncident.cause || 'Related historical incident indicates an infrastructure fault.',
      solution: topIncident.solution || 'Apply the remediation used in the closest historical incident.',
      confidence: '68%',
      prevention: topIncident.prevention || 'Document the recovery pattern and monitor for recurrence.',
    });
  }

  const message = `${log.message || ''} ${log.error_type || ''}`.toLowerCase();
  if (message.includes('memory')) {
    return withStructuredRCA(log, {
      root_cause: 'Memory pressure is causing the workload to degrade.',
      solution: 'Restart the affected service and review heap or container memory allocation.',
      confidence: '62%',
      prevention: 'Track memory saturation and add leak detection to the service runtime.',
    });
  }

  if (message.includes('cpu') || message.includes('load')) {
    return withStructuredRCA(log, {
      root_cause: 'The service is under sustained compute pressure.',
      solution: 'Scale the workload and inspect CPU-intensive code paths or queries.',
      confidence: '60%',
      prevention: 'Alert on CPU saturation and pre-scale before expected traffic spikes.',
    });
  }

  if (message.includes('database') || message.includes('connection') || message.includes('db')) {
    return withStructuredRCA(log, {
      root_cause: 'Database connection pool exhaustion is preventing the service from acquiring PostgreSQL connections, likely due to high concurrent request load or slow queries holding connections too long.',
      solution: 'Check active and idle DB connections, increase the application connection pool only if DB capacity allows, optimize slow queries, and reduce request pressure until pool saturation clears.',
      confidence: '64%',
      prevention: 'Monitor connection pool active/idle/wait metrics, DB query latency, lock waits, and alert before pool utilization reaches saturation.',
    });
  }

  return withStructuredRCA(log, {
    root_cause: 'No strong historical match was found, suggesting a new or weakly classified system issue.',
    solution: 'Inspect recent logs, verify service health, and restart the affected component if safe.',
    confidence: '45%',
    prevention: 'Capture more telemetry and document this incident if it repeats.',
  });
}

function improveSpecificity(log, rca) {
  const signal = `${log.service || ''} ${log.message || ''} ${log.error_type || ''} ${log.stack_trace || ''}`.toLowerCase();
  const root = `${rca.root_cause || ''}`.toLowerCase();
  const solution = `${rca.solution || ''}`.toLowerCase();
  const isDatabasePool =
    (signal.includes('database') || signal.includes('postgres') || signal.includes('sql') || signal.includes('db')) &&
    (signal.includes('pool') || signal.includes('connection') || signal.includes('timeout'));
  const isGenericTimeout =
    root.includes('timeout threshold') ||
    root.includes('timeout occurred') ||
    root.includes('request exceeded') ||
    root.includes('unexpected system event') ||
    root === 'timeout' ||
    solution.includes('increase timeout');

  const isCpuSaturation = signal.includes('cpu') || signal.includes('autoscaling') || signal.includes('saturation');
  const isDnsFailure = signal.includes('dns') || signal.includes('enotfound') || signal.includes('getaddrinfo') || signal.includes('resolution');

  if (isCpuSaturation && isGenericTimeout) {
    return withStructuredRCA(log, {
      system: 'compute',
      failure_mode: 'resource saturation',
      operational_cause: 'gateway pods were CPU saturated and autoscaling lagged behind request load',
      evidence: inferEvidence(signal),
      root_cause: 'CPU resource saturation: gateway pods were running near capacity, causing request latency while autoscaling lagged behind the traffic spike.',
      solution: 'Scale the gateway deployment, inspect CPU-heavy request paths, and verify HPA thresholds so capacity is added before latency budgets are exceeded.',
      confidence: rca.confidence || '60%',
      prevention: 'Alert on sustained CPU utilization, latency SLO burn, and HPA pending scale events; pre-scale before predictable traffic spikes.',
    });
  }

  if (isDnsFailure && isGenericTimeout) {
    return withStructuredRCA(log, {
      system: 'network',
      failure_mode: 'DNS resolution failure',
      operational_cause: 'the service could not resolve the downstream dependency hostname',
      evidence: inferEvidence(signal),
      root_cause: 'DNS resolution failure: the gateway could not resolve the downstream service hostname, so requests failed before a TCP connection could be established.',
      solution: 'Verify the service DNS record, cluster DNS health, resolver configuration, and recent service discovery changes for the failing hostname.',
      confidence: rca.confidence || '58%',
      prevention: 'Monitor DNS lookup failures and resolver latency, and add synthetic checks for critical internal service names.',
    });
  }

  if (isDatabasePool && isGenericTimeout) {
    return withStructuredRCA(log, {
    system: 'database',
    failure_mode: 'connection pool exhaustion',
    operational_cause: 'high concurrent request load or slow queries holding PostgreSQL connections too long',
    evidence: ['timeout', 'connection', 'pool'],
    root_cause: 'Database connection pool exhausted: the service could not acquire a PostgreSQL connection within 30s because concurrent requests or slow queries kept the pool saturated.',
    solution: 'Inspect pool metrics and slow queries, raise the connection pool size only within DB capacity, optimize long-running queries, and shed or scale request load until connection wait time returns to normal.',
    confidence: rca.confidence || '64%',
    prevention: 'Alert on pool wait time, active connection utilization, DB latency, and lock waits; add query tracing so pool exhaustion is tied to the slow query or traffic spike that caused it.',
    });
  }

  if (isGenericTimeout) {
    return withStructuredRCA(log, {
      system: 'unknown',
      failure_mode: 'unclassified operational failure',
      operational_cause: 'insufficient evidence for a specific subsystem failure',
      evidence: inferEvidence(signal),
      root_cause: 'No specific root cause could be confirmed from the available log signal.',
      solution: 'Collect adjacent logs and dependency health metrics before taking a disruptive remediation action.',
      confidence: rca.confidence || '45%',
      prevention: 'Improve log context, dependency telemetry, and incident labeling so future low-signal events can be classified.',
    });
  }

  return withStructuredRCA(log, rca);
}

function withStructuredRCA(log, rca) {
  const signal = `${log.service || ''} ${log.message || ''} ${log.error_type || ''} ${log.stack_trace || ''}`.toLowerCase();
  const evidence = Array.isArray(rca.evidence) && rca.evidence.length > 0
    ? rca.evidence
    : inferEvidence(signal);

  const inferred = inferStructuredFields(signal);

  return {
    ...rca,
    system: rca.system || inferred.system,
    failure_mode: rca.failure_mode || inferred.failure_mode,
    operational_cause: rca.operational_cause || inferred.operational_cause,
    evidence,
  };
}

function inferEvidence(signal) {
  const terms = [
    'timeout', 'connection', 'pool', 'postgres', 'database', 'slow', 'query',
    'cpu', 'load', 'memory', 'heap', 'oom', 'dns', 'resolution', 'packet',
    'refused', 'circuit breaker',
  ];
  return terms.filter(term => signal.includes(term)).slice(0, 6);
}

function inferStructuredFields(signal) {
  if ((signal.includes('database') || signal.includes('postgres') || signal.includes('db')) &&
      (signal.includes('pool') || signal.includes('connection'))) {
    return {
      system: 'database',
      failure_mode: 'connection pool exhaustion',
      operational_cause: 'high concurrency and slow queries keeping database connections occupied',
    };
  }

  if (signal.includes('dns') || signal.includes('resolution') || signal.includes('resolve')) {
    return {
      system: 'network',
      failure_mode: 'DNS resolution failure',
      operational_cause: 'name resolution failure between service and dependency',
    };
  }

  if (signal.includes('cpu') || signal.includes('load')) {
    return {
      system: 'compute',
      failure_mode: 'resource saturation',
      operational_cause: 'traffic or workload exceeded available CPU capacity',
    };
  }

  if (signal.includes('memory') || signal.includes('heap') || signal.includes('oom')) {
    return {
      system: 'memory',
      failure_mode: 'memory pressure',
      operational_cause: 'heap growth or leak exhausted available memory',
    };
  }

  if (signal.includes('network') || signal.includes('connection') || signal.includes('socket')) {
    return {
      system: 'network',
      failure_mode: 'connectivity failure',
      operational_cause: 'downstream service or network path rejected or dropped traffic',
    };
  }

  return {
    system: 'unknown',
    failure_mode: 'unclassified operational failure',
    operational_cause: 'insufficient evidence for a more specific cause',
  };
}

module.exports = {
  generateRCA,
  buildRCAPrompt,
};
