// Session + store configuration. Same sign-in options as the website's login page:
// email/password, register, Google (through the website's own Google sign-in), and one-click admin demo.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { api, API_BASE, loadToken, setToken } from '../lib/api';
import type { StoreConfig, UserProfile } from '../lib/types';

export const DEMO_ADMIN_EMAIL = 'demo-admin@yellomart.test';
const APP_REDIRECT = 'yellomart://auth';

type AuthResult = { token: string; user: UserProfile };

type AuthValue = {
  user: UserProfile | null;
  /** True until the stored session has been checked on launch. */
  booting: boolean;
  isAdmin: boolean;
  isDemo: boolean;
  config: StoreConfig | null;
  refreshConfig: () => Promise<void>;
  refreshUser: () => Promise<UserProfile | null>;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (p: { fullName: string; email: string; phone?: string; password: string }) => Promise<UserProfile>;
  loginAsDemoAdmin: () => Promise<UserProfile>;
  loginWithGoogle: () => Promise<UserProfile | null>;
  logout: () => Promise<void>;
};

const Ctx = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [config, setConfig] = useState<StoreConfig | null>(null);

  const refreshConfig = useCallback(async () => {
    try {
      setConfig(await api<StoreConfig>('/api/v1/store/config'));
    } catch {
      // keep the last config; screens fall back to defaults
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const token = await loadToken();
    if (!token) {
      setUser(null);
      return null;
    }
    try {
      const me = await api<UserProfile>('/api/v1/auth/me');
      setUser(me);
      return me;
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401 || status === 403) {
        await setToken(null);
        setUser(null);
      }
      return null;
    }
  }, []);

  useEffect(() => {
    void (async () => {
      await Promise.all([refreshUser(), refreshConfig()]);
      setBooting(false);
    })();
  }, [refreshUser, refreshConfig]);

  const accept = useCallback(async (res: AuthResult) => {
    await setToken(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const login = useCallback(
    async (email: string, password: string) =>
      accept(await api<AuthResult>('/api/v1/auth/login', { method: 'POST', body: { email: email.trim(), password } })),
    [accept],
  );

  const register = useCallback(
    async (p: { fullName: string; email: string; phone?: string; password: string }) =>
      accept(await api<AuthResult>('/api/v1/auth/register', { method: 'POST', body: p })),
    [accept],
  );

  const loginAsDemoAdmin = useCallback(
    async () => accept(await api<AuthResult>('/api/v1/auth/demo-login', { method: 'POST' })),
    [accept],
  );

  /** Opens the website's login page; after Google sign-in there, the site hands a session back to the app. */
  const loginWithGoogle = useCallback(async () => {
    const url = `${API_BASE}/login?mobile=1&redirect=${encodeURIComponent(APP_REDIRECT)}`;
    const result = await WebBrowser.openAuthSessionAsync(url, APP_REDIRECT);
    if (result.type !== 'success' || !result.url) return null;
    const token = Linking.parse(result.url).queryParams?.token;
    if (typeof token !== 'string' || !token) return null;
    await setToken(token);
    return refreshUser();
  }, [refreshUser]);

  const logout = useCallback(async () => {
    try {
      await api('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // signing out locally is what matters
    }
    await setToken(null);
    setUser(null);
  }, []);

  const value = useMemo<AuthValue>(() => {
    const roles = user?.roles ?? [];
    return {
      user,
      booting,
      isAdmin: roles.includes('OWNER_ADMIN') || roles.includes('STAFF_MANAGER'),
      isDemo: (user?.email ?? '').toLowerCase() === DEMO_ADMIN_EMAIL,
      config,
      refreshConfig,
      refreshUser,
      login,
      register,
      loginAsDemoAdmin,
      loginWithGoogle,
      logout,
    };
  }, [user, booting, config, refreshConfig, refreshUser, login, register, loginAsDemoAdmin, loginWithGoogle, logout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}
