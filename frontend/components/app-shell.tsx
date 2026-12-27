'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { Sidebar } from '@/components/sidebar';

const PUBLIC_PATHS = ['/login', '/signup'];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router   = useRouter();

  const isPublic = PUBLIC_PATHS.includes(pathname);

  useEffect(() => {
    if (loading) return;
    if (!user && !isPublic) router.replace('/login');
    if (user  &&  isPublic) router.replace('/');
  }, [user, loading, isPublic, router]);

  if (isPublic) return <>{children}</>;

  if (loading || (!user && !isPublic)) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="h-10 w-10 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
          <p className="text-sm text-muted-foreground">Loading SignalDock…</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <Sidebar />
      {/*
        Mobile:  sidebar = fixed top bar h-14, so pt-14
        Desktop: sidebar = fixed left column w-72, so ml-72 pt-0
      */}
      <main className="min-h-screen pt-14 md:ml-72 md:pt-0">
        <div className="mx-auto w-full max-w-7xl px-4 py-4 sm:px-6 md:px-8 md:py-8">
          {children}
        </div>
      </main>
    </>
  );
}
