import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, LayoutDashboard, Lock, ShieldCheck, ShoppingBag } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { apiFetch } from '../../lib/api.ts';
import { AndroidAppCard } from '../../components/storefront/AndroidAppPromo.tsx';
import { Button, Field, inputClass } from '../../components/ui/Primitives.tsx';

function getSafeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/';
  return raw;
}

export function AuthPage() {
  const { user, loginWithEmail, loginAsDemoAdmin, registerWithEmail, loginWithGoogle, showToast, cart, isGuestCart, storeConfig } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = getSafeNext(searchParams.get('next'));
  const initialMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  // Opened by the YelloMart Android app for Google sign-in: hand the session back to the app afterwards.
  const rawRedirect = searchParams.get('redirect') ?? '';
  const mobileRedirect = searchParams.get('mobile') === '1' && rawRedirect.startsWith('yellomart://') ? rawRedirect : null;
  const handOffToApp = async () => {
    if (!mobileRedirect) return false;
    const res = await apiFetch<{ token: string }>('/api/v1/auth/mobile-handoff', { method: 'POST' });
    window.location.href = `${mobileRedirect}${mobileRedirect.includes('?') ? '&' : '?'}token=${encodeURIComponent(res.token)}`;
    return true;
  };

  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setError(null);
    setShowPassword(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
        if (await handOffToApp()) return;
        showToast('Welcome back!');
      } else {
        await registerWithEmail({ fullName, email, phone, password });
        if (await handOffToApp()) return;
        showToast('Account created successfully.');
      }
      navigate(nextPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoAdmin = async () => {
    setLoading(true);
    setError(null);
    try {
      await loginAsDemoAdmin();
      showToast('Signed in to the admin demo');
      navigate('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setLoading(true);
    setError(null);
    try {
      await loginWithGoogle();
      if (await handOffToApp()) return;
      showToast('Signed in with Google');
      navigate(nextPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-10 sm:py-14">
      <Link
        to="/"
        className="mb-5 inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary transition-colors hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to YelloMart Home</span>
      </Link>

      <div className="overflow-hidden rounded-3xl border border-border bg-bg-surface shadow-sm">
        {/* Focused top brand banner */}
        <div className="border-b border-border bg-gradient-to-b from-brand-soft/70 to-bg-surface px-7 pt-7 pb-5 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-ink shadow-sm">
            <ShoppingBag className="h-6 w-6" strokeWidth={2.2} />
          </span>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-ink">
            {mode === 'login' ? 'Sign In' : 'Create Account'}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-text-secondary">
            {mode === 'login'
              ? 'Use your email or Google account to check out and track orders.'
              : 'New to YelloMart? Set up your shopper profile in under a minute.'}
          </p>
        </div>

        <div className="p-7">
          {isGuestCart && cart && cart.itemCount > 0 && (
            <div className="mb-4 rounded-xl border border-brand/50 bg-brand-soft px-3.5 py-2.5 text-center text-xs font-medium text-ink tabular-nums">
              Your {cart.itemCount} guest basket {cart.itemCount === 1 ? 'item' : 'items'} will sync automatically once you continue.
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-xs font-medium text-danger">
              {error}
            </div>
          )}

          {mobileRedirect && (
            <div className="mb-5 rounded-2xl border border-border bg-bg-muted p-4 text-center">
              <p className="text-xs font-semibold text-ink">Signing in to the YelloMart app</p>
              <p className="mt-1 text-xs text-text-secondary">After you sign in you'll be taken straight back to the app.</p>
              {user && (
                <Button
                  className="mt-3 w-full"
                  disabled={loading}
                  onClick={() => {
                    setLoading(true);
                    handOffToApp().catch((err) => {
                      setError(err instanceof Error ? err.message : 'Could not return to the app.');
                      setLoading(false);
                    });
                  }}
                >
                  <span>Continue to the app as {user.email}</span>
                </Button>
              )}
            </div>
          )}

          {storeConfig?.demoLoginEnabled && mode === 'login' && !mobileRedirect && (
            <div className="mb-5 rounded-2xl border border-brand/60 bg-brand-soft p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink">Live demo</p>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                Explore the store dashboard with sample orders, customers and stock. No password needed.
              </p>
              <Button className="mt-3 w-full" size="lg" disabled={loading} onClick={handleDemoAdmin}>
                <LayoutDashboard className="h-4 w-4" />
                <span>Sign in as Admin (demo)</span>
              </Button>
            </div>
          )}

          {/* Fastest 1-click sign-in path (Zepto/Blinkit style) */}
          <Button variant="outline" className="w-full" size="lg" disabled={loading} onClick={handleGoogle}>
            <ShieldCheck className="h-4 w-4 text-success" />
            <span>Continue with Google</span>
          </Button>

          <div className="my-5 flex items-center gap-3 text-[11px] font-medium uppercase tracking-wider text-text-secondary">
            <div className="h-px flex-1 bg-border" />
            <span>{mode === 'login' ? 'or sign in with email' : 'or register with email'}</span>
            <div className="h-px flex-1 bg-border" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <Field label="Full Name">
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={inputClass}
                  placeholder="Aarav Sharma"
                />
              </Field>
            )}

            <Field label="Email Address">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClass}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </Field>

            {mode === 'register' && (
              <Field label="Mobile Number" hint="Optional — used for delivery coordination & WhatsApp updates">
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={inputClass}
                  placeholder="+91 9876543210"
                />
              </Field>
            )}

            <Field
              label="Password"
              hint={mode === 'register' ? 'Minimum 8 characters' : undefined}
            >
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClass} pr-11`}
                  placeholder={mode === 'login' ? 'Enter your password' : 'Create a strong password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-bg-muted hover:text-ink"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>

            <Button type="submit" className="w-full" size="lg" loading={loading}>
              <Lock className="h-4 w-4" />
              <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
            </Button>
          </form>

          {/* Single uncluttered toggle between primary Sign In and secondary Create Account */}
          <div className="mt-6 border-t border-border pt-4 text-center text-xs text-text-secondary">
            {mode === 'login' ? (
              <>
                New to YelloMart?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-bold text-ink underline decoration-brand decoration-2 underline-offset-4 hover:opacity-80"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-bold text-ink underline decoration-brand decoration-2 underline-offset-4 hover:opacity-80"
                >
                  Sign in instead
                </button>
              </>
            )}
          </div>
        </div>
      </div>
      {!mobileRedirect && <AndroidAppCard className="mt-4" />}
    </div>
  );
}
