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
