'use client';

import { useState } from 'react';
import { Download, FileText, FileType2, Sparkles, Brain, AlertCircle } from 'lucide-react';
import { Card } from '@/ui/card';
import { SkeletonAnalysis } from '@/ui/skeleton';
import { LogInput } from '@/components/log-input';
import { AnalysisResultComponent } from '@/components/analysis-result';
import { api, AnalysisResult, AnalyzePayload } from '@/lib/api';
import { Button } from '@/ui/button';
import { useToast } from '@/components/ui/toast';

export default function AnalyzePage() {
  const [loading,    setLoading]    = useState(false);
  const [result,     setResult]     = useState<AnalysisResult | null>(null);
  const [incidentId, setIncidentId] = useState<string | null>(null);
  const [error,      setError]      = useState<string | null>(null);
  const { pushToast } = useToast();

  const handleAnalyze = async (payload: AnalyzePayload) => {
    setLoading(true); setError(null); setResult(null);
    try {
      const response = await api.analyzeLog(payload);
      setResult(response.analysis);
      setIncidentId(response.incident_id);
      pushToast({ title: 'Analysis complete', description: `Confidence: ${response.analysis.confidence}`, variant: 'success' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Analysis failed';
      setError(message);
      pushToast({ title: 'Analysis failed', description: message, variant: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleFeedback = async (helpful: boolean) => {
    if (!incidentId) return;
    try {
      await api.submitFeedback(incidentId, helpful);
      pushToast({ title: helpful ? 'ðŸ‘ Marked helpful' : 'ðŸ‘Ž Feedback recorded', variant: 'success' });
    } catch {
      pushToast({ title: 'Feedback failed', variant: 'error' });
    }
  };

  const handleExport = () => {
    if (!result) return;
    const blob = new Blob([JSON.stringify({ incident_id: incidentId, ...result }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `analysis-${incidentId || Date.now()}.json`; a.click();
    URL.revokeObjectURL(url);
    pushToast({ title: 'Exported', description: 'Analysis saved as JSON' });
  };

  const handlePrintPdf = () => {
    if (!result) return;
    const w = window.open('', '_blank', 'width=960,height=720');
    if (!w) { pushToast({ title: 'Popup blocked', variant: 'error' }); return; }
    w.document.write(`<html><head><title>Incident Analysis â€” ${incidentId}</title>
      <style>body{font-family:system-ui,sans-serif;padding:40px;color:#111;max-width:800px;margin:0 auto}h1{color:#ea580c}h2{color:#0f172a;margin-top:28px;border-bottom:1px solid #e2e8f0;padding-bottom:8px}pre{white-space:pre-wrap;background:#f8fafc;padding:16px;border-radius:8px;font-size:13px}p{color:#475569}</style>
      </head><body>
      <h1>ðŸ” AI DevOps Incident Analysis</h1>
      <p><strong>Incident ID:</strong> ${incidentId || 'N/A'} &nbsp;|&nbsp; <strong>Confidence:</strong> ${result.confidence}</p>
      <h2>Root Cause</h2><pre>${result.root_cause}</pre>
      <h2>Suggested Fix</h2><pre>${result.solution}</pre>
      <h2>Prevention</h2><pre>${result.prevention}</pre>
      ${result.similar_incidents?.length ? `<h2>Similar Incidents (${result.similar_incidents.length})</h2>${result.similar_incidents.map(i => `<p>â€¢ [${Math.round(i.similarity*100)}%] ${i.service}: ${i.root_cause}</p>`).join('')}` : ''}
      </body></html>`);
    w.document.close(); w.focus(); w.print();
    pushToast({ title: 'PDF view opened' });
  };

  return (
    <div className="animate-fade-up space-y-8">
      {/* Header */}
      <div>
        <div className="mb-2 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/20 bg-accent/10 px-3 py-1 text-xs font-medium text-accent">
            <Brain className="h-3 w-3" /> RAG Pipeline
          </span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">Log Analyzer</h1>
        <p className="mt-1 text-muted-foreground">Paste a log, get AI-powered root cause analysis with similar incident retrieval</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Input */}
        <div className="animate-slide-right">
          <Card className="p-6">
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <FileText className="h-4 w-4" />
              </div>
              <div>
                <h2 className="font-semibold">Input Log</h2>
                <p className="text-xs text-muted-foreground">Paste JSON or raw log text</p>
              </div>
            </div>
            <LogInput onSubmit={handleAnalyze} loading={loading} />
          </Card>
        </div>

        {/* Result */}
        <div className="animate-fade-up delay-100">
          {loading ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3">
                <div className="h-4 w-4 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
                <div>
                  <p className="text-sm font-medium">Analyzing with Ollamaâ€¦</p>
                  <p className="text-xs text-muted-foreground">Retrieving similar incidents Â· Generating RCA</p>
                </div>
              </div>
              <SkeletonAnalysis />
            </div>
          ) : error ? (
            <Card className="border-destructive/30 bg-destructive/5 p-6">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
                <div>
                  <h3 className="font-semibold text-destructive">Analysis Failed</h3>
                  <p className="mt-1 text-sm text-destructive/80">{error}</p>
                </div>
              </div>
            </Card>
          ) : result ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" />
                  <span className="font-semibold">Analysis Result</span>
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-400">{result.confidence}</span>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={handleExport} className="gap-1.5 text-xs">
                    <Download className="h-3.5 w-3.5" /> JSON
                  </Button>
                  <Button variant="outline" size="sm" onClick={handlePrintPdf} className="gap-1.5 text-xs">
                    <FileType2 className="h-3.5 w-3.5" /> PDF
                  </Button>
                </div>
              </div>
              <AnalysisResultComponent result={result} incidentId={incidentId || undefined} onFeedback={handleFeedback} />
            </div>
          ) : (
            <Card className="flex min-h-[300px] flex-col items-center justify-center p-8 text-center border-dashed">
              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary animate-float">
                <Sparkles className="h-8 w-8" />
              </div>
              <h3 className="font-semibold">Ready to analyze</h3>
              <p className="mt-1 text-sm text-muted-foreground max-w-xs">
                Paste a log on the left and click Analyze to get AI-powered root cause analysis
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

