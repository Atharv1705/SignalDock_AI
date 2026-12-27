'use client';

import { useEffect, useState } from 'react';
import {
  Activity, AlertTriangle, CheckCircle, Radar, TrendingUp,
  BarChart2, Target, Clock, ThumbsUp, RefreshCcw, Zap,
} from 'lucide-react';
import {
  LineChart, Line, BarChart, Bar,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Area, AreaChart,
} from 'recharts';
import { StatCard }            from '@/components/stat-card';
import { IncidentTable }       from '@/components/incident-table';
import { SkeletonCard, SkeletonTable } from '@/ui/skeleton';
import { api, Stats, Incident, SystemMetrics } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const tooltipStyle = {
  backgroundColor: 'hsl(222 47% 11%)',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: '12px',
  boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
  fontSize: '12px',
};

export default function DashboardPage() {
  const { user } = useAuth();
  const [stats,           setStats]           = useState<Stats | null>(null);
  const [recentIncidents, setRecentIncidents] = useState<Incident[]>([]);
  const [metrics,         setMetrics]         = useState<SystemMetrics | null>(null);
  const [loading,         setLoading]         = useState(true);
  const [error,           setError]           = useState<string | null>(null);

  function load() {
    setLoading(true); setError(null);
    Promise.all([
      api.getStats(),
      api.getIncidents({ limit: 5, page: 1 }),
      api.getAnalyzeMetrics().catch(() => null),
    ])
      .then(([s, i, m]) => {
        setStats(s.stats);
        setRecentIncidents(i.incidents ?? []);
        if (m) setMetrics(m.metrics);
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Failed to load'))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []); // eslint-disable-line

  const trendData = stats?.last7Days
    ? Object.entries(stats.last7Days).map(([date, count]) => ({
        date: new Date(date).toLocaleDateString('en-US', { weekday: 'short' }),
        incidents: count as number,
      }))
    : [];

  const serviceData = stats?.byService
    ? Object.entries(stats.byService).sort((a, b) => (b[1] as number) - (a[1] as number)).slice(0, 8)
        .map(([service, count]) => ({ service, count: count as number }))
    : [];

  const sourceData = stats?.bySource
    ? Object.entries(stats.bySource).map(([source, count]) => ({ source, count: count as number }))
    : [];

  if (loading) return (
    <div className="space-y-8">
      <SkeletonCard />
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3"><SkeletonCard /><SkeletonCard /><SkeletonCard /></div>
      <SkeletonTable rows={5} />
    </div>
  );

  if (error) return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 text-center">
      <div className="card-glass p-8 max-w-sm w-full">
        <AlertTriangle className="mx-auto mb-4 h-10 w-10 text-red-400" />
        <h2 className="mb-2 text-lg font-semibold">Could not load dashboard</h2>
        <p className="mb-6 text-sm text-muted-foreground">{error}</p>
        <button onClick={load} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors">
          <RefreshCcw className="h-4 w-4" /> Retry
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-8">

      {/* â”€â”€ Hero â”€â”€ */}
      <div className="animate-fade-up dashboard-shell mesh-panel overflow-hidden p-4 sm:p-6 md:p-7">
        <div className="flex flex-col gap-4 sm:gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[10px] sm:text-xs font-medium text-primary">
                <Zap className="h-3 w-3" /> Live RAG Pipeline
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight lg:text-4xl">
              Good {new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 18 ? 'afternoon' : 'evening'},{' '}
              <span className="text-gradient">{user?.name.split(' ')[0]}</span>
            </h1>
            <p className="mt-2 text-sm max-w-xl text-muted-foreground">
              Your incident intelligence platform is running. {stats?.total ?? 0} incidents indexed across {serviceData.length} services.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              { label: 'Vectors',  value: (stats?.collections?.vectorStore ?? 0).toLocaleString(), color: 'text-primary' },
              { label: 'Sources',  value: sourceData.length,                                        color: 'text-accent' },
              { label: 'Services', value: serviceData.length,                                       color: 'text-emerald-400' },
            ].map(({ label, value, color }) => (
              <div key={label} className="rounded-xl border border-white/10 bg-white/5 px-2 py-3 sm:px-4">
                <p className={`text-lg sm:text-xl font-bold ${color}`}>{value}</p>
                <p className="text-[10px] sm:text-xs text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* â”€â”€ KPI cards â”€â”€ */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <div className="animate-fade-up delay-100"><StatCard title="Total Incidents" value={stats?.total ?? 0}               icon={Activity}      description="All time"                  color="primary" /></div>
        <div className="animate-fade-up delay-200"><StatCard title="Critical Alerts"  value={stats?.critical ?? 0}            icon={AlertTriangle} description="High severity"             color="danger"  /></div>
        <div className="animate-fade-up delay-300"><StatCard title="Avg Confidence"   value={`${stats?.avgConfidence ?? 0}%`} icon={CheckCircle}   description="RAG analysis accuracy"    color="success" /></div>
      </div>

      {/* â”€â”€ Charts â”€â”€ */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="animate-fade-up delay-200 dashboard-shell p-4 sm:p-6">
          <h2 className="mb-3 sm:mb-5 flex items-center gap-2 text-sm sm:text-base font-semibold">
            <TrendingUp className="h-4 w-4 text-primary" /> Incident Trends â€” 7 Days
          </h2>
          <div className="h-[160px] sm:h-[180px] md:h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData}>
                <defs>
                  <linearGradient id="incidentGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="hsl(24 100% 58%)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="hsl(24 100% 58%)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
                <XAxis dataKey="date" stroke="#6b7280" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#6b7280" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Area type="monotone" dataKey="incidents" stroke="hsl(24 100% 58%)" strokeWidth={2} fill="url(#incidentGrad)" dot={{ fill: 'hsl(24 100% 58%)', strokeWidth: 0, r: 3 }} activeDot={{ r: 5, strokeWidth: 0 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="animate-fade-up delay-300 dashboard-shell p-4 sm:p-6">
          <h2 className="mb-3 sm:mb-5 flex items-center gap-2 text-sm sm:text-base font-semibold">
            <Activity className="h-4 w-4 text-accent" /> Top Services by Incidents
          </h2>
          <div className="h-[160px] sm:h-[180px] md:h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={serviceData} layout="vertical" margin={{ left: 0, right: 8 }}>
                <defs>
                  <linearGradient id="barGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%"   stopColor="hsl(192 91% 46%)" />
                    <stop offset="100%" stopColor="hsl(24 100% 58%)" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" horizontal={false} />
                <XAxis type="number" stroke="#6b7280" fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <YAxis type="category" dataKey="service" stroke="#6b7280" fontSize={9} tickLine={false} axisLine={false} width={90} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar dataKey="count" fill="url(#barGrad)" radius={[0, 4, 4, 0]} maxBarSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* â”€â”€ Recent incidents + source mix â”€â”€ */}
      <div className="animate-fade-up delay-300 grid gap-5 lg:grid-cols-[1.6fr,1fr]">
        <div>
          <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-400" /> Recent Incidents
          </h2>
          <IncidentTable incidents={recentIncidents} limit={5} />
        </div>

        <div className="dashboard-shell p-6">
          <h2 className="mb-5 flex items-center gap-2 text-base font-semibold">
            <Radar className="h-4 w-4 text-violet-400" /> Source Distribution
          </h2>
          {sourceData.length > 0 ? (
            <div className="space-y-3">
              {[...sourceData].sort((a, b) => b.count - a.count).slice(0, 8).map((item, i) => {
                const max = Math.max(...sourceData.map(e => e.count), 1);
                const pct = Math.round((item.count / max) * 100);
                const colors = ['from-primary to-orange-400', 'from-accent to-cyan-400', 'from-violet-500 to-purple-400', 'from-emerald-500 to-teal-400'];
                return (
                  <div key={item.source}>
                    <div className="mb-1 flex items-center justify-between text-xs">
                      <span className="capitalize text-muted-foreground font-medium">{item.source}</span>
                      <span className="font-semibold tabular-nums">{item.count}</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                      <div className={`h-full rounded-full bg-gradient-to-r ${colors[i % colors.length]} transition-all duration-700`}
                        style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Source distribution appears after analyses are stored.</p>
          )}
        </div>
      </div>

      {/* â”€â”€ RAG Metrics â”€â”€ */}
      {metrics && (
        <div className="animate-fade-up delay-400 dashboard-shell p-6">
          <h2 className="mb-6 flex items-center gap-2 text-base font-semibold">
            <BarChart2 className="h-4 w-4 text-primary" /> RAG Evaluation Metrics
          </h2>
          <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {([
              { label: 'Retrieval Accuracy', value: metrics.retrieval_accuracy, icon: Target,      color: 'text-cyan-400',   bg: 'bg-cyan-500/10 border-cyan-500/20'   },
              { label: 'Avg Confidence',     value: metrics.avg_confidence,     icon: CheckCircle, color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20' },
              { label: 'Feedback Rate',      value: metrics.feedback_rate,      icon: ThumbsUp,    color: 'text-amber-400',   bg: 'bg-amber-500/10 border-amber-500/20'   },
              { label: 'Avg Latency', value: metrics.performance.avg_response_ms != null ? `${metrics.performance.avg_response_ms}ms` : 'N/A', icon: Clock, color: 'text-orange-400', bg: 'bg-orange-500/10 border-orange-500/20' },
            ] as const).map(({ label, value, icon: Icon, color, bg }) => (
              <div key={label} className={`rounded-xl border p-4 ${bg}`}>
                <div className="mb-2 flex items-center gap-2">
                  <Icon className={`h-4 w-4 ${color}`} />
                  <span className="text-xs text-muted-foreground">{label}</span>
                </div>
                <p className={`text-2xl font-bold ${color}`}>{value}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-6 md:grid-cols-3">
            {[
              { title: 'Retrieval', rows: [['Hits', metrics.retrieval.hits], ['Misses', metrics.retrieval.misses], ['Avg top score', metrics.retrieval.avg_top_score ?? 'N/A'], ['Avg ctx matches', metrics.retrieval.avg_context_matches ?? 'N/A']] },
              { title: 'Latency',   rows: [['p50', `${metrics.performance.p50_ms}ms`], ['p95', `${metrics.performance.p95_ms}ms`], ['p99', `${metrics.performance.p99_ms}ms`], ['Samples', metrics.performance.samples]] },
              { title: 'Feedback',  rows: [['Total', metrics.feedback.total], ['Positive', metrics.feedback.positive], ['Negative', metrics.feedback.negative], ['Positive rate', metrics.feedback.positive_rate]] },
            ].map(({ title, rows }) => (
              <div key={title}>
                <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-muted-foreground">{title}</p>
                <div className="space-y-2">
                  {(rows as [string, string | number][]).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-sm">
                      <span className="text-muted-foreground">{k}</span>
                      <span className="font-medium tabular-nums">{String(v)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

