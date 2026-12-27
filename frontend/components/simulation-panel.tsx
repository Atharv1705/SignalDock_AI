'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Cpu, Database, MemoryStick, Play, RotateCcw, RadioTower, Zap } from 'lucide-react';
import { Card } from '@/ui/card';
import { Button } from '@/ui/button';
import { Badge } from '@/ui/badge';
import { formatRelativeTime } from '@/lib/utils';
import { useToast } from '@/components/ui/toast';
import api from '@/lib/api';

interface SimulationEvent {
  id: string;
  source?: string;
  service?: string;
  level?: string;
  message: string;
  timestamp: string;
}

const simulations = [
  {
    type: 'cpu',
    label: 'CPU Spike',
    service: 'api-gateway',
    alert: { type: 'CPU_HIGH', value: '95%', threshold: '85%' },
    logs: [
      { level: 'warning', message: 'CPU usage at 88% across gateway pods' },
      { level: 'error',   message: 'Request latency exceeded timeout budget during CPU saturation' },
      { level: 'critical',message: '5xx responses increased after autoscaling lagged behind traffic' },
    ],
  },
  {
    type: 'memory',
    label: 'Memory Leak',
    service: 'worker-service',
    alert: { type: 'MEMORY_HIGH', value: '93%', threshold: '80%' },
    logs: [
      { level: 'warning', message: 'Worker memory climbed above 75%' },
      { level: 'error',   message: 'GC pressure increased while replay backlog was draining' },
      { level: 'critical',message: 'OutOfMemoryError triggered in worker process' },
    ],
  },
  {
    type: 'database',
    label: 'DB Failure',
    service: 'database',
    alert: { type: 'DB_FAILURE', value: 'down', threshold: 'healthy' },
    logs: [
      { level: 'error',   message: 'Database connection pool exhausted' },
      { level: 'error',   message: 'PostgreSQL connection timeout after failover event' },
      { level: 'critical',message: 'Service unable to process requests because DB is unavailable' },
    ],
  },
  {
    type: 'network',
    label: 'Network Fault',
    service: 'api-gateway',
    alert: { type: 'NETWORK_ERROR', value: 'degraded', threshold: 'healthy' },
    logs: [
      { level: 'warning', message: 'Elevated packet loss detected on upstream link' },
      { level: 'error',   message: 'Connection refused to downstream auth-service' },
      { level: 'critical',message: 'Circuit breaker opened — all requests failing with 503' },
    ],
  },
] as const;

export function SimulationPanel() {
  const [events,    setEvents]    = useState<SimulationEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [busy,      setBusy]      = useState(false);
  const [lastResult, setLastResult] = useState<{ confidence: string; root_cause: string } | null>(null);
  const esRef = useRef<EventSource | null>(null);
  const { pushToast } = useToast();

  // ── SSE connection ──────────────────────────────────────────────────────
  useEffect(() => {
    function connect() {
      const es = new EventSource(api.getLogStreamUrl());
      esRef.current = es;

      es.addEventListener('connected', () => setConnected(true));

      // Raw log events
      const handleLog = (e: Event) => {
        try {
          const payload = JSON.parse((e as MessageEvent).data) as SimulationEvent;
          setEvents(prev => [payload, ...prev].slice(0, 30));
        } catch { /* ignore malformed */ }
      };
      es.addEventListener('log_ingested',    handleLog);
      es.addEventListener('cloudwatch_log',  handleLog);

      // Incident analysis completed — show the result inline
      es.addEventListener('incident_analyzed', (e: Event) => {
        try {
          const inc = JSON.parse((e as MessageEvent).data) as {
            confidence: string; root_cause: string; message: string;
            service: string; level: string; id: string; timestamp: string;
          };
          setLastResult({ confidence: inc.confidence, root_cause: inc.root_cause });
          // Also push it into the event feed
          setEvents(prev => [{
            id: inc.id,
            service: inc.service,
            level: inc.level,
            message: `✓ Analysis: ${inc.root_cause?.slice(0, 80) ?? 'complete'}`,
            timestamp: inc.timestamp ?? new Date().toISOString(),
            source: 'analysis',
          }, ...prev].slice(0, 30));
        } catch { /* ignore */ }
      });

      es.onerror = () => {
        setConnected(false);
        es.close();
        // Reconnect after 3 s
        setTimeout(connect, 3000);
      };
    }

    connect();
    return () => { esRef.current?.close(); };
  }, []);

  // ── Run simulation ──────────────────────────────────────────────────────
  const runSimulation = async (sim: typeof simulations[number]) => {
    setBusy(true);
    setLastResult(null);
    try {
      // 1. Store logs
      await api.storeLogBatch(
        sim.logs.map(log => ({
          ...log,
          service:   sim.service,
          source:    'simulation',
          timestamp: new Date().toISOString(),
        }))
      );
      // 2. Trigger analysis — result comes back via SSE incident_analyzed event
      await api.analyzeLog({
        logs: sim.logs.map(log => ({
          ...log,
          service:   sim.service,
          source:    'simulation',
          timestamp: new Date().toISOString(),
        })),
        alert: sim.alert,
      });
      pushToast({ title: `${sim.label} simulation complete`, variant: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Simulation failed';
      pushToast({ title: 'Simulation failed', description: msg, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const simulateCloudWatch = async () => {
    setBusy(true);
    try {
      await api.simulateCloudWatch({ logGroup: '/aws/devops/demo', service: 'api-gateway' });
      pushToast({ title: 'CloudWatch simulation sent', variant: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'CloudWatch simulation failed';
      pushToast({ title: 'CloudWatch failed', description: msg, variant: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const statusBadge = useMemo(
    () => (
      <Badge variant={connected ? 'success' : 'warning'}>
        {connected ? 'Live stream connected' : 'Reconnecting…'}
      </Badge>
    ),
    [connected]
  );

  return (
    <Card className="p-6">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Real-time Simulation</h2>
          <p className="text-sm text-muted-foreground">
            Stream logs over SSE and correlate them into grouped incident analysis.
          </p>
        </div>
        {statusBadge}
      </div>

      {/* Simulation buttons */}
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-2 md:grid-cols-5">
        {simulations.map((sim) => (
          <Button
            key={sim.type}
            variant="outline"
            className="flex flex-col items-center gap-2 py-4"
            onClick={() => runSimulation(sim)}
            disabled={busy}
          >
            {sim.type === 'cpu'      && <Cpu        className="h-6 w-6 text-orange-400" />}
            {sim.type === 'memory'   && <MemoryStick className="h-6 w-6 text-red-400"    />}
            {sim.type === 'database' && <Database   className="h-6 w-6 text-cyan-400"   />}
            {sim.type === 'network'  && <Zap        className="h-6 w-6 text-yellow-400" />}
            <span className="text-xs">{sim.label}</span>
          </Button>
        ))}
        <Button
          variant="secondary"
          className="flex flex-col items-center gap-2 py-4"
          onClick={simulateCloudWatch}
          disabled={busy}
        >
          <RadioTower className="h-6 w-6 text-primary" />
          <span className="text-xs">CloudWatch</span>
        </Button>
      </div>

      {/* Last analysis result */}
      {lastResult && (
        <div className="mb-4 rounded-xl border border-primary/20 bg-primary/5 p-4">
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-primary">Latest Analysis</span>
            <Badge variant="default">{lastResult.confidence}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{lastResult.root_cause}</p>
        </div>
      )}

      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-medium text-muted-foreground">
          Live Events {events.length > 0 && <span className="ml-1 text-primary">({events.length})</span>}
        </h3>
        <Button variant="ghost" size="sm" onClick={() => { setEvents([]); setLastResult(null); }}>
          <RotateCcw className="mr-1 h-4 w-4" /> Clear
        </Button>
      </div>

      <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
          {events.map((event) => (
            <div key={event.id} className="flex items-center gap-3 rounded-lg bg-background/50 p-3">
              <Play className="h-4 w-4 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{event.message}</p>
                <p className="text-xs text-muted-foreground">
                  {event.service || event.source || 'stream'} • {formatRelativeTime(event.timestamp)}
                </p>
              </div>
              <Badge variant={event.level === 'critical' ? 'destructive' : event.level === 'error' ? 'warning' : event.source === 'analysis' ? 'success' : 'default'}>
                {event.source === 'analysis' ? 'analyzed' : (event.level || 'info')}
              </Badge>
            </div>
          ))}

        {events.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No events yet. Trigger a simulation to see the live feed.
          </p>
        )}
      </div>
    </Card>
  );
}
