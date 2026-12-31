import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from './api';
import type { User } from './types';

interface Auth {
  user: User;
  can: (page: string) => boolean;
  canDept: (dept: number) => boolean; // dept is 1..4
  logout: () => void;
}

const Ctx = createContext<Auth | null>(null);
export const useAuth = () => useContext(Ctx)!;

export const PAGE_LIST: [string, string, string][] = [
  ['/dashboard', 'dashboard', 'Dashboard'],
  ['/orders', 'orders', 'Orders'],
  ['/sizes', 'sizes', 'Size Master'],
  ['/planning', 'planning', 'Planning'],
  ['/scan', 'scan', 'Scan Form'],
  ['/jobs', 'jobs', 'Job Cards'],
  ['/reports', 'reports', 'Reports'],
  ['/users', 'users', 'User Management'],
];

/** Wrap the app: shows `login` until a valid user is signed in. */
export function AuthGate({ login, children }: { login: (onDone: (u: User) => void) => ReactNode; children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(!localStorage.getItem('token'));

  useEffect(() => {
    if (!localStorage.getItem('token')) return;
    api.get<User>('/auth/me').then(setUser).catch(() => localStorage.removeItem('token')).finally(() => setReady(true));
  }, []);

  useEffect(() => {
    const out = () => setUser(null);
    window.addEventListener('auth-expired', out);
    return () => window.removeEventListener('auth-expired', out);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    setUser(null);
  }, []);

  if (!ready) return <div className="p-6 text-ft-muted">Loading…</div>;
  if (!user) return <>{login(setUser)}</>;
  const value: Auth = {
    user,
    can: (p) => user.isAdmin || user.pages.includes(p),
    canDept: (d) => user.isAdmin || user.depts.includes(d),
    logout,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
