/**
 * Auto-Remediation Actions Service
 * Generates structured remediation actions with risk assessment
 */

function generateRemediationActions(analysis, log, alert) {
  const source = `${analysis.root_cause || ''} ${analysis.solution || ''} ${log.message || ''}`.toLowerCase();
  const isDatabasePool = source.includes('database') || source.includes('pool') || source.includes('postgres');
  const isDnsFailure = source.includes('dns') || source.includes('resolution') || source.includes('enotfound') || source.includes('getaddrinfo');
  const actions = [];

  if (!isDatabasePool && !isDnsFailure && (source.includes('timeout') || source.includes('connection') || source.includes('network'))) {
    actions.push({
      action: 'restart_service',
      command: `systemctl restart ${sanitizeServiceName(log.service)}`,
      risk: 'low',
      impact: 'Brief service interruption (< 30s)',
      rationale: 'Safe first-line action to recover from transient connectivity issues.',
      when_to_use: 'Use when the service is stateless, behind a load balancer, and health checks show failed downstream connections.',
      automated: true,
    });
  }

  if (isDnsFailure) {
    const dnsTarget = extractDnsTarget(log.message) || sanitizeServiceName(log.service);
    actions.push({
      action: 'verify_dns_resolution',
      command: `dig ${dnsTarget} +short || nslookup ${dnsTarget}`,
      risk: 'low',
      impact: 'Read-only DNS diagnostic',
      rationale: 'Confirm whether service discovery or resolver health is causing request failures.',
      when_to_use: 'Use when logs contain DNS resolution errors such as ENOTFOUND, getaddrinfo, or resolver timeouts.',
      automated: true,
    });
  }

  if (!isDatabasePool && (source.includes('cpu') || source.includes('load') || alert?.type === 'CPU_HIGH')) {
    actions.push({
      action: 'scale_service',
      command: `kubectl scale deployment/${sanitizeServiceName(log.service)} --replicas=3`,
      risk: 'low',
      impact: 'Increased resource usage',
      rationale: 'Horizontal scaling to handle increased CPU load.',
      when_to_use: 'Use when CPU saturation is load-driven and the service can scale horizontally.',
      automated: true,
    });
  }

  if (source.includes('memory') || source.includes('heap') || source.includes('oom') || alert?.type === 'MEMORY_HIGH') {
    actions.push({
      action: 'restart_pod',
      command: `kubectl rollout restart deployment/${sanitizeServiceName(log.service)}`,
      risk: 'medium',
      impact: 'Pod restart with brief unavailability',
      rationale: 'Restart pods to recover from memory pressure and clear heap.',
      when_to_use: 'Use when pods are unhealthy or memory pressure is causing request failures.',
      automated: true,
    });
    
    actions.push({
      action: 'increase_memory_limit',
      command: `kubectl patch deployment ${sanitizeServiceName(log.service)} -p '{"spec":{"template":{"spec":{"containers":[{"name":"app","resources":{"limits":{"memory":"2Gi"}}}]}}}}'`,
      risk: 'low',
      impact: 'Higher memory allocation',
      rationale: 'Permanently increase memory limit to prevent future OOM.',
      when_to_use: 'Use after confirming the workload legitimately needs more memory and node capacity is available.',
      automated: false,
    });
  }

  if (source.includes('disk') || source.includes('storage') || source.includes('space')) {
    actions.push({
      action: 'check_disk_health',
      command: 'sudo smartctl -H /dev/sda',
      risk: 'low',
      impact: 'Read-only disk check',
      rationale: 'Validate disk health before considering replacement.',
      when_to_use: 'Use when disk or storage errors appear in logs and read-only diagnostics are safe.',
      automated: true,
    });
    
    actions.push({
      action: 'cleanup_logs',
      command: `sudo journalctl --vacuum-size=500M`,
      risk: 'low',
      impact: 'Removes old log files',
      rationale: 'Free up disk space by purging old logs.',
      when_to_use: 'Use when disk pressure is caused by retained journal logs and retention policy allows cleanup.',
      automated: true,
    });
  }

  if (isDatabasePool || source.includes('connection')) {
    actions.push({
      action: 'restart_db_service',
      command: 'systemctl restart db-service',
      risk: 'medium',
      impact: 'Temporary connection drops (<30s)',
      rationale: 'Recover the database-facing service after validating that pool exhaustion is blocking new connections.',
      when_to_use: 'Safe if the service is stateless or behind a load balancer and pool saturation is blocking all new requests.',
      automated: false,
    });

    actions.push({
      action: 'check_connection_pool',
      command: `curl -s localhost:8080/actuator/metrics/hikaricp.connections.active`,
      risk: 'low',
      impact: 'Read-only metrics check',
      rationale: 'Check active database connections.',
      when_to_use: 'Use before disruptive remediation to confirm active, idle, and pending pool pressure.',
      automated: true,
    });
    
    actions.push({
      action: 'flush_connection_pool',
      command: `systemctl restart ${sanitizeServiceName(log.service)}`,
      risk: 'medium',
      impact: 'Brief service interruption',
      rationale: 'Reset connection pool by restarting service.',
      when_to_use: 'Use when pool metrics confirm stuck or saturated connections and graceful recycle is acceptable.',
      automated: true,
    });
  }

  if (source.includes('deadlock') || source.includes('stuck')) {
    actions.push({
      action: 'force_thread_dump',
      command: `kill -3 $(pgrep -f ${sanitizeServiceName(log.service)})`,
      risk: 'low',
      impact: 'Generates thread dump file',
      rationale: 'Capture thread dump to analyze deadlock.',
      when_to_use: 'Use when deadlock or stuck thread symptoms are present and diagnostic capture is needed.',
      automated: true,
    });
  }

  if (source.includes('ssl') || source.includes('certificate') || source.includes('tls')) {
    actions.push({
      action: 'check_certificate',
      command: `openssl s_client -connect ${sanitizeServiceName(log.service)}:443 -showcerts`,
      risk: 'low',
      impact: 'Read-only certificate check',
      rationale: 'Verify SSL certificate validity.',
      when_to_use: 'Use when TLS, SSL, or certificate errors appear in service logs.',
      automated: true,
    });
  }

  if (source.includes('rate limit') || source.includes('429')) {
    actions.push({
      action: 'adjust_rate_limit',
      command: `kubectl patch horizontalpodautoscaler ${sanitizeServiceName(log.service)} --patch '{"spec":{"maxReplicas":10}}'`,
      risk: 'medium',
      impact: 'Higher max replicas',
      rationale: 'Allow more pods to handle rate limiting.',
      when_to_use: 'Use when throttling is caused by insufficient serving capacity rather than an upstream quota.',
      automated: false,
    });
  }

  if (actions.length === 0) {
    actions.push({
      action: 'inspect_logs',
      command: `journalctl -u ${sanitizeServiceName(log.service)} -n 200 --no-pager`,
      risk: 'low',
      impact: 'Read-only log inspection',
      rationale: 'Collect recent logs before taking a disruptive action.',
      when_to_use: 'Use when no automated remediation has enough evidence to run safely.',
      automated: true,
    });
    
    actions.push({
      action: 'check_service_health',
      command: `curl -s http://localhost:8080/actuator/health || systemctl status ${sanitizeServiceName(log.service)}`,
      risk: 'low',
      impact: 'Read-only health check',
      rationale: 'Verify current service health status.',
      when_to_use: 'Use as a safe first diagnostic for unclear or low-confidence incidents.',
      automated: true,
    });
  }

  return actions.slice(0, 4);
}

function sanitizeServiceName(service) {
  const name = (service || 'application').replace(/[^a-zA-Z0-9-_]/g, '-');
  // Limit length to prevent command injection via extremely long names
  return name.slice(0, 64);
}

function extractDnsTarget(message) {
  const text = `${message || ''}`;
  const match = text.match(/\b([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+)\b/);
  return match ? match[1].slice(0, 128) : null;
}

function getActionRiskLevel(action) {
  const riskLevels = {
    restart_service: 'low',
    scale_service: 'low',
    restart_pod: 'medium',
    increase_memory_limit: 'low',
    check_disk_health: 'low',
    cleanup_logs: 'low',
    flush_connection_pool: 'medium',
    restart_db_service: 'medium',
    force_thread_dump: 'low',
    check_certificate: 'low',
    adjust_rate_limit: 'medium',
    inspect_logs: 'low',
    check_service_health: 'low',
  };
  return riskLevels[action] || 'medium';
}

module.exports = {
  generateRemediationActions,
  sanitizeServiceName,
  extractDnsTarget,
  getActionRiskLevel,
};
