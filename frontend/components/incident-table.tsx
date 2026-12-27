'use client';

import { AlertCircle, ChevronRight } from 'lucide-react';
import { Incident } from '@/lib/api';
import { Card } from '@/ui/card';
import { Badge } from '@/ui/badge';
import { formatRelativeTime, getServiceIcon, cn, parseConfidence } from '@/lib/utils';

interface IncidentTableProps {
  incidents: Incident[];
  onIncidentClick?: (incident: Incident) => void;
  limit?: number;
}

const levelVariants: Record<string, 'destructive' | 'warning' | 'default'> = {
  critical: 'destructive',
  error:    'warning',
  warning:  'default',
};

export function IncidentTable({ incidents, onIncidentClick, limit }: IncidentTableProps) {
  const rows = limit ? incidents.slice(0, limit) : incidents;

  if (incidents.length === 0) {
    return (
      <Card className="p-8 text-center">
        <AlertCircle className="mx-auto mb-4 h-12 w-12 text-muted-foreground" />
        <p className="text-muted-foreground">No incidents found</p>
      </Card>
    );
  }

  return (
    <Card className="dashboard-shell overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-white/5">
              {['Service', 'Level', 'Message', 'Time', 'Confidence', ''].map((h, i) => (
                <th key={h} className={cn('p-4 text-left text-sm font-medium text-muted-foreground', i === 4 && 'hidden sm:table-cell')}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((incident) => {
              const conf = parseConfidence(incident.confidence);
              return (
                <tr
                  key={incident.id}
                  className={cn('border-b border-white/5 transition-colors hover:bg-white/5', onIncidentClick && 'cursor-pointer')}
                  onClick={() => onIncidentClick?.(incident)}
                >
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-background/60 text-xs font-semibold text-primary pill-glow">
                        {getServiceIcon(incident.service)}
                      </span>
                      <span className="font-medium">{incident.service}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <Badge variant={levelVariants[incident.level] || 'default'}>{incident.level}</Badge>
                  </td>
                  <td className="p-4">
                    <p className="max-w-xs truncate text-sm text-muted-foreground">{incident.message}</p>
                  </td>
                  <td className="p-4">
                    <span className="text-sm text-muted-foreground">{formatRelativeTime(incident.timestamp)}</span>
                  </td>
                  <td className="p-4 hidden sm:table-cell">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-16 overflow-hidden rounded-full bg-secondary">
                        {conf > 0 && (
                          <div className="h-full rounded-full"
                            style={{ width: `${conf}%`, backgroundColor: conf >= 80 ? '#10b981' : conf >= 60 ? '#f59e0b' : '#ef4444' }} />
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground">{incident.confidence || 'N/A'}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
