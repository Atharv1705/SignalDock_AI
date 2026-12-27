'use client';

import { useRef, useState } from 'react';
import { AlertCircle, BellRing, FileText, Layers3, Upload } from 'lucide-react';
import { Button } from '@/ui/button';
import { Textarea } from '@/ui/textarea';
import { AnalyzePayload, AlertInput } from '@/lib/api';

interface LogInputProps {
  onSubmit: (payload: AnalyzePayload) => void;
  loading?: boolean;
}

const sampleSingleLog = {
  service: 'database', level: 'error',
  message: 'Connection timeout to PostgreSQL database after 30s - connection pool exhausted',
  error_type: 'ConnectionError',
  stack_trace: 'at DatabasePool.getConnection (pool.js:45)\nCaused by: timeout after 30000ms',
  timestamp: new Date().toISOString(),
};

const sampleBatchLogs = [
  { service: 'api-gateway', level: 'warning',  message: 'CPU usage at 92% for 3 minutes',                              error_type: 'HighCPUUsage',  timestamp: new Date().toISOString() },
  { service: 'api-gateway', level: 'error',    message: 'Request latency exceeded timeout budget during CPU saturation', error_type: 'TimeoutError',  timestamp: new Date().toISOString() },
  { service: 'api-gateway', level: 'critical', message: '5xx rate spiked after sustained load on gateway pods',          error_type: 'HighCPUUsage',  timestamp: new Date().toISOString() },
];

const defaultAlert: AlertInput = { type: 'CPU_HIGH', value: '95%', threshold: '85%' };

export function LogInput({ onSubmit, loading }: LogInputProps) {
  const [mode,         setMode]         = useState<'single' | 'batch'>('single');
  const [logInput,     setLogInput]     = useState(JSON.stringify(sampleSingleLog, null, 2));
  const [alertEnabled, setAlertEnabled] = useState(false);
  const [alert,        setAlert]        = useState<AlertInput>(defaultAlert);
  const [error,        setError]        = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parseInput = () => {
    try { return JSON.parse(logInput); }
    catch {
      if (mode === 'single') return { message: logInput, timestamp: new Date().toISOString() };
      return logInput.split('\n').map(l => l.trim()).filter(Boolean).map(message => ({ message, timestamp: new Date().toISOString() }));
    }
  };

  const handleSubmit = () => {
    setError(null);
    if (!logInput.trim()) { setError('Please enter log data'); return; }
    const parsed = parseInput();
    const payload: AnalyzePayload = mode === 'batch' ? { logs: parsed } : { log: parsed };
    if (alertEnabled) payload.alert = alert;
    onSubmit(payload);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => { setLogInput(`${ev.target?.result || ''}`); setError(null); };
    reader.readAsText(file);
  };

  const loadSample = (m: 'single' | 'batch') => {
    setMode(m);
    setLogInput(JSON.stringify(m === 'single' ? sampleSingleLog : sampleBatchLogs, null, 2));
    setError(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <Button variant={mode === 'single' ? 'default' : 'outline'} size="sm" onClick={() => loadSample('single')}>
          <FileText className="mr-2 h-4 w-4" /> Single Log
        </Button>
        <Button variant={mode === 'batch' ? 'default' : 'outline'} size="sm" onClick={() => loadSample('batch')}>
          <Layers3 className="mr-2 h-4 w-4" /> Correlated Batch
        </Button>
        <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} className="gap-2">
          <Upload className="h-4 w-4" /> Upload File
        </Button>
        <input ref={fileInputRef} type="file" accept=".json,.log,.txt" className="hidden" onChange={handleFileUpload} />
      </div>

      <Textarea
        value={logInput}
        onChange={(e) => { setLogInput(e.target.value); setError(null); }}
        className="min-h-[220px] font-mono text-sm"
        placeholder={mode === 'batch' ? 'Paste a JSON array of logs or newline-delimited log lines' : 'Paste a log JSON object or raw log line'}
      />

      <div className="rounded-2xl border border-white/10 bg-background/50 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium">Correlated Alert</span>
          </div>
          <button type="button" onClick={() => setAlertEnabled(v => !v)}
            className={`rounded-full px-3 py-1 text-xs ${alertEnabled ? 'bg-primary/20 text-primary' : 'bg-secondary text-muted-foreground'}`}>
            {alertEnabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>
        {alertEnabled && (
          <div className="grid gap-3 md:grid-cols-3">
            <input value={alert.type}      onChange={e => setAlert(a => ({ ...a, type:      e.target.value }))} className="rounded-xl border border-input bg-background px-3 py-2 text-sm" placeholder="CPU_HIGH" />
            <input value={alert.value}     onChange={e => setAlert(a => ({ ...a, value:     e.target.value }))} className="rounded-xl border border-input bg-background px-3 py-2 text-sm" placeholder="95%" />
            <input value={alert.threshold} onChange={e => setAlert(a => ({ ...a, threshold: e.target.value }))} className="rounded-xl border border-input bg-background px-3 py-2 text-sm" placeholder="85%" />
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-destructive">
          <AlertCircle className="h-4 w-4" /> {error}
        </div>
      )}

      <Button onClick={handleSubmit} loading={loading} size="lg" className="w-full">
        <FileText className="mr-2 h-4 w-4" />
        Analyze {mode === 'batch' ? 'Correlated Logs' : 'Log'}
      </Button>
    </div>
  );
}
