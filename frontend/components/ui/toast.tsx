'use client';

/**
 * Toast — zero-dependency implementation, React 19 compatible.
 * Replaces @radix-ui/react-toast which uses element.ref internally
 * (removed in React 19).
 */

import * as React from 'react';
import { X, CheckCircle, AlertCircle, Info } from 'lucide-react';
import { cn } from '@/lib/utils';

// ── Types ─────────────────────────────────────────────────────────────────────

export type AppToast = {
  id: string;
  title: string;
  description?: string;
  variant?: 'default' | 'success' | 'error';
};

interface ToastContextValue {
  pushToast: (toast: Omit<AppToast, 'id'>) => void;
}

// ── Context ───────────────────────────────────────────────────────────────────

const ToastContext = React.createContext<ToastContextValue | null>(null);

// ── Single toast item ─────────────────────────────────────────────────────────

const DURATION_MS = 3500;

function ToastItem({
  toast,
  onDismiss,
}: {
  toast: AppToast;
  onDismiss: (id: string) => void;
}) {
  const [visible, setVisible] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);

  // Animate in on mount
  React.useEffect(() => {
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, []);

  // Auto-dismiss after DURATION_MS
  React.useEffect(() => {
    const timer = setTimeout(() => dismiss(), DURATION_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function dismiss() {
    setLeaving(true);
    // Wait for exit animation before removing from DOM
    setTimeout(() => onDismiss(toast.id), 300);
  }

  const Icon =
    toast.variant === 'success'
      ? CheckCircle
      : toast.variant === 'error'
      ? AlertCircle
      : Info;

  const iconColor =
    toast.variant === 'success'
      ? 'text-green-400'
      : toast.variant === 'error'
      ? 'text-red-400'
      : 'text-primary';

  return (
    <div
      role="alert"
      aria-live="assertive"
      aria-atomic="true"
      style={{
        transition: 'opacity 300ms ease, transform 300ms ease',
        opacity: visible && !leaving ? 1 : 0,
        transform: visible && !leaving ? 'translateX(0)' : 'translateX(100%)',
      }}
      className={cn(
        'pointer-events-auto w-full rounded-2xl border p-4 shadow-2xl backdrop-blur',
        toast.variant === 'success' && 'border-green-500/30 bg-green-500/10',
        toast.variant === 'error'   && 'border-red-500/30 bg-red-500/10',
        (!toast.variant || toast.variant === 'default') && 'border-white/10 bg-card/95'
      )}
    >
      <div className="flex items-start gap-3">
        <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', iconColor)} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug">{toast.title}</p>
          {toast.description && (
            <p className="mt-1 text-sm text-muted-foreground">{toast.description}</p>
          )}
        </div>
        <button
          onClick={dismiss}
          aria-label="Dismiss notification"
          className="rounded-lg p-1 text-muted-foreground transition-colors hover:bg-white/10"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

// ── Provider ──────────────────────────────────────────────────────────────────

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = React.useState<AppToast[]>([]);

  const pushToast = React.useCallback((toast: Omit<AppToast, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
  }, []);

  const dismissToast = React.useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      {/* Toast stack — bottom-right, stacks upward */}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed bottom-4 right-4 z-[100] flex w-full max-w-sm flex-col gap-3"
      >
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismissToast} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// ── Hook ──────────────────────────────────────────────────────────────────────

export function useToast() {
  const context = React.useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return context;
}
