'use client';

import { cn, parseConfidence } from '@/lib/utils';

interface ConfidenceBarProps {
  confidence: string | number;
  showLabel?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function ConfidenceBar({ confidence, showLabel = true, size = 'md', className }: ConfidenceBarProps) {
  const value = parseConfidence(confidence);
  const trackH   = size === 'lg' ? 'h-4' : size === 'sm' ? 'h-2' : 'h-3';
  const barColor = value >= 80 ? 'bg-green-500' : value >= 60 ? 'bg-yellow-500' : 'bg-red-500';
  const lblColor = value >= 80 ? 'text-green-400' : value >= 60 ? 'text-yellow-400' : 'text-red-400';

  return (
    <div className={cn('space-y-2', className)}>
      {showLabel && (
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Confidence</span>
          <span className={cn('font-semibold', lblColor)}>{value}%</span>
        </div>
      )}
      <div className={cn('w-full overflow-hidden rounded-full bg-secondary', trackH)}>
        <div className={cn('h-full rounded-full transition-all duration-700', barColor)} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}
