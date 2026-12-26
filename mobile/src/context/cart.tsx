// Cart, wishlist and shopping preferences. Same behaviour as the website's AppContext:
// - signed out: guest cart kept on the device (AsyncStorage), merged into the server cart on sign-in
//   through POST /api/v1/cart/merge;
// - signed in: server cart (/api/v1/cart), updated optimistically and reconciled with the server's summary.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { api, errorMessage } from '../lib/api';
import type { CartItem, CartSummary, ProductSummary, ProductVariant, StoreConfig } from '../lib/types';
import { useAuth } from './auth';
import { useToast } from '../components/ui/screen';
import { haptic } from '../components/ui';

const GUEST_CART_KEY = 'ym_guest_cart_v1';
const RECENT_KEY = 'ym_recent_slugs_v1';

function buildSummary(items: CartItem[], config: StoreConfig | null, base?: CartSummary | null): CartSummary {
  const freeThreshold = base?.freeDeliveryThresholdPaise ?? config?.freeDeliveryThresholdPaise ?? 49900;
  const baseFee = config?.deliveryFeePaise ?? 4000;
  let itemCount = 0;
  let subtotalMrpPaise = 0;
  let subtotalSellingPaise = 0;
  for (const it of items) {
    itemCount += it.quantity;
    subtotalMrpPaise += it.mrpPaise * it.quantity;
    subtotalSellingPaise += it.unitPricePaise * it.quantity;
  }
  const productDiscountPaise = Math.max(0, subtotalMrpPaise - subtotalSellingPaise);
  const deliveryFeePaise = subtotalSellingPaise === 0 || subtotalSellingPaise >= freeThreshold ? 0 : baseFee;
  const coupon = base?.coupon ?? null;
  const couponDiscountPaise = coupon?.valid ? Math.min(base?.couponDiscountPaise ?? 0, subtotalSellingPaise) : 0;
  return {
    cartId: base?.cartId ?? 'guest',
    items,
    itemCount,
    subtotalMrpPaise,
    subtotalSellingPaise,
    productDiscountPaise,
    coupon,
    couponDiscountPaise,
    deliveryFeePaise,
    freeDeliveryThresholdPaise: freeThreshold,
    amountForFreeDeliveryPaise: Math.max(0, freeThreshold - subtotalSellingPaise),
    grandTotalPaise: Math.max(0, subtotalSellingPaise - couponDiscountPaise) + deliveryFeePaise,
    codEnabled: base?.codEnabled ?? config?.codEnabled ?? true,
    codMaxOrderPaise: base?.codMaxOrderPaise ?? config?.codMaxOrderPaise ?? 1000000,
    hasIssues: items.some((i) => Boolean(i.issue)),
  };
}

function itemFrom(product: ProductSummary, variant: ProductVariant, quantity: number, id?: string): CartItem {
  return {
    id: id ?? `local-${variant.id}`,
    variantId: variant.id,
    productId: product.id,
    productName: product.name,
    productSlug: product.slug,
    categoryName: product.categoryName,
    variantLabel: variant.label,
    sku: variant.sku,
    imageUrl: product.imageUrl,
    quantity,
    mrpPaise: variant.mrpPaise,
    unitPricePaise: variant.sellingPricePaise,
    discountPercent: variant.discountPercent,
    lineTotalPaise: variant.sellingPricePaise * quantity,
    stockQty: variant.stockQty,
    issue: null,
  };
}

type CouponResult = { ok: boolean; message: string };

type CartValue = {
  cart: CartSummary;
  itemCount: number;
  isGuest: boolean;
  /** True once the first cart load (guest storage or server) has finished. */
  ready: boolean;
  /** True while changes are still being saved to the server. */
  syncing: boolean;
  /** Increments on every successful add, for badge animations. */
  bump: number;
  quantityOf: (variantId: string) => number;
  add: (product: ProductSummary, variant: ProductVariant, quantity?: number) => Promise<boolean>;
  setQuantity: (variantId: string, quantity: number) => void;
  remove: (variantId: string) => void;
  applyCoupon: (code: string) => Promise<CouponResult>;
  removeCoupon: () => Promise<void>;
  refresh: () => Promise<void>;
  /** Waits until every pending change has been saved (call before checkout). */
  flush: () => Promise<void>;
  /** Replace the cart with a summary returned by another endpoint (e.g. buy-again). */
  replace: (summary: CartSummary) => void;
  wishlistIds: Set<string>;
  toggleWishlist: (productId: string) => Promise<void>;
  refreshWishlist: () => Promise<void>;
  recentSlugs: string[];
  recordView: (slug: string) => void;
  /** Checkout preferences shared between screens. */
  deliveryDate: string;
  setDeliveryDate: (iso: string) => void;
  slotId: string;
  setSlotId: (id: string) => void;
};

const Ctx = createContext<CartValue | null>(null);

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user, config } = useAuth();
  const toast = useToast();
  const userId = user?.id ?? null;

  const [serverCart, setServerCart] = useState<CartSummary | null>(null);
  const [guestItems, setGuestItems] = useState<CartItem[]>([]);
  // The session the cart was last loaded for ('guest' or a user id); the cart is ready when it matches.
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [bump, setBump] = useState(0);
  const [wishlistIds, setWishlistIds] = useState<Set<string>>(() => new Set());
  const [recentSlugs, setRecentSlugs] = useState<string[]>([]);
  const [deliveryDate, setDeliveryDate] = useState(todayISO);
  const [slotId, setSlotId] = useState('');

  // Server mutation queue: changes run one at a time, in order; the server's summary is applied
  // only once the queue is empty, so quick taps never flicker back to an older state.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const failed = useRef(false);
  const lastServer = useRef<CartSummary | null>(null);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const timerJobs = useRef(new Map<string, () => void>());
  const cartRef = useRef<CartSummary | null>(null);
  const generation = useRef(0);

  const persistGuest = useCallback((items: CartItem[]) => {
    const job = items.length === 0 ? AsyncStorage.removeItem(GUEST_CART_KEY) : AsyncStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
    void job.catch(() => {});
  }, []);

  const loadServerCart = useCallback(async () => {
    const gen = generation.current;
    try {
      const summary = await api<CartSummary>('/api/v1/cart');
      if (gen === generation.current && pending.current === 0) setServerCart(summary);
    } catch {
      // keep what we have; screens show their own error states
    }
  }, []);

  const refreshWishlist = useCallback(async () => {
    try {
      const rows = await api<{ id: string }[]>('/api/v1/account/wishlist');
      setWishlistIds(new Set(rows.map((r) => r.id)));
    } catch {
      // leave as is
    }
  }, []);

  // Recently viewed products (device-local, like the web's session list).
  useEffect(() => {
    void AsyncStorage.getItem(RECENT_KEY)
      .then((raw) => {
        const parsed = raw ? (JSON.parse(raw) as unknown) : [];
        if (Array.isArray(parsed)) setRecentSlugs(parsed.filter((s): s is string => typeof s === 'string').slice(0, 12));
      })
      .catch(() => {});
  }, []);

  // Session changes: load the guest cart, or merge it into the server cart after sign-in.
  useEffect(() => {
    generation.current += 1;
    const gen = generation.current;
    let cancelled = false;
    void (async () => {
      let stored: CartItem[] = [];
      try {
        const raw = await AsyncStorage.getItem(GUEST_CART_KEY);
        const parsed = raw ? (JSON.parse(raw) as unknown) : [];
        stored = Array.isArray(parsed) ? (parsed as CartItem[]) : [];
      } catch {
        stored = [];
      }
      if (cancelled || gen !== generation.current) return;
      if (!userId) {
        setServerCart(null);
        setWishlistIds(new Set());
        setGuestItems(stored);
        setLoadedFor('guest');
        return;
      }
      if (stored.length > 0) {
        try {
          const merged = await api<CartSummary>('/api/v1/cart/merge', {
            method: 'POST',
            body: { items: stored.map((i) => ({ variantId: i.variantId, quantity: i.quantity })) },
          });
          await AsyncStorage.removeItem(GUEST_CART_KEY).catch(() => {});
          if (!cancelled && gen === generation.current) {
            setGuestItems([]);
            setServerCart(merged);
            toast(`Your basket is synced (${merged.itemCount} item${merged.itemCount === 1 ? '' : 's'}).`, 'info');
          }
        } catch {
          // keep the guest items stored for the next attempt
          await loadServerCart();
        }
      } else {
        await loadServerCart();
      }
      await refreshWishlist();
      if (!cancelled && gen === generation.current) setLoadedFor(userId);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, loadServerCart, refreshWishlist, toast]);

  const ready = loadedFor === (userId ?? 'guest');

  const cart = useMemo<CartSummary>(() => {
    if (userId) return serverCart ?? buildSummary([], config);
    return buildSummary(guestItems, config);
  }, [userId, serverCart, guestItems, config]);

  useEffect(() => {
    cartRef.current = cart;
  }, [cart]);

  const enqueue = useCallback(
    (op: () => Promise<CartSummary>) => {
      const gen = generation.current;
      pending.current += 1;
      setSyncing(true);
      const next = queue.current.then(async () => {
        try {
          if (gen !== generation.current) return;
          lastServer.current = await op();
        } catch (err) {
          failed.current = true;
          toast(errorMessage(err, 'Could not update your basket.'), 'error');
        } finally {
          pending.current -= 1;
          if (pending.current === 0 && timers.current.size === 0) {
            if (gen === generation.current) {
              if (failed.current) await loadServerCart();
              else if (lastServer.current) setServerCart(lastServer.current);
            }
            failed.current = false;
            lastServer.current = null;
            setSyncing(false);
          }
        }
      });
      queue.current = next;
      return next;
    },
    [loadServerCart, toast],
  );

  const optimistic = useCallback(
    (mutate: (items: CartItem[]) => CartItem[]) => {
      setServerCart((prev) => {
        const base = prev ?? buildSummary([], config);
        return buildSummary(mutate(base.items), config, base);
      });
    },
    [config],
  );

  const quantityOf = useCallback(
    (variantId: string) => cart.items.find((i) => i.variantId === variantId)?.quantity ?? 0,
    [cart],
  );

  const setQuantity = useCallback(
    (variantId: string, quantity: number) => {
      const current = cartRef.current?.items.find((i) => i.variantId === variantId);
      if (!current) return;
      let qty = Math.max(0, Math.floor(quantity));
      if (qty > current.stockQty) {
        toast(`Only ${current.stockQty} available in stock.`, 'error');
        qty = current.stockQty;
        if (qty === current.quantity) return;
      }
      if (qty > 99) qty = 99;
      haptic.select();

      if (!userId) {
        setGuestItems((prev) => {
          const next =
            qty <= 0
              ? prev.filter((i) => i.variantId !== variantId)
              : prev.map((i) => (i.variantId === variantId ? { ...i, quantity: qty, lineTotalPaise: i.unitPricePaise * qty } : i));
          persistGuest(next);
          return next;
        });
        return;
      }

      optimistic((items) =>
        qty <= 0
          ? items.filter((i) => i.variantId !== variantId)
          : items.map((i) => (i.variantId === variantId ? { ...i, quantity: qty, lineTotalPaise: i.unitPricePaise * qty } : i)),
      );
      // Debounce per item: rapid taps send one request with the final quantity.
      const existing = timers.current.get(variantId);
      if (existing) clearTimeout(existing);
      setSyncing(true);
      const job = () => {
        timers.current.delete(variantId);
        timerJobs.current.delete(variantId);
        void enqueue(() => api<CartSummary>(`/api/v1/cart/items/${variantId}`, { method: 'PATCH', body: { quantity: qty } }));
      };
      timerJobs.current.set(variantId, job);
      timers.current.set(variantId, setTimeout(job, 280));
    },
    [userId, optimistic, enqueue, persistGuest, toast],
  );

  const add = useCallback(
    async (product: ProductSummary, variant: ProductVariant, quantity = 1) => {
      const existing = cartRef.current?.items.find((i) => i.variantId === variant.id);
      if (existing) {
        if (existing.quantity + quantity > variant.stockQty) {
          toast(variant.stockQty === 0 ? 'This item is out of stock.' : `Only ${variant.stockQty} available in stock.`, 'error');
          return false;
        }
        setQuantity(variant.id, existing.quantity + quantity);
        setBump((b) => b + 1);
        return true;
      }
      if (variant.stockQty <= 0 || quantity > variant.stockQty) {
        toast(variant.stockQty <= 0 ? 'This item is out of stock.' : `Only ${variant.stockQty} available in stock.`, 'error');
        return false;
      }
      haptic.medium();
      setBump((b) => b + 1);
      if (!userId) {
        setGuestItems((prev) => {
          const next = [...prev, itemFrom(product, variant, quantity, `guest-${variant.id}`)];
          persistGuest(next);
          return next;
        });
        return true;
      }
      optimistic((items) => [...items, itemFrom(product, variant, quantity)]);
      void enqueue(() => api<CartSummary>('/api/v1/cart/items', { method: 'POST', body: { variantId: variant.id, quantity } }));
      return true;
    },
    [userId, optimistic, enqueue, persistGuest, setQuantity, toast],
  );

  const remove = useCallback((variantId: string) => setQuantity(variantId, 0), [setQuantity]);

  const flush = useCallback(async () => {
    for (const [key, t] of [...timers.current.entries()]) {
      clearTimeout(t);
      const job = timerJobs.current.get(key);
      timers.current.delete(key);
      job?.();
    }
    await queue.current;
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    await flush();
    await loadServerCart();
  }, [userId, flush, loadServerCart]);

  const applyCoupon = useCallback(
    async (raw: string): Promise<CouponResult> => {
      const code = raw.trim().toUpperCase();
      if (!code) return { ok: false, message: 'Enter a coupon code.' };
      if (!userId) {
        await Clipboard.setStringAsync(code).catch(() => {});
        toast(`Copied ${code} — sign in at checkout to apply it.`, 'info');
        return { ok: false, message: 'Sign in to apply coupons.' };
      }
      try {
        await flush();
        const updated = await api<CartSummary>('/api/v1/cart/coupon', { method: 'POST', body: { code } });
        setServerCart(updated);
        haptic.success();
        return { ok: true, message: updated.coupon?.message ?? 'Coupon applied.' };
      } catch (err) {
        haptic.error();
        return { ok: false, message: errorMessage(err, 'Invalid coupon.') };
      }
    },
    [userId, flush, toast],
  );

  const removeCoupon = useCallback(async () => {
    if (!userId) return;
    try {
      const updated = await api<CartSummary>('/api/v1/cart/coupon', { method: 'DELETE' });
      if (updated && Array.isArray(updated.items)) setServerCart(updated);
      else await loadServerCart();
      toast('Coupon removed', 'info');
    } catch (err) {
      toast(errorMessage(err, 'Unable to remove coupon.'), 'error');
    }
  }, [userId, loadServerCart, toast]);

  const replace = useCallback((summary: CartSummary) => {
    if (summary && Array.isArray(summary.items)) setServerCart(summary);
  }, []);

  const toggleWishlist = useCallback(
    async (productId: string) => {
      if (!userId) {
        toast('Sign in to save favourites to your wishlist.', 'info');
        return;
      }
      const has = wishlistIds.has(productId);
      haptic.light();
      setWishlistIds((prev) => {
        const next = new Set(prev);
        if (has) next.delete(productId);
        else next.add(productId);
        return next;
      });
      try {
        await api(`/api/v1/account/wishlist/${productId}`, { method: has ? 'DELETE' : 'POST' });
        toast(has ? 'Removed from wishlist' : 'Saved to wishlist', 'info');
      } catch (err) {
        setWishlistIds((prev) => {
          const next = new Set(prev);
          if (has) next.add(productId);
          else next.delete(productId);
          return next;
        });
        toast(errorMessage(err, 'Unable to update wishlist.'), 'error');
      }
    },
    [userId, wishlistIds, toast],
  );

  const recordView = useCallback((slug: string) => {
    setRecentSlugs((prev) => {
      if (prev[0] === slug) return prev;
      const next = [slug, ...prev.filter((s) => s !== slug)].slice(0, 10);
      void AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const value = useMemo<CartValue>(
    () => ({
      cart,
      itemCount: cart.itemCount,
      isGuest: !userId,
      ready,
      syncing,
      bump,
      quantityOf,
      add,
      setQuantity,
      remove,
      applyCoupon,
      removeCoupon,
      refresh,
      flush,
      replace,
      wishlistIds,
      toggleWishlist,
      refreshWishlist,
      recentSlugs,
      recordView,
      deliveryDate,
      setDeliveryDate,
      slotId,
      setSlotId,
    }),
    [cart, userId, ready, syncing, bump, quantityOf, add, setQuantity, remove, applyCoupon, removeCoupon, refresh, flush, replace, wishlistIds, toggleWishlist, refreshWishlist, recentSlugs, recordView, deliveryDate, slotId],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCart must be used inside CartProvider');
  return v;
}
