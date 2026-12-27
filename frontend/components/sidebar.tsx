'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard, Search, List, Zap, Moon, Sun,
  Orbit, AlertTriangle, LogOut, ChevronDown, Menu, X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth';
import api from '@/lib/api';

const navItems = [
  { href: '/',          label: 'Dashboard', icon: LayoutDashboard, desc: 'Overview & metrics' },
  { href: '/analyze',   label: 'Analyze',   icon: Search,          desc: 'Log RCA pipeline' },
  { href: '/incidents', label: 'Incidents', icon: List,            desc: 'Incident explorer' },
  { href: '/simulate',  label: 'Simulate',  icon: Zap,             desc: 'Real-time testing' },
];

export function Sidebar() {
  const pathname = usePathname();
  const router   = useRouter();
  const { user, logout } = useAuth();

  const [darkMode,     setDarkMode]     = useState(true);
  const [health,       setHealth]       = useState({ status: 'unknown', ollama: false, vectorCount: 0, circuitOpen: false });
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileOpen,   setMobileOpen]   = useState(false);

  useEffect(() => { document.documentElement.classList.toggle('light', !darkMode); }, [darkMode]);

  useEffect(() => {
    api.healthCheck()
      .then(d => setHealth({
        status:      d.status,
        ollama:      d.ollama,
        vectorCount: d.vector_index?.totalVectors ?? 0,
        circuitOpen: d.circuit_breakers?.some(cb => cb.state === 'OPEN') ?? false,
      }))
      .catch(() => setHealth({ status: 'error', ollama: false, vectorCount: 0, circuitOpen: false }));
  }, []);

  // Close mobile menu on route change
  useEffect(() => { setMobileOpen(false); }, [pathname]);

  const handleLogout = () => { logout(); router.push('/login'); };
  const statusColor = health.status === 'ok' ? 'online' : health.status === 'degraded' ? 'warning' : 'offline';

  // ── Shared nav content (used in both mobile drawer and desktop sidebar) ──
  const NavContent = () => (
    <>
      {/* Logo */}
      <div className="mb-6 flex items-center gap-3 px-1">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary border border-primary/20 animate-pulse-glow">
          <Orbit className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-base font-bold tracking-tight">SignalDock</h1>
          <p className="text-xs text-muted-foreground">AI Incident Intelligence</p>
        </div>
      </div>

      {/* Description — hidden on very small drawers */}
      <div className="mb-5 rounded-xl border border-white/10 bg-white/5 p-3">
        <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground mb-1">Local RAG Stack</p>
        <p className="text-xs text-foreground/70 leading-relaxed">
          Logs, alerts, runbooks, docs, and issues fused into one retrieval surface.
        </p>
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-1">
        {navItems.map(item => {
          const active = pathname === item.href;
          return (
            <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)}>
              <div className={cn('nav-item group', active && 'active')}>
                <div className={cn(
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all duration-200',
                  active ? 'bg-primary/20 text-primary' : 'bg-white/5 text-muted-foreground group-hover:bg-white/10 group-hover:text-foreground'
                )}>
                  <item.icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium leading-none">{item.label}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground truncate">{item.desc}</p>
                </div>
                {active && <div className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />}
              </div>
            </Link>
          );
        })}
      </nav>

      {/* System health */}
      <div className="mt-4 space-y-2 border-t border-white/10 pt-4">
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: 'Ollama',   value: health.ollama ? 'Live' : 'Down', dot: health.ollama ? 'online' : 'offline' },
            { label: 'Vectors',  value: health.vectorCount > 0 ? health.vectorCount.toLocaleString() : '—', dot: null },
            { label: 'Status',   value: health.status,                   dot: statusColor },
          ].map(({ label, value, dot }) => (
            <div key={label} className="rounded-xl bg-white/5 border border-white/10 px-2 py-2 text-center">
              <div className="flex items-center justify-center gap-1 mb-0.5">
                {dot && <span className={cn('status-dot', dot)} />}
                <span className="text-xs text-muted-foreground">{label}</span>
              </div>
              <p className="text-xs font-medium capitalize truncate">{value}</p>
            </div>
          ))}
        </div>

        {health.circuitOpen && (
          <div className="flex items-center gap-2 rounded-xl bg-amber-500/10 border border-amber-500/20 px-3 py-2 text-amber-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span className="text-xs font-medium">Circuit breaker open</span>
          </div>
        )}

        <button onClick={() => setDarkMode(v => !v)}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted-foreground transition-all hover:bg-white/5 hover:text-foreground">
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
        </button>

        {user && (
          <div className="relative">
            <button onClick={() => setUserMenuOpen(v => !v)}
              className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 transition-all hover:bg-white/10">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/20 text-primary text-xs font-bold">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1 text-left">
                <p className="text-sm font-medium truncate">{user.name}</p>
                <p className="text-xs text-muted-foreground truncate capitalize">{user.role}</p>
              </div>
              <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform duration-200 shrink-0', userMenuOpen && 'rotate-180')} />
            </button>

            {userMenuOpen && (
              <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border border-white/10 bg-card shadow-xl animate-slide-down overflow-hidden z-10">
                <div className="border-b border-white/10 px-4 py-3">
                  <p className="text-sm font-medium truncate">{user.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                </div>
                <div className="p-1">
                  <button onClick={handleLogout}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-red-400 transition-colors hover:bg-red-500/10">
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );

  return (
    <>
      {/* ── Mobile top bar ── */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-white/10 bg-card/95 px-4 backdrop-blur-xl md:hidden">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Orbit className="h-4 w-4" />
          </div>
          <span className="font-bold text-sm">SignalDock</span>
        </div>

        {/* Mobile: show current page name */}
        <span className="text-sm font-medium text-muted-foreground">
          {navItems.find(n => n.href === pathname)?.label ?? ''}
        </span>

        <button
          onClick={() => setMobileOpen(v => !v)}
          className="flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-white/5 hover:text-foreground transition-colors"
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* ── Mobile drawer overlay ── */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* ── Mobile drawer ── */}
      <div className={cn(
        'fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] flex-col bg-card/98 p-5 shadow-2xl backdrop-blur-xl transition-transform duration-300 md:hidden',
        mobileOpen ? 'flex translate-x-0' : '-translate-x-full'
      )}>
        {/* Close button inside drawer */}
        <button
          onClick={() => setMobileOpen(false)}
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-white/5"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="mt-2 flex flex-1 flex-col overflow-y-auto">
          <NavContent />
        </div>
      </div>

      {/* ── Desktop sidebar ── */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 flex-col border-r border-white/10 bg-card/95 p-5 backdrop-blur-xl md:flex">
        <NavContent />
      </aside>
    </>
  );
}
