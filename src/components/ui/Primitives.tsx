import React from 'react';
import { Package, AlertCircle, CheckCircle2, Info, X, Loader2 } from 'lucide-react';
import { cn } from '../../lib/format.ts';

export function SafeImage({
  src,
  alt,
  className,
  fallbackLabel,
}: {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}) {
  const [errored, setErrored] = React.useState(false);

  if (!src || errored) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-2 bg-bg-muted text-text-secondary',
          className,
        )}
        role="img"
        aria-label={alt}
      >
        <Package className="h-8 w-8 opacity-40" strokeWidth={1.5} />
        {fallbackLabel && <span className="px-3 text-center text-xs">{fallbackLabel}</span>}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setErrored(true)}
      className={cn('object-cover', className)}
    />
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className,
  children,
  disabled,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'dark' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
}) {
  const variants = {
    primary: 'bg-brand text-ink hover:bg-brand-hover font-semibold',
    dark: 'bg-ink text-white hover:bg-ink-soft font-semibold',
    outline: 'bg-bg-surface text-ink border border-border hover:bg-bg-muted font-medium',
    ghost: 'bg-transparent text-text-primary hover:bg-bg-muted font-medium',
    danger: 'bg-danger text-white hover:opacity-90 font-semibold',
  };

  const sizes = {
    sm: 'h-9 px-3.5 text-xs rounded-lg',
    md: 'h-11 px-5 text-sm rounded-xl',
    lg: 'h-12 px-6 text-sm rounded-xl',
  };

  return (
    <button
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Field({
  label,
  error,
  children,
  htmlFor,
  hint,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
  htmlFor?: string;
  hint?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-text-secondary">{hint}</p>}
      {error && (
        <p className="flex items-center gap-1 text-xs text-danger" role="alert">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

export const inputClass =
  'w-full h-11 rounded-xl border border-border bg-bg-surface px-3.5 text-sm text-ink placeholder:text-text-secondary/70 transition-colors focus:border-ink focus:outline-none disabled:bg-bg-muted';

export function SkeletonCard() {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
      <div className="aspect-[4/3] animate-pulse bg-bg-muted" />
      <div className="space-y-3 p-4">
        <div className="h-3 w-20 animate-pulse rounded bg-bg-muted" />
        <div className="h-4 w-3/4 animate-pulse rounded bg-bg-muted" />
        <div className="h-8 w-full animate-pulse rounded-lg bg-bg-muted" />
        <div className="flex justify-between pt-1">
          <div className="h-5 w-16 animate-pulse rounded bg-bg-muted" />
          <div className="h-9 w-20 animate-pulse rounded-lg bg-bg-muted" />
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-bg-surface px-6 py-16 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-bg-muted text-text-secondary">
        <Icon className="h-6 w-6" strokeWidth={1.6} />
      </div>
      <h3 className="text-lg font-semibold text-ink">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-text-secondary">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-2xl bg-bg-surface p-6 shadow-xl" role="dialog" aria-modal="true">
        <h3 className="text-lg font-bold text-ink">{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">{description}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <Button variant="outline" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button variant={destructive ? 'danger' : 'dark'} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export function StatusText({
  tone,
  label,
}: {
  tone: 'success' | 'warning' | 'danger' | 'neutral';
  label: string;
}) {
  const styles = {
    success: 'text-success',
    warning: 'text-warning',
    danger: 'text-danger',
    neutral: 'text-text-secondary',
  };
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'danger' ? AlertCircle : Info;
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap', styles[tone])}>
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export function ToastViewport({
  toasts,
  dismiss,
}: {
  toasts: Array<{ id: string; type: 'success' | 'error' | 'info'; message: string }>;
  dismiss: (id: string) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0">
      {toasts.map((t) => {
        const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' ? AlertCircle : Info;
        const color =
          t.type === 'success'
            ? 'text-brand'
            : t.type === 'error'
              ? 'text-red-400'
              : 'text-neutral-300';
        return (
          <div
            key={t.id}
            className="flex items-center gap-3 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-lg"
            role="status"
          >
            <Icon className={cn('h-4 w-4 shrink-0', color)} />
            <span className="flex-1">{t.message}</span>
            <button
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-neutral-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
