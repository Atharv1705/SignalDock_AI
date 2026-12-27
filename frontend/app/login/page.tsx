'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Orbit, AlertCircle, ArrowRight, Zap } from 'lucide-react';
import { useAuth } from '@/lib/auth';

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [showPw,   setShowPw]   = useState(false);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) { setError('Please fill in all fields'); return; }
    setLoading(true);
    setError('');
    try {
      await login(email, password);
      router.push('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (role: 'admin' | 'engineer') => {
    setEmail(role === 'admin' ? 'admin@signaldock.io' : 'engineer@signaldock.io');
    setPassword(role === 'admin' ? 'admin123' : 'engineer123');
    setError('');
  };

  return (
    <div className="auth-bg noise-overlay flex min-h-screen items-center justify-center p-4">
      {/* Decorative orbs */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -left-32 -top-32 h-96 w-96 rounded-full bg-primary/10 blur-3xl animate-float" />
        <div className="absolute -right-32 bottom-0 h-80 w-80 rounded-full bg-accent/8 blur-3xl animate-float delay-500" />
        <div className="absolute left-1/2 top-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-500/5 blur-3xl" />
      </div>

      <div className="relative w-full max-w-md animate-scale-in">
        {/* Logo */}
        <div className="mb-8 flex flex-col items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary animate-pulse-glow border border-primary/20">
            <Orbit className="h-7 w-7" />
          </div>
          <div className="text-center">
            <h1 className="text-2xl font-bold tracking-tight">SignalDock</h1>
            <p className="mt-1 text-sm text-muted-foreground">AI DevOps Incident Intelligence</p>
          </div>
        </div>

        {/* Card */}
        <div className="auth-card">
          <div className="mb-6">
            <h2 className="text-xl font-semibold">Welcome back</h2>
            <p className="mt-1 text-sm text-muted-foreground">Sign in to your workspace</p>
          </div>

          {/* Demo accounts */}
          <div className="mb-6 rounded-xl border border-primary/20 bg-primary/5 p-4">
            <p className="mb-3 text-xs font-medium uppercase tracking-wider text-primary">Quick demo access</p>
            <div className="flex gap-2">
              <button onClick={() => fillDemo('admin')}
                className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium transition-all hover:bg-white/10 hover:border-primary/30">
                <span className="block text-foreground">Admin</span>
                <span className="block text-muted-foreground">admin@signaldock.io</span>
              </button>
              <button onClick={() => fillDemo('engineer')}
                className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium transition-all hover:bg-white/10 hover:border-accent/30">
                <span className="block text-foreground">Engineer</span>
                <span className="block text-muted-foreground">engineer@signaldock.io</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email */}
            <div>
              <label className="mb-1.5 block text-sm font-medium">Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@company.com"
                autoComplete="email"
                className="w-full rounded-xl border border-input bg-background/60 px-4 py-2.5 text-sm placeholder:text-muted-foreground input-focus"
              />
            </div>

            {/* Password */}
            <div>
              <label className="mb-1.5 block text-sm font-medium">Password</label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-input bg-background/60 px-4 py-2.5 pr-11 text-sm placeholder:text-muted-foreground input-focus"
                />
                <button type="button" onClick={() => setShowPw(v => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors">
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Error */}
            {error && (
              <div className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive animate-slide-down">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            {/* Submit */}
            <button
              type="submit"
              disabled={loading}
              className="group relative w-full overflow-hidden rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition-all hover:bg-primary/90 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span className="relative flex items-center justify-center gap-2">
                {loading ? (
                  <>
                    <span className="h-4 w-4 rounded-full border-2 border-primary-foreground/30 border-t-primary-foreground animate-spin" />
                    Signing in…
                  </>
                ) : (
                  <>
                    Sign in
                    <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </span>
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Don&apos;t have an account?{' '}
            <Link href="/signup" className="font-medium text-primary hover:underline">
              Create one
            </Link>
          </p>
        </div>

        {/* Footer */}
        <p className="mt-6 text-center text-xs text-muted-foreground">
          <Zap className="mr-1 inline h-3 w-3 text-primary" />
          Powered by local Ollama · Your data never leaves your machine
        </p>
      </div>
    </div>
  );
}
