import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export {
  formatINR,
  computeDiscountPercent,
  paiseToRupees,
  rupeesToPaise,
  computeUnitPrice,
  pickBestCoupon,
} from '../../shared/pricing.ts';

export function formatDate(input: string | Date): string {
  return new Date(input).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(input: string | Date): string {
  return new Date(input).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// Sample/seed contact values that must never be shown to customers as real contact details.
const PLACEHOLDER_CONTACTS = new Set(['+91 98765 43210', 'support@yellomart.local']);

/** Returns the store's real contact value, or null when it is empty or still a sample placeholder. */
export function realContact(value: string | null | undefined): string | null {
  const v = (value ?? '').trim();
  if (!v || PLACEHOLDER_CONTACTS.has(v) || v.endsWith('.local')) return null;
  return v;
}
