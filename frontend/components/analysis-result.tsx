'use client';

import { type ReactNode, useState } from 'react';
import {
  AlertCircle, AlertTriangle, CheckCircle, ChevronDown,
  Shield, TerminalSquare, BookOpen, BellRing, Layers3, Info,
} from 'lucide-react';
import { AnalysisResult } from '@/lib/api';
import { Card } from '@/ui/card';
import { Badge } from '@/ui/badge';
import { ConfidenceBar } from './confidence-bar';
import { LogHighlight } from './log-highlight';
import { cn } from '@/lib/utils';

interface Props {
  result: AnalysisResult;
  incidentId?: string;
  onFeedback?: (helpful: boolean) => void;
}

export function AnalysisResultComponent({ result, incidentId, onFeedback }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const primaryRemediation = result.remediation_actions?.[0];

  const toggle = (id: string) =>
    setExpanded(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="space-y-6">

      {/* Core RCA */}
      <Card className="overflow-hidden">
        <div className="space-y-6 p-6">
          {(result.system || result.failure_mode || result.operational_cause || (result.evidence ?? []).length > 0) && (
            <Section icon={<Info className="h-5 w-5 text-primary" />} title="RCA Breakdown" titleClass="text-primary">
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                {([
                  ['System', result.system],
                  ['Failure mode', result.failure_mode],
                  ['Operational cause', result.operational_cause],
                  ['Evidence', (result.evidence ?? []).join(', ')],
                ] as [string, string | undefined][]).map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-background/50 p-3">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="mt-0.5 font-medium">{value || 'Unknown'}</p>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section icon={<AlertCircle className="h-5 w-5 text-red-400" />} title="Root Cause" titleClass="text-red-400">
            <LogHighlight text={result.root_cause ?? ''} className="leading-relaxed" />
          </Section>

          <Section icon={<CheckCircle className="h-5 w-5 text-green-400" />} title="Suggested Fix" titleClass="text-green-400">
            <LogHighlight text={result.solution ?? ''} className="leading-relaxed" />
          </Section>

          {primaryRemediation?.command && (
            <Section icon={<TerminalSquare className="h-5 w-5 text-primary" />} title="Recommended Command" titleClass="text-primary">
              <div className="rounded-xl border border-white/10 bg-background/60 p-4">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge>{primaryRemediation.action}</Badge>
                  {primaryRemediation.risk && (
                    <Badge variant={primaryRemediation.risk === 'low' ? 'success' : 'warning'}>
                      {primaryRemediation.risk} risk
                    </Badge>
                  )}
                  {primaryRemediation.automated === false && <Badge variant="outline">manual approval</Badge>}
                </div>
                <code className="block rounded-lg bg-black/30 px-3 py-2 text-sm text-cyan-300">{primaryRemediation.command}</code>
                {primaryRemediation.impact && <p className="mt-2 text-xs text-muted-foreground">Impact: {primaryRemediation.impact}</p>}
                {primaryRemediation.when_to_use && <p className="mt-1 text-xs text-muted-foreground">When to use: {primaryRemediation.when_to_use}</p>}
              </div>
            </Section>
          )}

          <ConfidenceBar confidence={result.confidence ?? '0%'} size="lg" />

          <Section icon={<Shield className="h-5 w-5 text-cyan-400" />} title="Prevention" titleClass="text-cyan-400">
            <LogHighlight text={result.prevention ?? ''} className="leading-relaxed" />
          </Section>

          {result.correlated_alert && (
            <Section icon={<BellRing className="h-5 w-5 text-orange-400" />} title="Correlated Alert" titleClass="text-orange-400">
              <div className="flex flex-wrap gap-2">
                <Badge variant="warning">{result.correlated_alert.type}</Badge>
                <Badge variant="outline">value {result.correlated_alert.value}</Badge>
                <Badge variant="outline">threshold {result.correlated_alert.threshold}</Badge>
                <Badge variant="outline">{result.correlated_alert.correlated_logs} supporting logs</Badge>
              </div>
            </Section>
          )}

          {result.correlation_summary && result.correlation_summary.total_logs > 1 && (
            <Section icon={<Layers3 className="h-5 w-5 text-violet-400" />} title="Log Correlation" titleClass="text-violet-400">
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                {([
                  ['Logs analysed', result.correlation_summary.total_logs],
                  ['Groups found',  result.correlation_summary.groups_found],
                  ['Logs in group', result.correlation_summary.group_selected],
                  ['Highest level', result.correlation_summary.highest_level],
                  ['Services',      (result.correlation_summary.services ?? []).join(', ') || '—'],
                  ['Error types',   (result.correlation_summary.error_types ?? []).join(', ') || '—'],
                ] as [string, string | number][]).map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-background/50 p-3">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="mt-0.5 font-medium capitalize">{String(value)}</p>
                  </div>
                ))}
              </div>
            </Section>
          )}
        </div>
      </Card>

      {/* Why this match */}
      {result.why_this_match && (
        <Card className="p-6">
          <h3 className="mb-3 flex items-center gap-2 text-base font-semibold">
            <Info className="h-4 w-4 text-primary" /> Why this match?
          </h3>
          <p className="mb-3 text-sm text-muted-foreground">{result.why_this_match.explanation}</p>
          <div className="mb-3 grid gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-xl bg-background/50 p-3">
              <p className="text-xs text-muted-foreground">Similarity</p>
              <p className="mt-0.5 font-semibold text-cyan-400">
                {Math.round((result.why_this_match.similarity ?? result.retrieval_metadata?.topScore ?? 0) * 100)}%
              </p>
            </div>
            <div className="rounded-xl bg-background/50 p-3">
              <p className="text-xs text-muted-foreground">Context agreement</p>
              <p className="mt-0.5 font-semibold text-cyan-400">
                {Math.round((result.why_this_match.context_agreement ?? 0) * 100)}%
              </p>
            </div>
            <div className="rounded-xl bg-background/50 p-3">
              <p className="text-xs text-muted-foreground">Top keywords</p>
              <p className="mt-0.5 font-medium">
                {(result.why_this_match.top_keywords ?? []).join(', ') || 'No keyword overlap'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(result.why_this_match.matchFactors ?? []).map((f) => (
              <span key={f.factor} title={f.description}
                className={cn('rounded-lg px-2.5 py-1 text-xs',
                  f.weight === 'high'   ? 'bg-primary/10 text-primary'
                  : f.weight === 'medium' ? 'bg-cyan-500/10 text-cyan-400'
                  : 'bg-secondary text-muted-foreground'
                )}>
                {f.factor.replace(/_/g, ' ')}
              </span>
            ))}
          </div>
          {(result.why_this_match.evidence_sources ?? []).length > 0 && (
            <div className="mt-4 space-y-2">
              <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Evidence from retrieval</p>
              {result.why_this_match.evidence_sources!.map((source) => (
                <div key={`${source.collection}-${source.id}`} className="rounded-xl border border-white/10 bg-background/50 p-3">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{source.collection || 'source'}</Badge>
                    <span className="text-xs text-cyan-400">{Math.round(source.score * 100)}% match</span>
                    <span className="truncate text-xs text-muted-foreground">{source.id}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">{source.snippet}</p>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Remediation */}
      {(result.remediation_actions ?? []).length > 0 && (
        <Card className="p-6">
          <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold">
            <TerminalSquare className="h-5 w-5 text-primary" /> Auto-Remediation Suggestions
          </h3>
          <div className="space-y-3">
            {result.remediation_actions!.map((action, i) => (
              <div key={`${action.action}-${i}`} className="rounded-xl border border-white/10 bg-background/50 p-4">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge>{action.action}</Badge>
                  {action.risk && <Badge variant={action.risk === 'low' ? 'success' : 'warning'}>{action.risk} risk</Badge>}
                  {action.automated === false && <Badge variant="outline">manual</Badge>}
                </div>
                <p className="mb-2 text-sm text-muted-foreground">{action.rationale}</p>
                {action.impact && <p className="mb-2 text-xs text-muted-foreground/70">Impact: {action.impact}</p>}
                {action.when_to_use && <p className="mb-2 text-xs text-muted-foreground/70">When to use: {action.when_to_use}</p>}
                <code className="block rounded-lg bg-black/30 px-3 py-2 text-xs text-cyan-300">{action.command}</code>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Knowledge sources */}
      {(result.knowledge_sources ?? []).length > 0 && (
        <Card className="p-6">
          <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold">
            <BookOpen className="h-5 w-5 text-primary" /> Supporting Knowledge Sources
          </h3>
          <div className="space-y-3">
            {result.knowledge_sources!.map((src) => (
              <div key={src.id} className="rounded-xl border border-white/10 bg-background/50 p-4">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{src.collection}</Badge>
                  <span className="text-sm font-medium">{src.title}</span>
                  <span className="text-xs text-cyan-400">{Math.round(src.similarity * 100)}% relevance</span>
                </div>
                <LogHighlight text={src.content ?? ''} className="text-sm text-muted-foreground" />
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Similar incidents */}
      {(result.similar_incidents ?? []).length > 0 && (
        <Card className="overflow-hidden">
          <div className="p-6">
            <h3 className="mb-4 flex items-center gap-2 text-lg font-semibold">
              <AlertTriangle className="h-5 w-5 text-yellow-400" />
              Similar Past Incidents ({result.similar_incidents!.length})
            </h3>
            <div className="space-y-3">
              {result.similar_incidents!.map((incident) => (
                <div key={incident.id}
                  className="cursor-pointer overflow-hidden rounded-xl border border-white/5 bg-background/50 transition-colors hover:bg-background/70"
                  onClick={() => toggle(incident.id)}
                >
                  <div className="flex items-center justify-between p-4">
                    <div className="flex items-center gap-3">
                      <Badge variant={incident.level === 'critical' ? 'destructive' : 'warning'}>{incident.level}</Badge>
                      <span className="text-sm text-muted-foreground">{incident.service}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-medium text-cyan-400">{Math.round(incident.similarity * 100)}% match</span>
                      <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', expanded.has(incident.id) && 'rotate-180')} />
                    </div>
                  </div>
                  {expanded.has(incident.id) && (
                    <div className="px-4 pb-4">
                      <div className="space-y-3 border-t border-white/5 pt-3">
                        <div>
                          <p className="mb-1 text-xs text-muted-foreground">Message</p>
                          <p className="text-sm">{incident.message}</p>
                        </div>
                        <div>
                          <p className="mb-1 text-xs text-muted-foreground">Root Cause</p>
                          <LogHighlight text={incident.root_cause ?? ''} className="text-sm" />
                        </div>
                        <div>
                          <p className="mb-1 text-xs text-muted-foreground">Solution</p>
                          <LogHighlight text={incident.solution ?? ''} className="text-sm" />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Feedback */}
      {incidentId && onFeedback && (
        <Card className="p-6">
          <p className="mb-3 text-sm text-muted-foreground">Was this analysis helpful?</p>
          <div className="flex gap-3">
            <button onClick={() => onFeedback(true)} className="flex items-center gap-2 rounded-lg bg-green-500/10 px-4 py-2 text-green-400 transition-colors hover:bg-green-500/20">
              <CheckCircle className="h-4 w-4" /> Yes
            </button>
            <button onClick={() => onFeedback(false)} className="flex items-center gap-2 rounded-lg bg-red-500/10 px-4 py-2 text-red-400 transition-colors hover:bg-red-500/20">
              <AlertCircle className="h-4 w-4" /> No
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}

function Section({ icon, title, titleClass, children }: { icon: ReactNode; title: string; titleClass?: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        {icon}
        <h3 className={cn('text-lg font-semibold', titleClass)}>{title}</h3>
      </div>
      <div>{children}</div>
    </div>
  );
}
