import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { apiFetch, setMemorySessionToken } from '../../lib/api.ts';
import { Button, Field, inputClass } from '../../components/ui/Primitives.tsx';

export function AdminGuard({ children }: { children: React.ReactNode }) {
  const { user, authLoading, isAdmin, refreshUser, loginWithGoogle, loginAsDemoAdmin, showToast, storeConfig } = useApp();
  const [demoBusy, setDemoBusy] = useState(false);
  const openDemo = async () => {
    setDemoBusy(true);
    setError(null);
    try {
      await loginAsDemoAdmin();
      showToast('Signed in to the admin demo');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed.');
    } finally {
      setDemoBusy(false);
    }
  };
  const demoButton = storeConfig?.demoLoginEnabled && !user ? (
    <Button className="w-full" size="lg" loading={demoBusy} onClick={() => void openDemo()}>
      Sign in as Admin (demo)
    </Button>
  ) : null;
  const [setupStatus, setSetupStatus] = useState<{ hasAdmin: boolean; envAdminConfigured: boolean } | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ hasAdmin: boolean; envAdminConfigured: boolean }>('/api/v1/auth/admin-setup-status')
      .then(setSetupStatus)
      .catch(() => setSetupStatus({ hasAdmin: true, envAdminConfigured: false }));
  }, [user]);

  if (authLoading || setupStatus === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-muted">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-ink border-t-brand" />
      </div>
    );
  }

  if (isAdmin) {
    return <>{children}</>;
  }

  // First-run owner claim when no OWNER_ADMIN exists yet in PostgreSQL
  const handleClaim = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ promotedExisting: boolean; token?: string }>('/api/v1/auth/setup-admin', {
        method: 'POST',
        body: JSON.stringify(user ? {} : { fullName, email, password }),
      });
      if (res.token) setMemorySessionToken(res.token);
      await refreshUser();
      showToast('Owner admin account configured.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to configure owner account.');
    } finally {
      setBusy(false);
    }
  };

  if (!setupStatus.hasAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg-muted p-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-bg-surface p-7 shadow-sm">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-ink">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-ink">Owner Admin Setup</h1>
          <p className="mt-1.5 text-sm text-text-secondary">
            No store owner account has been configured yet. Claim ownership below — this setup locks automatically once complete.
          </p>

          {error && (
            <div className="mt-4 rounded-xl bg-danger-soft px-3.5 py-2.5 text-xs text-danger">{error}</div>
          )}

          {demoButton && (
            <div className="mt-5 space-y-2">
              {demoButton}
              <p className="text-center text-[11px] text-text-secondary">Just looking around? Use the demo. The form below is for the real store owner.</p>
            </div>
          )}
          {user ? (
            <div className="mt-6 space-y-3">
              <div className="rounded-xl bg-bg-page p-3.5 text-sm">
                <div className="font-semibold text-ink">{user.fullName}</div>
                <div className="text-xs text-text-secondary">{user.email}</div>
              </div>
              <Button className="w-full" size="lg" loading={busy} onClick={() => handleClaim()}>
                Promote My Account to Owner Admin
              </Button>
            </div>
          ) : (
            <form onSubmit={handleClaim} className="mt-5 space-y-4">
              <Field label="Owner Full Name">
                <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} placeholder="Store Owner" />
              </Field>
              <Field label="Owner Email">
                <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="owner@store.com" />
              </Field>
              <Field label="Owner Password" hint="Minimum 8 characters">
                <input type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
              </Field>
              <Button type="submit" className="w-full" size="lg" loading={busy}>
                Create Owner Admin Account
              </Button>
              <Button type="button" variant="outline" className="w-full" onClick={() => loginWithGoogle().catch(() => {})}>
                Or Sign In with Google First
              </Button>
            </form>
          )}

          <div className="mt-5 text-center">
            <Link to="/" className="text-xs font-medium text-text-secondary hover:text-ink">
              ← Return to Storefront
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg-muted p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-bg-surface p-8 text-center">
        <h1 className="text-xl font-bold text-ink">Owner access required</h1>
        <p className="mt-2 text-sm text-text-secondary">
          {user
            ? `Your account (${user.email}) does not have admin permissions.`
            : 'Please sign in with your owner admin account to access the operations dashboard.'}
        </p>
        {error && (
          <div className="mt-4 rounded-xl bg-danger-soft px-3.5 py-2.5 text-xs text-danger">{error}</div>
        )}
        <div className="mt-6 flex flex-col gap-2.5">
          {demoButton}
          {!user && (
            <Link to="/login">
              <Button className="w-full">Sign In</Button>
            </Link>
          )}
          <Link to="/">
            <Button variant="outline" className="w-full">Back to Storefront</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
