'use client';

import { useEffect } from 'react';
import { AlertTriangle, RefreshCcw } from 'lucide-react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Page Error]', error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 text-center">
      <div className="rounded-2xl border border-red-500/20 bg-card/80 p-8 shadow-xl max-w-md w-full">
        <AlertTriangle className="mx-auto mb-4 h-10 w-10 text-red-400" />
        <h2 className="mb-2 text-lg font-semibold">Something went wrong</h2>
        <p className="mb-2 text-sm text-muted-foreground">
          {error?.message || 'An unexpected error occurred on this page.'}
        </p>
        {error?.digest && (
          <p className="mb-4 font-mono text-xs text-muted-foreground/60">
            digest: {error.digest}
          </p>
        )}
        <button
          onClick={reset}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          <RefreshCcw className="h-4 w-4" />
          Try again
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        Check the browser console for details.
      </p>
    </div>
  );
}
