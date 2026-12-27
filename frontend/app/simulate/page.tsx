'use client';

import { useEffect, useState } from 'react';
import { Zap, Activity, AlertTriangle, Radio } from 'lucide-react';
import dynamic from 'next/dynamic';
import { api } from '@/lib/api';

const SimulationPanel = dynamic(
  () => import('@/components/simulation-panel').then(m => ({ default: m.SimulationPanel })),
  { ssr: false, loading: () => (
    <div className="dashboard-shell flex items-center justify-center p-12 text-sm text-muted-foreground gap-3">
      <div className="h-4 w-4 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
      Loading simulation panelâ€¦
    </div>
  )}
);

export default function SimulatePage() {
  const [stats, setStats] = useState<{ total: number; critical: number } | null>(null);

  useEffect(() => {
    api.getStats()
      .then(res => setStats({ total: res.stats.total, critical: res.stats.critical }))
      .catch(console.error);
  }, []);

  const cards = [
    {
      label: 'Total Incidents', value: stats?.total,
      icon: <Activity className="h-5 w-5" />,
      color: 'text-primary', bg: 'bg-primary/10 border-primary/20',
      desc: 'All indexed incidents',
    },
    {
      label: 'Critical', value: stats?.critical,
      icon: <AlertTriangle className="h-5 w-5" />,
      color: 'text-red-400', bg: 'bg-red-500/10 border-red-500/20',
      desc: 'High severity alerts',
    },
    {
      label: 'Non-critical', value: stats ? stats.total - stats.critical : undefined,
      icon: <Zap className="h-5 w-5" />,
      color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/20',
      desc: 'Medium & low severity',
    },
  ];

  return (
    <div className="animate-fade-up space-y-8">
      {/* Header */}
      <div>
        <div className="mb-2 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-medium text-primary">
            <Radio className="h-3 w-3" /> Live Simulation
          </span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">Simulation Panel</h1>
        <p className="mt-1 text-muted-foreground">
          Trigger realistic incident scenarios and watch the RAG pipeline analyze them in real-time
        </p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {cards.map(({ label, value, icon, color, bg, desc }, i) => (
          <div key={label} className={`animate-fade-up delay-${(i + 1) * 100}`}>
            <div className={`dashboard-shell p-4 sm:p-5 border ${bg}`}>
              <div className="mb-3 flex items-center gap-3">
                <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${bg} ${color}`}>{icon}</div>
                <div>
                  <p className="text-sm font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">{desc}</p>
                </div>
              </div>
              <p className={`text-2xl sm:text-3xl font-bold tabular-nums ${color}`}>{value ?? 'â€”'}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Panel */}
      <div className="animate-fade-up delay-300">
        <SimulationPanel />
      </div>
    </div>
  );
}

