'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertTriangle, CheckCircle, Shield, AlertCircle, BookOpen, TerminalSquare, ChevronDown, Layers3 } from 'lucide-react';
import { Incident } from '@/lib/api';
import { Card } from '@/ui/card';
import { ConfidenceBar } from './confidence-bar';
import { Badge } from '@/ui/badge';
import { formatDate, getServiceIcon, cn } from '@/lib/utils';
import { LogHighlight } from './log-highlight';

interface Props {
  incident: Incident | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function IncidentDetailModal({ incident, open, onOpenChange }: Props) {
  const [expandedSimilar, setExpandedSimilar] = useState<Set<string>>(new Set());
  const [mounted, setMounted] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onOpenChange(false); };
    document.addEventListener('keydown', h);
    return () => document.removeEventListener('keydown', h);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) setTimeout(() => closeRef.current?.focus(), 50);
  }, [open]);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [open]);

  const toggle = (id: string) => setExpandedSimilar(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  if (!mounted || !incident || !open) return null;

  return createPortal(
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" onClick={() => onOpenChange(false)} />

      {/* Panel */}
      <div
        role="dialog" aria-modal="true" aria-label={`Incident: ${incident.service}`}
        className="fixed inset-x-0 bottom-0 z-50 max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-card p-4 shadow-2xl md:inset-auto md:left-1/2 md:top-1/2 md:max-h-[88vh] md:w-full md:max-w-2xl md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:p-6"
      >
        {/* Header */}
        <div className="mb-6 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-background/60 text-sm font-bold text-primary pill-glow">
              {getServiceIcon(incident.service)}
            </span>
            <div>
              <h2 className="text-xl font-semibold">{incident.service}</h2>
              <p className="text-sm text-muted-foreground">{formatDate(incident.timestamp)}</p>
            </div>
          </div>
          <button ref={closeRef} onClick={() => onOpenChange(false)} aria-label="Close"
            className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Badges */}
        <div className="mb-6 flex flex-wrap gap-2">
          <Badge variant={incident.level === 'critical' ? 'destructive' : 'warning'}>{incident.level}</Badge>
          {incident.error_type && <Badge variant="outline">{incident.error_type}</Badge>}
          {incident.source && <Badge variant="secondary">{incident.source}</Badge>}
          {(incident.correlated_logs_count ?? 0) > 1 && (
            <Badge variant="default"><Layers3 className="mr-1 h-3 w-3" />{incident.correlated_logs_count} correlated logs</Badge>
          )}
        </div>

        {/* Message */}
        <Card className="mb-4 bg-background/50 p-4">
          <p className="mb-2 text-sm text-muted-foreground">Log Message</p>
          <LogHighlight text={incident.message ?? ''} className="text-sm font-mono" />
        </Card>

        {/* Stack trace */}
        {incident.stack_trace && (
          <Card className="mb-4 bg-background/50 p-4">
            <p className="mb-2 text-sm text-muted-foreground">Stack Trace</p>
            <LogHighlight text={incident.stack_trace} className="text-xs font-mono text-red-400" />
          </Card>
        )}

        {/* RCA */}
        <div className="space-y-4">
          <div>
            <div className="mb-2 flex items-center gap-2"><AlertCircle className="h-4 w-4 text-red-400" /><span className="font-medium text-red-400">Root Cause</span></div>
            <LogHighlight text={incident.root_cause ?? ''} className="text-sm" />
          </div>
          <div>
            <div className="mb-2 flex items-center gap-2"><CheckCircle className="h-4 w-4 text-green-400" /><span className="font-medium text-green-400">Solution</span></div>
            <LogHighlight text={incident.solution ?? ''} className="text-sm" />
          </div>
          <ConfidenceBar confidence={incident.confidence ?? '0%'} showLabel />
          <div>
            <div className="mb-2 flex items-center gap-2"><Shield className="h-4 w-4 text-cyan-400" /><span className="font-medium text-cyan-400">Prevention</span></div>
            <LogHighlight text={incident.prevention ?? ''} className="text-sm" />
          </div>
        </div>

        {/* Remediation */}
        {(incident.remediation_actions ?? []).length > 0 && (
          <div className="mt-6">
            <div className="mb-3 flex items-center gap-2"><TerminalSquare className="h-4 w-4 text-primary" /><span className="font-medium">Remediation Actions</span></div>
            <div className="space-y-2">
              {incident.remediation_actions!.map((a, i) => (
                <div key={`${a.action}-${i}`} className="rounded-xl border border-white/10 bg-background/50 p-3">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge>{a.action}</Badge>
                    {a.risk && <Badge variant={a.risk === 'low' ? 'success' : 'warning'}>{a.risk} risk</Badge>}
                  </div>
                  <p className="mb-2 text-xs text-muted-foreground">{a.rationale}</p>
                  <code className="block rounded-lg bg-black/30 px-3 py-2 text-xs text-cyan-300">{a.command}</code>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Knowledge sources */}
        {(incident.knowledge_sources ?? []).length > 0 && (
          <div className="mt-6">
            <div className="mb-3 flex items-center gap-2"><BookOpen className="h-4 w-4 text-primary" /><span className="font-medium">Knowledge Sources</span></div>
            <div className="space-y-2">
              {incident.knowledge_sources!.map(src => (
                <div key={src.id} className="rounded-xl border border-white/10 bg-background/50 p-3">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{src.collection}</Badge>
                    <span className="text-sm font-medium">{src.title}</span>
                    <span className="text-xs text-cyan-400">{Math.round(src.similarity * 100)}% match</span>
                  </div>
                  <p className="text-xs text-muted-foreground">{src.content}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Similar incidents */}
        {(incident.similar_incidents ?? []).length > 0 && (
          <div className="mt-6">
            <div className="mb-3 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-yellow-400" />
              <span className="font-medium">Similar Past Incidents ({incident.similar_incidents!.length})</span>
            </div>
            <div className="space-y-2">
              {incident.similar_incidents!.map(sim => (
                <div key={sim.id} className="cursor-pointer overflow-hidden rounded-xl border border-white/5 bg-background/50 transition-colors hover:bg-background/70" onClick={() => toggle(sim.id)}>
                  <div className="flex items-center justify-between p-3">
                    <div className="flex items-center gap-2">
                      <Badge variant={sim.level === 'critical' ? 'destructive' : 'warning'}>{sim.level}</Badge>
                      <span className="text-sm text-muted-foreground">{sim.service}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-medium text-cyan-400">{Math.round(sim.similarity * 100)}% match</span>
                      <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', expandedSimilar.has(sim.id) && 'rotate-180')} />
                    </div>
                  </div>
                  {expandedSimilar.has(sim.id) && (
                    <div className="px-3 pb-3">
                      <div className="space-y-2 border-t border-white/5 pt-2">
                        <div><p className="mb-1 text-xs text-muted-foreground">Root Cause</p><LogHighlight text={sim.root_cause ?? ''} className="text-xs" /></div>
                        <div><p className="mb-1 text-xs text-muted-foreground">Solution</p><LogHighlight text={sim.solution ?? ''} className="text-xs" /></div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Retrieval metadata */}
        {incident.retrieval_metadata && (
          <div className="mt-6 rounded-xl border border-white/5 bg-background/30 p-4">
            <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Retrieval Metadata</p>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><span className="text-muted-foreground">Top Score: </span><span>{Math.round((incident.retrieval_metadata.topScore || 0) * 100)}%</span></div>
              <div><span className="text-muted-foreground">Matches: </span><span>{incident.retrieval_metadata.qualityMatchCount}</span></div>
              <div><span className="text-muted-foreground">Threshold: </span><span>{incident.retrieval_metadata.thresholdUsed?.toFixed(2)}</span></div>
              <div><span className="text-muted-foreground">Domains: </span><span>{(incident.retrieval_metadata.detectedDomains ?? []).join(', ') || 'none'}</span></div>
            </div>
          </div>
        )}
      </div>
    </>,
    document.body
  );
}
