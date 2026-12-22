import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../../context/AppContext.tsx';
import { Button, Field, inputClass } from '../../components/ui/Primitives.tsx';

function getSafeNext(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/';
  return raw;
}

export function AuthPage() {
  const { loginWithEmail, registerWithEmail, loginWithGoogle, showToast, cart, isGuestCart } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = getSafeNext(searchParams.get('next'));
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
        showToast('Welcome back!');
      } else {
        await registerWithEmail({ fullName, email, phone, password });
        showToast('Account created successfully.');
      }
      navigate(nextPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setLoading(true);
    setError(null);
    try {
      await loginWithGoogle();
      showToast('Signed in with Google');
      navigate(nextPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in was cancelled.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <div className="rounded-2xl border border-border bg-bg-surface p-7 shadow-sm">
        <div className="text-center">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink">
            {mode === 'login' ? 'Sign in to YelloMart' : 'Create your account'}
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Manage addresses, apply coupons, and track orders in real time.
          </p>
        </div>

        {isGuestCart && cart && cart.itemCount > 0 && (
          <div className="mt-4 rounded-xl bg-brand-soft px-3.5 py-2.5 text-center text-xs font-medium text-ink tabular-nums">
            Your {cart.itemCount} guest basket {cart.itemCount === 1 ? 'item' : 'items'} will sync automatically after sign-in.
          </div>
        )}

        <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-bg-muted p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`h-9 rounded-lg text-sm font-semibold transition-colors ${
              mode === 'login' ? 'bg-bg-surface text-ink shadow-xs' : 'text-text-secondary hover:text-ink'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`h-9 rounded-lg text-sm font-semibold transition-colors ${
              mode === 'register' ? 'bg-bg-surface text-ink shadow-xs' : 'text-text-secondary hover:text-ink'
            }`}
          >
            Register
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-xs text-danger">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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
            />
          </Field>
          {mode === 'register' && (
            <Field label="Mobile Number (for WhatsApp order updates)">
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputClass}
                placeholder="+91 9876543210"
              />
            </Field>
          )}
          <Field label="Password" hint={mode === 'register' ? 'Minimum 8 characters' : undefined}>
            <input
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
              placeholder="••••••••"
            />
          </Field>

          <Button type="submit" className="w-full" size="lg" loading={loading}>
            {mode === 'login' ? 'Sign In' : 'Create Account'}
          </Button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-text-secondary">
          <div className="h-px flex-1 bg-border" />
          <span>or</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        <Button variant="outline" className="w-full" size="lg" disabled={loading} onClick={handleGoogle}>
          Continue with Google
        </Button>
      </div>
    </div>
  );
}
