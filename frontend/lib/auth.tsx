'use client';

/**
 * Auth context — local-only authentication.
 * Stores session in localStorage. No backend required for auth.
 * In production you'd replace this with a real JWT/OAuth flow.
 */

import { createContext, useContext, useEffect, useState, ReactNode } from 'react';

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'engineer' | 'viewer';
  avatar?: string;
  createdAt: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login:  (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const STORAGE_KEY = 'signaldock_user';

// Demo accounts — in production replace with real API calls
const DEMO_ACCOUNTS: Array<User & { password: string }> = [
  { id: '1', name: 'Admin User',    email: 'admin@signaldock.io',    password: 'admin123',    role: 'admin',    createdAt: new Date().toISOString() },
  { id: '2', name: 'SRE Engineer',  email: 'engineer@signaldock.io', password: 'engineer123', role: 'engineer', createdAt: new Date().toISOString() },
];

function generateId() {
  return Math.random().toString(36).slice(2, 10);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user,    setUser]    = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Restore session on mount
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) setUser(JSON.parse(stored));
    } catch { /* ignore */ }
    setLoading(false);
  }, []);

  const login = async (email: string, password: string) => {
    await new Promise(r => setTimeout(r, 800)); // simulate network

    const account = DEMO_ACCOUNTS.find(a => a.email.toLowerCase() === email.toLowerCase() && a.password === password);
    if (!account) throw new Error('Invalid email or password');

    const { password: _, ...userData } = account;
    setUser(userData);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(userData));
  };

  const signup = async (name: string, email: string, password: string) => {
    await new Promise(r => setTimeout(r, 1000)); // simulate network

    if (DEMO_ACCOUNTS.some(a => a.email.toLowerCase() === email.toLowerCase())) {
      throw new Error('An account with this email already exists');
    }
    if (password.length < 8) throw new Error('Password must be at least 8 characters');

    const newUser: User = {
      id: generateId(),
      name: name.trim(),
      email: email.toLowerCase().trim(),
      role: 'engineer',
      createdAt: new Date().toISOString(),
    };

    setUser(newUser);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newUser));
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem(STORAGE_KEY);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
