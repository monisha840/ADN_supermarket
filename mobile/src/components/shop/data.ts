// Shop data helpers: a small stale-while-revalidate query hook, delivery-slot rules (same as the
// website's src/lib/slots.ts), and mapping of website links (banner CTAs) to app routes.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage, ApiError } from '../../lib/api';
import type { DeliverySlot } from '../../lib/types';

// ---------------------------------------------------------------- query hook
const cache = new Map<string, unknown>();

export function invalidate(prefix: string) {
  for (const key of [...cache.keys()]) if (key.startsWith(prefix)) cache.delete(key);
}

export function primeCache<T>(path: string, data: T) {
  cache.set(path, data);
}

export type Query<T> = {
  data: T | undefined;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  offline: boolean;
  refresh: () => Promise<void>;
  /** Silent background refetch (no spinner when data is already shown). */
  reload: () => Promise<void>;
  setData: (updater: T | ((prev: T | undefined) => T)) => void;
};

type QueryState<T> = { key: string | null; data: T | undefined; error: string | null; offline: boolean };

/**
 * Fetches `path` and caches the result in memory, so revisiting a screen paints instantly and
 * refreshes in the background. Pass `null` to skip (e.g. while signed out).
 */
export function useQuery<T>(path: string | null, opts: { auto?: boolean } = {}): Query<T> {
  const { auto = true } = opts;
  const fresh = (key: string | null): QueryState<T> => ({ key, data: key ? (cache.get(key) as T | undefined) : undefined, error: null, offline: false });
  const [state, setState] = useState<QueryState<T>>(() => fresh(path));
  const [refreshing, setRefreshing] = useState(false);
  const pathRef = useRef(path);

  // A new path starts from whatever is cached for it (adjusting state while rendering).
  let current = state;
  if (state.key !== path) {
    current = fresh(path);
    setState(current);
  }

  const run = useCallback(async (p: string) => {
    try {
      const res = await api<T>(p);
      cache.set(p, res);
      setState((prev) => (prev.key === p ? { key: p, data: res, error: null, offline: false } : prev));
    } catch (err) {
      const offline = err instanceof ApiError && (err.code === 'NETWORK' || err.code === 'TIMEOUT');
      setState((prev) => (prev.key === p ? { ...prev, error: errorMessage(err), offline } : prev));
    }
  }, []);

  useEffect(() => {
    pathRef.current = path;
    if (path && auto) void run(path);
  }, [path, auto, run]);

  const refresh = useCallback(async () => {
    const p = pathRef.current;
    if (!p) return;
    setRefreshing(true);
    try {
      await run(p);
    } finally {
      setRefreshing(false);
    }
  }, [run]);

  const reload = useCallback(async () => {
    if (pathRef.current) await run(pathRef.current);
  }, [run]);

  const setData = useCallback((updater: T | ((prev: T | undefined) => T)) => {
    setState((prev) => {
      const next = typeof updater === 'function' ? (updater as (p: T | undefined) => T)(prev.data) : updater;
      if (prev.key) cache.set(prev.key, next);
      return { ...prev, data: next };
    });
  }, []);

  const loading = Boolean(path && auto && current.data === undefined && !current.error);
  return { data: current.data, loading, refreshing, error: current.error, offline: current.offline, refresh, reload, setData };
}

/** Debounced copy of a value. */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// ---------------------------------------------------------------- delivery slots (mirrors web src/lib/slots.ts)
export type SlotState = 'OPEN' | 'CLOSING_SOON' | 'BLOCKED';
export interface EvaluatedSlot {
  slot: DeliverySlot;
  state: SlotState;
  reason: string;
}

export function parseTimeToMinutes(hhmm: string): number {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function localDateISO(date: Date): string {
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

/** Today: blocked from 15 min before the slot ends; "closing soon" once started or within 45 min. */
export function evaluateSlot(slot: DeliverySlot, dateISO: string, now: Date): EvaluatedSlot {
  const start = parseTimeToMinutes(slot.startTime);
  const end = parseTimeToMinutes(slot.endTime);
  const todayISO = localDateISO(now);
  if (dateISO > todayISO) return { slot, state: 'OPEN', reason: 'Available' };
  if (dateISO < todayISO) return { slot, state: 'BLOCKED', reason: 'Past date' };
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (nowMin >= end - 15) return { slot, state: 'BLOCKED', reason: 'Time passed · Closed' };
  if (nowMin >= start) return { slot, state: 'CLOSING_SOON', reason: `Active · closes in ${Math.max(1, end - 15 - nowMin)}m` };
  if (start - nowMin <= 45) return { slot, state: 'CLOSING_SOON', reason: 'Starting soon' };
  return { slot, state: 'OPEN', reason: 'Available' };
}

export interface CalendarDay {
  iso: string;
  label: string;
  dayNum: number;
  monthShort: string;
  status: 'ALL_OPEN' | 'LIMITED' | 'FULL';
  openCount: number;
  totalCount: number;
}

export function buildCalendar(slots: DeliverySlot[], now: Date, days = 7): CalendarDay[] {
  const out: CalendarDay[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const iso = localDateISO(d);
    const evaluated = slots.map((s) => evaluateSlot(s, iso, now));
    const openCount = evaluated.filter((e) => e.state !== 'BLOCKED').length;
    const totalCount = slots.length;
    let status: CalendarDay['status'] = 'ALL_OPEN';
    if (totalCount > 0 && openCount === 0) status = 'FULL';
    else if (openCount < totalCount || evaluated.some((e) => e.state === 'CLOSING_SOON')) status = 'LIMITED';
    out.push({
      iso,
      label: i === 0 ? 'Today' : i === 1 ? 'Tmrw' : d.toLocaleDateString('en-IN', { weekday: 'short' }),
      dayNum: d.getDate(),
      monthShort: d.toLocaleDateString('en-IN', { month: 'short' }),
      status,
      openCount,
      totalCount,
    });
  }
  return out;
}

export function activeSlots(slots: DeliverySlot[] | undefined): DeliverySlot[] {
  return (slots ?? [])
    .filter((s) => s.isActive !== false)
    .sort((a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime));
}

/** Header badge: same-day while a slot today is still bookable, otherwise next-day (web nextDeliveryBadge). */
export function nextDeliveryBadge(slots: DeliverySlot[] | undefined, now: Date): { title: string; window: string; sameDay: boolean } {
  const active = activeSlots(slots);
  if (active.length === 0) return { title: 'Same-day delivery', window: '7:00 AM – 8:30 PM', sameDay: true };
  const windowText = (s: DeliverySlot) => s.label.split('·')[1]?.trim() || `${s.startTime} – ${s.endTime}`;
  const todayISO = localDateISO(now);
  const today = active.find((s) => evaluateSlot(s, todayISO, now).state !== 'BLOCKED');
  if (today) return { title: 'Same-day delivery', window: windowText(today), sameDay: true };
  return { title: 'Next-day delivery', window: `Tomorrow · ${windowText(active[0])}`, sameDay: false };
}

export function slotName(label: string): string {
  return label.split('·')[0]?.trim() || label;
}
export function slotWindow(label: string): string {
  return label.split('·')[1]?.trim() || '';
}

// ---------------------------------------------------------------- website links → app routes
/** Maps a website path (e.g. a banner's ctaHref "/catalog?category=dairy") to an app route. */
export function appHrefFromWeb(href: string | null | undefined): string {
  if (!href) return '/catalog';
  if (/^https?:\/\//.test(href)) return '/catalog';
  const [pathname, query = ''] = href.split('?');
  const p = pathname.replace(/\/+$/, '') || '/';
  if (p === '/catalog' || p === '/products') return query ? `/catalog?${query}` : '/catalog';
  const product = p.match(/^\/products\/([^/]+)$/);
  if (product) return `/product/${product[1]}`;
  if (p === '/cart') return '/cart';
  if (p === '/checkout') return '/checkout';
  if (p === '/account' || p === '/orders') return '/account';
  if (p === '/support') return '/support';
  if (['/about', '/contact', '/faq', '/shipping', '/refunds', '/privacy', '/terms'].includes(p)) return `/info${p}`;
  return '/catalog';
}

// ---------------------------------------------------------------- shared shapes not in lib/types
export interface PromoBanner {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  couponCode: string | null;
  theme: string;
  endsAt?: string | null;
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  topic: string;
  orderNumber: string | null;
  resolution: string | null;
  description: string;
  createdAt: string;
  status: string;
  type?: string;
  adminNote?: string | null;
}

export const QUICK_SEARCH_TERMS = ['Basmati Rice', 'Paneer', 'Mangoes', 'Chips', 'Turmeric', 'Milk'];

/** Keyword sub-aisles per category, same as the website catalogue. */
export const AISLE_SUBCATEGORIES: Record<string, { label: string; keywords: string[] }[]> = {
  'snacks-beverages': [
    { label: 'Chips & Cookies', keywords: ['chip', 'cookie', 'biscuit', 'crisp', 'puff', 'namkeen', 'snack', 'wafer'] },
    { label: 'Nuts & Dry Fruits', keywords: ['almond', 'cashew', 'nut', 'walnut', 'raisin', 'peanut', 'mix'] },
    { label: 'Juices & Soda', keywords: ['juice', 'soda', 'cola', 'drink', 'sparkling', 'lemonade', 'mango', 'water'] },
    { label: 'Coffee & Tea', keywords: ['coffee', 'tea', 'brew', 'chai', 'matcha'] },
  ],
  vegetables: [
    { label: 'Greens & Herbs', keywords: ['spinach', 'coriander', 'mint', 'leaf', 'green', 'kale', 'broccoli', 'beans', 'okra', 'palak'] },
    { label: 'Roots & Everyday', keywords: ['potato', 'onion', 'tomato', 'carrot', 'garlic', 'ginger', 'beet', 'radish'] },
  ],
  fruits: [
    { label: 'Seasonal & Tropical', keywords: ['mango', 'papaya', 'pineapple', 'watermelon', 'kiwi', 'dragon', 'guava'] },
    { label: 'Daily Fruits', keywords: ['apple', 'banana', 'orange', 'grape', 'berry', 'pomegranate', 'pear'] },
  ],
  'masala-spices': [
    { label: 'Ground Powders', keywords: ['powder', 'turmeric', 'chilli', 'coriander', 'masala', 'cumin', 'garam'] },
    { label: 'Whole Spices', keywords: ['whole', 'cardamom', 'clove', 'cinnamon', 'pepper', 'seed', 'jeera', 'bay', 'star'] },
  ],
  'rice-grains': [
    { label: 'Rice & Grains', keywords: ['rice', 'basmati', 'sona', 'millet', 'quinoa', 'oats', 'poha', 'rava', 'atta', 'flour'] },
    { label: 'Dals & Beans', keywords: ['dal', 'lentil', 'gram', 'rajma', 'chana', 'bean', 'moong', 'toor', 'urad', 'pulse'] },
  ],
  dairy: [
    { label: 'Milk & Curd', keywords: ['milk', 'curd', 'yogurt', 'dahi', 'lassi', 'buttermilk'] },
    { label: 'Paneer, Butter & Eggs', keywords: ['paneer', 'butter', 'cheese', 'ghee', 'cream', 'egg'] },
  ],
  'cleaning-products': [
    { label: 'Kitchen & Dishwash', keywords: ['dish', 'kitchen', 'scrubber', 'sponge', 'degreaser', 'utensil'] },
    { label: 'Floor & Laundry', keywords: ['floor', 'detergent', 'laundry', 'liquid', 'glass', 'surface', 'spray', 'toilet'] },
  ],
  'personal-care': [
    { label: 'Bath & Body', keywords: ['soap', 'body', 'wash', 'lotion', 'hand', 'sanitizer'] },
    { label: 'Hair & Oral', keywords: ['shampoo', 'conditioner', 'hair', 'oil', 'tooth', 'paste', 'brush'] },
  ],
  groceries: [
    { label: 'Oils & Condiments', keywords: ['oil', 'ghee', 'vinegar', 'sauce', 'pickle', 'honey', 'jam'] },
    { label: 'Pasta & Instant', keywords: ['pasta', 'noodle', 'soup', 'oats', 'sugar', 'salt', 'jaggery'] },
  ],
  'home-essentials': [
    { label: 'Storage & Containers', keywords: ['jar', 'container', 'bottle', 'bag', 'wrap', 'foil', 'box'] },
    { label: 'Kitchen & Paper', keywords: ['towel', 'tissue', 'napkin', 'plate', 'cup', 'candle', 'match', 'battery'] },
  ],
};

/** Store contact values the seed data uses as placeholders; never show them as real. */
const PLACEHOLDER_CONTACTS = new Set(['+91 98765 43210', 'support@yellomart.local']);
export function realContact(value: string | null | undefined): string | null {
  const v = (value ?? '').trim();
  if (!v || PLACEHOLDER_CONTACTS.has(v) || v.endsWith('.local')) return null;
  return v;
}
