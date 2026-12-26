// "Get the YelloMart Android app" promos used across the storefront.
// The APK link comes from storeConfig.androidApkUrl (ANDROID_APK_URL on the server); until it is set,
// every promo points to the /download page.
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { Download, Smartphone, Zap, Bell, ShieldCheck } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';

export function useApkUrl(): string | null {
  const { storeConfig } = useApp();
  return storeConfig?.androidApkUrl ?? null;
}

function AndroidGlyph({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M17.6 9.48l1.84-3.18a.38.38 0 00-.66-.38l-1.86 3.22a11.4 11.4 0 00-9.84 0L5.22 5.92a.38.38 0 10-.66.38L6.4 9.48A10.78 10.78 0 001 18h22a10.78 10.78 0 00-5.4-8.52zM7 15.25a1.25 1.25 0 111.25-1.25A1.25 1.25 0 017 15.25zm10 0A1.25 1.25 0 1118.25 14 1.25 1.25 0 0117 15.25z" />
    </svg>
  );
}

/** Primary download button. Downloads the APK directly when published, otherwise opens /download. */
export function AndroidDownloadButton({ className = '', label = 'Download for Android', dark = false }: { className?: string; label?: string; dark?: boolean }) {
  const apk = useApkUrl();
  const cls = `inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
    dark ? 'bg-white text-ink hover:bg-neutral-200' : 'bg-ink text-white hover:bg-ink-soft'
  } ${className}`;
  if (apk) {
    return (
      <a href={apk} className={cls} rel="noopener" download>
        <AndroidGlyph />
        <span>{label}</span>
      </a>
    );
  }
  return (
    <Link to="/download" className={cls}>
      <AndroidGlyph />
      <span>{label}</span>
    </Link>
  );
}

/** Compact header pill. */
export function AndroidHeaderLink() {
  return (
    <Link
      to="/download"
      className="hidden h-10 w-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border text-xs font-semibold text-ink hover:bg-bg-muted lg:inline-flex whitespace-nowrap 2xl:w-auto 2xl:px-3"
      aria-label="Get the YelloMart Android app"
      title="Get the Android app"
    >
      <Smartphone className="h-4 w-4" />
      <span className="hidden 2xl:inline">Get the app</span>
    </Link>
  );
}

/** Full-width home page band. */
export function AndroidAppBanner() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <div className="relative overflow-hidden rounded-3xl bg-ink px-6 py-8 text-white sm:px-10 sm:py-10">
        <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand/20 blur-2xl" aria-hidden="true" />
        <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-ink">
              <AndroidGlyph className="h-3.5 w-3.5" /> New · Android app
            </span>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">Groceries in a tap with the YelloMart app</h2>
            <p className="mt-2 text-sm text-neutral-300">
              Faster checkout, live order tracking and the same account as the website. Store owners get the full dashboard on the go.
            </p>
            <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-neutral-300">
              <li className="inline-flex items-center gap-1.5"><Zap className="h-3.5 w-3.5 text-brand" /> One-tap reorder</li>
              <li className="inline-flex items-center gap-1.5"><Bell className="h-3.5 w-3.5 text-brand" /> Live tracking</li>
              <li className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-brand" /> Secure UPI &amp; cards</li>
            </ul>
          </div>
          <div className="flex flex-col items-start gap-2">
            <AndroidDownloadButton dark className="px-5 py-3" />
            <Link to="/download" className="text-xs font-medium text-neutral-400 hover:text-white">Install guide &amp; QR code →</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

/** Small card for the login and account pages. */
export function AndroidAppCard({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center gap-3 rounded-2xl border border-border bg-bg-surface p-4 ${className}`}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-ink">
        <Smartphone className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-ink">YelloMart for Android</p>
        <p className="text-xs text-text-secondary">Same account, faster checkout, live tracking.</p>
      </div>
      <AndroidDownloadButton label="Get app" className="shrink-0 px-3 py-2 text-xs" />
    </div>
  );
}

/** Dedicated /download page with QR code and install steps. */
export function DownloadAppPage() {
  const apk = useApkUrl();
  const [qr, setQr] = useState<string | null>(null);
  const target = apk ?? (typeof window !== 'undefined' ? `${window.location.origin}/download` : '');

  useEffect(() => {
    if (!target) return;
    QRCode.toDataURL(target, { margin: 1, width: 360, color: { dark: '#171717', light: '#ffffff' } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [target]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <div className="grid items-center gap-10 md:grid-cols-[1.2fr_1fr]">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1 text-xs font-bold text-ink">
            <AndroidGlyph className="h-3.5 w-3.5" /> Android app
          </span>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">YelloMart in your pocket</h1>
          <p className="mt-3 text-sm leading-relaxed text-text-secondary">
            Shop fresh groceries, pay with UPI, cards or cash on delivery, and follow your order live. Sign in with the same
            email or Google account you use on the website. Store owners can run the whole dashboard from the app too.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <AndroidDownloadButton className="px-5 py-3" />
            {!apk && <span className="text-xs text-text-secondary">The download link will appear here once the app is published.</span>}
          </div>
          <ol className="mt-8 space-y-3 text-sm text-text-primary">
            {[
              'Tap “Download for Android” on your phone (or scan the QR code from a computer).',
              'Open the downloaded file. If asked, allow installs from your browser in Settings.',
              'Open YelloMart and sign in, or tap “Sign in as Admin (demo)” to explore the dashboard.',
            ].map((step, i) => (
              <li key={step} className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-white">{i + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          <p className="mt-6 inline-flex items-center gap-1.5 text-xs text-text-secondary">
            <Download className="h-3.5 w-3.5" /> Android 7.0 or newer · about 60 MB
          </p>
        </div>
        <div className="flex flex-col items-center rounded-3xl border border-border bg-bg-surface p-8 text-center shadow-sm">
          {qr ? <img src={qr} alt="QR code to download the YelloMart Android app" className="h-56 w-56" /> : <div className="h-56 w-56 animate-pulse rounded-2xl bg-bg-muted" />}
          <p className="mt-4 text-sm font-semibold text-ink">Scan with your phone camera</p>
          <p className="mt-1 text-xs text-text-secondary">Opens the download on your Android phone.</p>
        </div>
      </div>
    </div>
  );
}
