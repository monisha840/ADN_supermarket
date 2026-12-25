import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { firebaseAuth, signInWithGooglePopup, signOutFirebase } from '../lib/firebase.ts';
import { apiFetch, getMemorySessionToken, setMemorySessionToken } from '../lib/api.ts';
import { ROLE_CODES } from '../../shared/constants.ts';
import type {
  CartItem,
  CartSummary,
  Category,
  ProductSummary,
  ProductVariant,
  PublicCoupon,
  StoreConfig,
  UserProfile,
} from '../types.ts';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

const GUEST_CART_KEY = 'yellomart_guest_cart_v1';
const RECENT_KEY = 'yellomart_recent_slugs_v1';

function readGuestItems(): CartItem[] {
  try {
    const raw = window.sessionStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as CartItem[]) : [];
  } catch {
    return [];
  }
}

function writeGuestItems(items: CartItem[]) {
  try {
    if (items.length === 0) window.sessionStorage.removeItem(GUEST_CART_KEY);
    else window.sessionStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota
  }
}

function readRecentSlugs(): string[] {
  try {
    const raw = window.sessionStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((s): s is string => typeof s === 'string').slice(0, 12) : [];
  } catch {
    return [];
  }
}

function buildGuestSummary(items: CartItem[], storeConfig: StoreConfig | null): CartSummary {
  const freeThreshold = storeConfig?.freeDeliveryThresholdPaise ?? 49900;
  const baseFee = storeConfig?.deliveryFeePaise ?? 4000;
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
  const amountForFreeDeliveryPaise = Math.max(0, freeThreshold - subtotalSellingPaise);

  return {
    cartId: 'guest',
    items,
    itemCount,
    subtotalMrpPaise,
    subtotalSellingPaise,
    productDiscountPaise,
    coupon: null,
    couponDiscountPaise: 0,
    deliveryFeePaise,
    freeDeliveryThresholdPaise: freeThreshold,
    amountForFreeDeliveryPaise,
    grandTotalPaise: subtotalSellingPaise + deliveryFeePaise,
    codEnabled: storeConfig?.codEnabled ?? true,
    codMaxOrderPaise: storeConfig?.codMaxOrderPaise ?? 1000000,
    hasIssues: items.some((i) => Boolean(i.issue)),
  };
}

interface AppContextValue {
  user: UserProfile | null;
  authLoading: boolean;
  isAdmin: boolean;
  storeConfig: StoreConfig | null;
  categories: Category[];
  activeCoupons: PublicCoupon[];
  cart: CartSummary | null;
  isGuestCart: boolean;
  cartDrawerOpen: boolean;
  setCartDrawerOpen: (open: boolean) => void;
  cartBump: number;
  driverTipRupees: number;
  setDriverTipRupees: (amount: number) => void;
  preferredDeliveryDate: string;
  setPreferredDeliveryDate: (iso: string) => void;
  preferredSlotId: string;
  setPreferredSlotId: (id: string) => void;
  wishlistIds: Set<string>;
  recentSlugs: string[];
  recordRecentlyViewed: (slug: string) => void;
  toasts: ToastItem[];
  showToast: (message: string, type?: ToastItem['type']) => void;
  dismissToast: (id: string) => void;
  refreshUser: () => Promise<UserProfile | null>;
  refreshCart: () => Promise<void>;
  refreshWishlist: () => Promise<void>;
  refreshConfig: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<UserProfile>;
  /** Public demo: signs in as the shared demo admin (only when storeConfig.demoLoginEnabled). */
  loginAsDemoAdmin: () => Promise<UserProfile>;
  registerWithEmail: (payload: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
  }) => Promise<UserProfile>;
  loginWithGoogle: () => Promise<UserProfile | null>;
  logout: () => Promise<void>;
  addToCart: (
    variantId: string,
    quantity?: number,
    meta?: { product: ProductSummary; variant: ProductVariant },
  ) => Promise<boolean>;
  updateCartQty: (variantId: string, quantity: number) => Promise<void>;
  toggleWishlist: (productId: string) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [storeConfig, setStoreConfig] = useState<StoreConfig | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCoupons, setActiveCoupons] = useState<PublicCoupon[]>([]);
  const [serverCart, setServerCart] = useState<CartSummary | null>(null);
  const [guestItems, setGuestItems] = useState<CartItem[]>(() => readGuestItems());
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [cartBump, setCartBump] = useState(0);
  const [driverTipRupees, setDriverTipRupees] = useState(0);
  const [preferredDeliveryDate, setPreferredDeliveryDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [preferredSlotId, setPreferredSlotId] = useState('');
  const [wishlistIds, setWishlistIds] = useState<Set<string>>(new Set());
  const [recentSlugs, setRecentSlugs] = useState<string[]>(() => readRecentSlugs());
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, type: ToastItem['type'] = 'success') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const recordRecentlyViewed = useCallback((slug: string) => {
    setRecentSlugs((prev) => {
      const next = [slug, ...prev.filter((s) => s !== slug)].slice(0, 8);
      try {
        window.sessionStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const refreshConfig = useCallback(async () => {
    try {
      const [cfg, cats, coups] = await Promise.all([
        apiFetch<StoreConfig>('/api/v1/store/config'),
        apiFetch<Category[]>('/api/v1/categories'),
        apiFetch<PublicCoupon[]>('/api/v1/coupons/active').catch(() => [] as PublicCoupon[]),
      ]);
      setStoreConfig(cfg);
      setCategories(cats);
      setActiveCoupons(coups);
    } catch {
      // keep existing
    }
  }, []);

  const refreshCart = useCallback(async () => {
    try {
      const summary = await apiFetch<CartSummary>('/api/v1/cart', { requireAuth: true });
      setServerCart(summary);
    } catch {
      setServerCart(null);
    }
  }, []);

  const mergeGuestCartIntoServer = useCallback(async () => {
    const pending = readGuestItems();
    if (pending.length === 0) return;
    try {
      const merged = await apiFetch<CartSummary>('/api/v1/cart/merge', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          items: pending.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        }),
      });
      setGuestItems([]);
      writeGuestItems([]);
      setServerCart(merged);
    } catch {
      // leave guest items intact for retry
    }
  }, []);

  const refreshWishlist = useCallback(async () => {
    try {
      const rows = await apiFetch<Array<{ id: string }>>('/api/v1/account/wishlist', { requireAuth: true });
      setWishlistIds(new Set(rows.map((r) => r.id)));
    } catch {
      setWishlistIds(new Set());
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const profile = await apiFetch<UserProfile>('/api/v1/auth/me', { requireAuth: true });
      setUser(profile);
      await mergeGuestCartIntoServer();
      await Promise.all([refreshCart(), refreshWishlist()]);
      return profile;
    } catch {
      setUser(null);
      setServerCart(null);
      setWishlistIds(new Set());
      return null;
    }
  }, [mergeGuestCartIntoServer, refreshCart, refreshWishlist]);

  useEffect(() => {
    void refreshConfig();
    // Always ask the server: an email/password session lives in an HttpOnly cookie
    // that page scripts cannot see, so a reload must not assume the user is signed out.
    const unsub = onAuthStateChanged(firebaseAuth, async () => {
      await refreshUser();
      setAuthLoading(false);
    });
    return () => unsub();
  }, [refreshConfig, refreshUser]);

  const loginWithEmail = useCallback(
    async (email: string, password: string) => {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setMemorySessionToken(res.token);
      setUser(res.user);
      await mergeGuestCartIntoServer();
      await Promise.all([refreshCart(), refreshWishlist()]);
      return res.user;
    },
    [mergeGuestCartIntoServer, refreshCart, refreshWishlist],
  );

  const loginAsDemoAdmin = useCallback(async () => {
    const res = await apiFetch<{ token: string; user: UserProfile }>('/api/v1/auth/demo-login', { method: 'POST' });
    setMemorySessionToken(res.token);
    setUser(res.user);
    await Promise.all([refreshCart(), refreshWishlist()]);
    return res.user;
  }, [refreshCart, refreshWishlist]);

  const registerWithEmail = useCallback(
    async (payload: { fullName: string; email: string; phone?: string; password: string }) => {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setMemorySessionToken(res.token);
      setUser(res.user);
      await mergeGuestCartIntoServer();
      await Promise.all([refreshCart(), refreshWishlist()]);
      return res.user;
    },
    [mergeGuestCartIntoServer, refreshCart, refreshWishlist],
  );

  const loginWithGoogle = useCallback(async () => {
    setMemorySessionToken(null);
    await signInWithGooglePopup();
    return refreshUser();
  }, [refreshUser]);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setMemorySessionToken(null);
    await signOutFirebase().catch(() => {});
    setUser(null);
    setServerCart(null);
    setWishlistIds(new Set());
    showToast('Signed out successfully.', 'info');
  }, [showToast]);

  const addToCart = useCallback(
    async (
      variantId: string,
      quantity = 1,
      meta?: { product: ProductSummary; variant: ProductVariant },
    ): Promise<boolean> => {
      if (!user) {
        if (!meta) {
          showToast('Please sign in to add this item to your cart.', 'info');
          return false;
        }
        const { product, variant } = meta;
        let blocked = false;
        setGuestItems((prev) => {
          const existing = prev.find((i) => i.variantId === variantId);
          const nextQty = (existing?.quantity ?? 0) + quantity;
          if (nextQty > variant.stockQty) {
            blocked = true;
            return prev;
          }
          const updatedItem: CartItem = {
            id: existing?.id ?? `guest-${variantId}`,
            variantId,
            productId: product.id,
            productName: product.name,
            productSlug: product.slug,
            categoryName: product.categoryName,
            variantLabel: variant.label,
            sku: variant.sku,
            imageUrl: product.imageUrl,
            quantity: nextQty,
            mrpPaise: variant.mrpPaise,
            unitPricePaise: variant.sellingPricePaise,
            discountPercent: variant.discountPercent,
            lineTotalPaise: variant.sellingPricePaise * nextQty,
            stockQty: variant.stockQty,
            issue: null,
          };
          const next = existing
            ? prev.map((i) => (i.variantId === variantId ? updatedItem : i))
            : [...prev, updatedItem];
          writeGuestItems(next);
          return next;
        });
        if (blocked) {
          showToast(`Only ${variant.stockQty} available in stock.`, 'error');
          return false;
        }
        setCartBump((b) => b + 1);
        showToast(`${product.name} added to basket`);
        return true;
      }

      try {
        const updated = await apiFetch<CartSummary>('/api/v1/cart/items', {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify({ variantId, quantity }),
        });
        setServerCart(updated);
        setCartBump((b) => b + 1);
        showToast(meta ? `${meta.product.name} added to basket` : 'Added to basket');
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to add item.', 'error');
        return false;
      }
    },
    [user, showToast],
  );

  const updateCartQty = useCallback(
    async (variantId: string, quantity: number) => {
      if (!user) {
        setGuestItems((prev) => {
          const next =
            quantity <= 0
              ? prev.filter((i) => i.variantId !== variantId)
              : prev.map((i) => {
                  if (i.variantId !== variantId) return i;
                  const clamped = Math.min(i.stockQty, quantity);
                  return { ...i, quantity: clamped, lineTotalPaise: i.unitPricePaise * clamped };
                });
          writeGuestItems(next);
          return next;
        });
        return;
      }
      try {
        const updated = await apiFetch<CartSummary>(`/api/v1/cart/items/${variantId}`, {
          method: 'PATCH',
          requireAuth: true,
          body: JSON.stringify({ quantity }),
        });
        setServerCart(updated);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to update quantity.', 'error');
      }
    },
    [user, showToast],
  );

  const toggleWishlist = useCallback(
    async (productId: string) => {
      if (!user) {
        showToast('Sign in to save favorites to your wishlist.', 'info');
        return;
      }
      const has = wishlistIds.has(productId);
      try {
        await apiFetch(`/api/v1/account/wishlist/${productId}`, {
          method: has ? 'DELETE' : 'POST',
          requireAuth: true,
        });
        setWishlistIds((prev) => {
          const next = new Set(prev);
          if (has) next.delete(productId);
          else next.add(productId);
          return next;
        });
        showToast(has ? 'Removed from wishlist' : 'Saved to wishlist', 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to update wishlist.', 'error');
      }
    },
    [user, wishlistIds, showToast],
  );

  const isAdmin = Boolean(
    user?.roles.some((r) => r === ROLE_CODES.OWNER_ADMIN || r === ROLE_CODES.STAFF_MANAGER),
  );

  const cart = useMemo<CartSummary | null>(() => {
    if (user) return serverCart;
    if (guestItems.length === 0) return buildGuestSummary([], storeConfig);
    return buildGuestSummary(guestItems, storeConfig);
  }, [user, serverCart, guestItems, storeConfig]);

  return (
    <AppContext.Provider
      value={{
        user,
        authLoading,
        isAdmin,
        storeConfig,
        categories,
        activeCoupons,
        cart,
        isGuestCart: !user,
        cartDrawerOpen,
        setCartDrawerOpen,
        cartBump,
        driverTipRupees,
        setDriverTipRupees,
        preferredDeliveryDate,
        setPreferredDeliveryDate,
        preferredSlotId,
        setPreferredSlotId,
        wishlistIds,
        recentSlugs,
        recordRecentlyViewed,
        toasts,
        showToast,
        dismissToast,
        refreshUser,
        refreshCart,
        refreshWishlist,
        refreshConfig,
        loginWithEmail,
        loginAsDemoAdmin,
        registerWithEmail,
        loginWithGoogle,
        logout,
        addToCart,
        updateCartQty,
        toggleWishlist,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
