'use client';

import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  description?: string;
  trend?: { value: number; isPositive: boolean };
  color?: 'primary' | 'success' | 'warning' | 'danger';
  delay?: number;
}

const styles = {
  primary: { icon: 'bg-primary/15 text-primary border-primary/20',   glow: 'hover:shadow-[0_0_24px_rgba(251,146,60,0.15)]',  val: 'text-foreground' },
  success: { icon: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20', glow: 'hover:shadow-[0_0_24px_rgba(16,185,129,0.15)]', val: 'text-foreground' },
  warning: { icon: 'bg-amber-500/15 text-amber-400 border-amber-500/20',       glow: 'hover:shadow-[0_0_24px_rgba(245,158,11,0.15)]', val: 'text-foreground' },
  danger:  { icon: 'bg-red-500/15 text-red-400 border-red-500/20',             glow: 'hover:shadow-[0_0_24px_rgba(239,68,68,0.15)]',  val: 'text-foreground' },
};

export function StatCard({ title, value, icon: Icon, description, trend, color = 'primary' }: StatCardProps) {
  const s = styles[color];
  return (
    <div className={cn('dashboard-shell group relative overflow-hidden p-4 sm:p-5 transition-all duration-300 hover:-translate-y-0.5', s.glow)}>
      {/* Subtle gradient overlay on hover */}
      <div className="absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: 'linear-gradient(135deg, rgba(255,255,255,0.02), transparent)' }} />

      <div className="relative flex items-start justify-between">
        <div className={cn('flex h-9 sm:h-10 w-9 sm:w-10 items-center justify-center rounded-xl border', s.icon)}>
          <Icon className="h-4 sm:h-5 w-4 sm:w-5" />
        </div>
        {trend && (
          <span className={cn('flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium',
            trend.isPositive ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400')}>
            {trend.isPositive ? '↑' : '↓'} {Math.abs(trend.value)}%
          </span>
        )}
      </div>

      <div className="relative mt-3 sm:mt-4">
        <p className="text-xs sm:text-sm text-muted-foreground">{title}</p>
        <p className={cn('mt-1 text-2xl sm:text-3xl font-bold tracking-tight tabular-nums', s.val)}>{value}</p>
        {description && <p className="mt-1 text-[10px] sm:text-xs text-muted-foreground">{description}</p>}
      </div>
    </div>
  );
}
