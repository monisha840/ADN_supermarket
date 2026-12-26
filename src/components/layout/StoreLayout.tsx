import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Heart,
  HelpCircle,
  Home,
  LayoutGrid,
  Menu,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useApp } from '../../context/AppContext.tsx';
import { apiFetch } from '../../lib/api.ts';
import { formatINR, pickBestCoupon, realContact } from '../../lib/format.ts';
import { nextDeliveryBadge } from '../../lib/slots.ts';
import { Button, SafeImage } from '../ui/Primitives.tsx';
import { VoiceSearchButton } from '../storefront/VoiceSearchButton.tsx';
import { CartAddOnsCarousel } from '../storefront/CartAddOnsCarousel.tsx';
import { Cart3DIcon, MovableCart3DFab } from '../storefront/Cart3DLogo.tsx';
import { DriverTipSelector } from '../storefront/DriverTipSelector.tsx';
import { OfflineIndicator, PWAInstallButton } from '../storefront/PWAInstallButton.tsx';
import { AndroidDownloadButton, AndroidHeaderLink } from '../storefront/AndroidAppPromo.tsx';
import type { ProductSummary } from '../../types.ts';

export function StoreLayout({ children }: { children: React.ReactNode }) {
  const {
    user,
    isAdmin,
    categories,
    activeCoupons,
    cart,
    isGuestCart,
    cartDrawerOpen,
    setCartDrawerOpen,
    cartBump,
    driverTipRupees,
    wishlistIds,
    addToCart,
    updateCartQty,
    storeConfig,
    showToast,
  } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const deliveryBadge = nextDeliveryBadge(storeConfig?.deliverySlots, new Date());
  const [catMenuOpen, setCatMenuOpen] = useState(false);
  const [promoDismissed, setPromoDismissed] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [headerQuery, setHeaderQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ProductSummary[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterJoined, setNewsletterJoined] = useState(false);
  const [bumpAnim, setBumpAnim] = useState(false);

  const navigate = useNavigate();
  const catMenuRef = useRef<HTMLDivElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  const itemCount = cart?.itemCount ?? 0;
  const cartTotalPaise = cart?.grandTotalPaise ?? 0;
  const primaryCoupon = activeCoupons[0] ?? null;
  const bestDrawerCoupon = cart ? pickBestCoupon(activeCoupons, cart.subtotalSellingPaise) : null;
  const driverTipPaise = driverTipRupees * 100;

  // Cart button subtle bump feedback when adding items
  useEffect(() => {
    if (cartBump === 0) return;
    setBumpAnim(true);
    const t = window.setTimeout(() => setBumpAnim(false), 320);
    return () => window.clearTimeout(t);
  }, [cartBump]);

  // Close popovers on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (catMenuRef.current && !catMenuRef.current.contains(e.target as Node)) {
        setCatMenuOpen(false);
      }
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Debounced live header search
  useEffect(() => {
    const q = headerQuery.trim();
    if (q.length < 2) {
      setSearchResults([]);
      setSearchLoading(false);
      return;
    }
    let active = true;
    setSearchLoading(true);
    const timer = window.setTimeout(() => {
      apiFetch<ProductSummary[]>(`/api/v1/products?q=${encodeURIComponent(q)}&limit=6`)
        .then((rows) => {
          if (active) setSearchResults(rows);
        })
        .catch(() => {
          if (active) setSearchResults([]);
        })
        .finally(() => {
          if (active) setSearchLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [headerQuery]);

  const handleHeaderSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = headerQuery.trim();
    setSearchOpen(false);
    navigate(q ? `/catalog?q=${encodeURIComponent(q)}` : '/catalog');
  };

  const copyTopCoupon = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(true);
    showToast(`Copied coupon code ${code}`);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleNewsletter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.includes('@')) {
      showToast('Please enter a valid email address.', 'error');
      return;
    }
    setNewsletterJoined(true);
    setNewsletterEmail('');
    showToast('Subscribed for weekly YelloMart offers.');
  };

  return (
    <div className="flex min-h-screen flex-col bg-bg-page text-text-primary">
      {/* Dismissible announcement bar with one-click copy coupon */}
      {!promoDismissed && (
        <div className="bg-ink text-white">
          <div className="mx-auto flex min-h-[38px] max-w-7xl items-center justify-between gap-3 px-4 py-1.5 text-xs sm:px-6 lg:px-8">
            <div className="flex flex-1 flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center">
              <span>
                Free local delivery above{' '}
                <strong className="font-semibold text-brand tabular-nums">
                  {formatINR(storeConfig?.freeDeliveryThresholdPaise ?? 49900)}
                </strong>
              </span>
              {primaryCoupon && (
                <>
                  <span className="hidden text-neutral-600 sm:inline">·</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="hidden text-neutral-300 sm:inline">{primaryCoupon.title}</span>
                    <button
                      type="button"
                      onClick={() => copyTopCoupon(primaryCoupon.code)}
                      className="inline-flex min-h-[28px] items-center gap-1 rounded bg-white/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-brand transition-colors hover:bg-white/20"
                    >
                      {copiedCode ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {primaryCoupon.code}
                    </button>
                  </span>
                </>
              )}
            </div>
            <button
              type="button"
              aria-label="Dismiss offer bar"
              onClick={() => setPromoDismissed(true)}
              className="-mr-1.5 shrink-0 rounded-lg p-2 text-neutral-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* High-utility Zepto/Blinkit-inspired Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center gap-2.5 px-4 sm:gap-4 sm:px-6 lg:px-8 xl:gap-5">
          {/* High-contrast Brand Mark (NO yellow text on white) */}
          <Link
            to="/"
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap"
            aria-label="YelloMart home"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-ink shadow-sm">
              <ShoppingBag className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-[19px] font-extrabold tracking-tight text-ink">
                YelloMart
              </span>
              <span className="mt-0.5 hidden text-[10px] font-semibold uppercase tracking-wider text-text-secondary sm:block">
                Fresh Supermarket
              </span>
            </span>
          </Link>

          {/* Delivery Window Anchor (Zepto/Blinkit signature trust element) */}
          <Link
            to="/shipping-policy"
            className="hidden shrink-0 items-center gap-2 rounded-xl border border-border bg-bg-page px-3 py-1.5 transition-colors hover:border-ink/30 2xl:flex"
          >
            <Clock className="h-4 w-4 text-success" strokeWidth={2} />
            <div className="leading-tight">
              <div className="text-[11px] font-bold text-ink">{deliveryBadge.title}</div>
              <div className="text-[10px] text-text-secondary">{deliveryBadge.window}</div>
            </div>
          </Link>

          {/* Explicit Home Link for quick return from any sub-page */}
          <Link
            to="/"
            className="hidden h-10 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-ink transition-colors hover:bg-bg-muted xl:inline-flex whitespace-nowrap"
          >
            <Home className="h-4 w-4" />
            <span>Home</span>
          </Link>

          {/* All 10 Categories Mega-Dropdown */}
          <div ref={catMenuRef} className="relative hidden lg:block">
            <button
              type="button"
              onClick={() => setCatMenuOpen((v) => !v)}
              aria-expanded={catMenuOpen}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-bg-surface px-3.5 text-sm font-semibold text-ink transition-colors hover:bg-bg-muted whitespace-nowrap shrink-0"
            >
              <LayoutGrid className="h-4 w-4" />
              <span>Categories</span>
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${catMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
              {catMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.16 }}
                  className="absolute left-0 top-12 z-50 w-[560px] rounded-2xl border border-border bg-bg-surface p-4 shadow-xl"
                >
                  <div className="mb-3 flex items-center justify-between px-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                      All {categories.length || 10} Supermarket Aisles
                    </span>
                    <Link
                      to="/catalog"
                      onClick={() => setCatMenuOpen(false)}
                      className="text-xs font-semibold text-ink hover:underline"
                    >
                      View all products →
                    </Link>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {categories.map((cat) => (
                      <Link
                        key={cat.id}
                        to={`/catalog?category=${cat.slug}`}
                        onClick={() => setCatMenuOpen(false)}
                        className="flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-bg-muted"
                      >
                        <SafeImage
                          src={cat.imageUrl}
                          alt={cat.name}
                          className="h-10 w-10 shrink-0 rounded-lg bg-bg-page"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-ink">{cat.name}</div>
                          <div className="text-[11px] text-text-secondary tabular-nums">
                            {cat.productCount} {cat.productCount === 1 ? 'item' : 'items'}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Persistent Live Search Bar (desktop/tablet) */}
          <div ref={searchWrapRef} className="relative hidden min-w-0 flex-1 md:block">
            <form onSubmit={handleHeaderSearchSubmit} className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
              <input
                type="search"
                value={headerQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setHeaderQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search 'basmati rice', 'paneer', 'chips', 'shampoo'…"
                aria-label="Search groceries"
                className="h-11 w-full rounded-xl border border-border bg-bg-muted/70 pl-10 pr-11 text-sm text-ink placeholder:text-text-secondary/80 transition-colors focus:border-ink focus:bg-bg-surface focus:outline-none"
              />
              <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                <VoiceSearchButton
                  onTranscript={(text) => {
                    setHeaderQuery(text);
                    setSearchOpen(true);
                  }}
                />
              </div>
            </form>

            {searchOpen && headerQuery.trim().length >= 2 && (
              <div className="absolute left-0 right-0 top-[48px] z-50 overflow-hidden rounded-2xl border border-border bg-bg-surface shadow-xl">
                {searchLoading ? (
                  <div className="px-4 py-4 text-xs text-text-secondary">Searching aisles…</div>
                ) : searchResults.length === 0 ? (
                  <div className="px-4 py-4 text-xs text-text-secondary">
                    No matching products for “{headerQuery.trim()}”. Press Enter to browse all results.
                  </div>
                ) : (
                  <ul className="divide-y divide-border">
                    {searchResults.map((p) => {
                      const def = p.variants[0];
                      const inCart = def ? cart?.items.find((i) => i.variantId === def.id) : undefined;
                      const outOfStock = !def || def.stockQty === 0;
                      return (
                        <li key={p.id} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-bg-page">
                          <Link
                            to={`/products/${p.slug}`}
                            onClick={() => {
                              setSearchOpen(false);
                              setHeaderQuery('');
                            }}
                            className="flex min-w-0 flex-1 items-center gap-3"
                          >
                            <SafeImage
                              src={p.imageUrl}
                              alt={p.name}
                              className="h-11 w-11 shrink-0 rounded-lg bg-bg-muted"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-semibold text-ink">{p.name}</div>
                              <div className="text-[11px] text-text-secondary">
                                {p.categoryName} {def ? `· ${def.label}` : ''}
                              </div>
                            </div>
                          </Link>
                          {def && (
                            <div className="flex shrink-0 items-center gap-2.5">
                              <span className="text-sm font-bold text-ink tabular-nums">
                                {formatINR(def.sellingPricePaise)}
                              </span>
                              {inCart ? (
                                <div className="flex h-8 items-center gap-0.5 rounded-lg bg-brand px-1 text-ink">
                                  <button
                                    type="button"
                                    aria-label={`Decrease ${p.name}`}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      void updateCartQty(def.id, inCart.quantity - 1);
                                    }}
                                    className="flex h-6 w-6 items-center justify-center rounded hover:bg-brand-hover"
                                  >
                                    {inCart.quantity === 1 ? <Trash2 className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
                                  </button>
                                  <span className="min-w-[16px] text-center text-xs font-extrabold tabular-nums">
                                    {inCart.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Increase ${p.name}`}
                                    disabled={inCart.quantity >= def.stockQty}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      void updateCartQty(def.id, inCart.quantity + 1);
                                    }}
                                    className="flex h-6 w-6 items-center justify-center rounded hover:bg-brand-hover disabled:opacity-40"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={outOfStock}
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    void addToCart(def.id, 1, { product: p, variant: def });
                                  }}
                                  className="inline-flex h-8 min-w-[54px] items-center justify-center rounded-lg border border-brand bg-brand-soft px-2.5 text-[11px] font-extrabold uppercase text-ink transition-colors hover:bg-brand disabled:border-border disabled:bg-bg-muted disabled:text-text-secondary"
                                >
                                  {outOfStock ? 'Sold' : 'Add'}
                                </button>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                    <li>
                      <button
                        type="button"
                        onClick={handleHeaderSearchSubmit}
                        className="flex w-full items-center justify-center gap-1.5 bg-bg-page px-4 py-2.5 text-xs font-semibold text-ink hover:bg-bg-muted"
                      >
                        <span>View all results for “{headerQuery.trim()}”</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Right Utility Actions: Wishlist, Account, Admin (if authorized), Live Cart */}
          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            <AndroidHeaderLink />
            {isAdmin && (
              <Link
                to="/admin"
                className="hidden h-10 shrink-0 items-center rounded-xl border border-border px-3 text-xs font-semibold text-ink hover:bg-bg-muted lg:inline-flex whitespace-nowrap"
              >
                Admin
              </Link>
            )}

            <Link
              to={user ? '/account?tab=wishlist' : '/login'}
              aria-label={`Wishlist, ${wishlistIds.size} saved items`}
              className="relative hidden h-10 w-10 items-center justify-center rounded-xl text-ink transition-colors hover:bg-bg-muted sm:inline-flex"
            >
              <Heart className="h-5 w-5" strokeWidth={1.8} />
              {wishlistIds.size > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-ink px-1 text-[10px] font-bold text-white tabular-nums">
                  {wishlistIds.size}
                </span>
              )}
            </Link>

            <Link
              to="/support"
              className="hidden h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-ink transition-colors hover:bg-bg-muted 2xl:inline-flex whitespace-nowrap shrink-0"
            >
              <HelpCircle className="h-4 w-4" />
              <span>Help</span>
            </Link>

            <Link
              to={user ? '/account' : '/login'}
              aria-label={user ? `Account, ${user.fullName}` : 'Login'}
              className="hidden h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-ink transition-colors hover:bg-bg-muted sm:inline-flex whitespace-nowrap shrink-0"
            >
              <User className="h-4 w-4" />
              <span className={user ? 'hidden max-w-[92px] truncate xl:inline' : 'max-w-[92px] truncate'}>
                {user ? user.fullName.split(' ')[0] : 'Login'}
              </span>
            </Link>

            <motion.button
              type="button"
              animate={bumpAnim ? { scale: [1, 1.07, 1] } : { scale: 1 }}
              transition={{ duration: 0.28 }}
              onClick={() => setCartDrawerOpen(true)}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand px-3.5 text-sm font-bold text-ink transition-colors hover:bg-brand-hover whitespace-nowrap shrink-0 sm:px-4"
              aria-label={`Open basket, ${itemCount} items`}
            >
              <Cart3DIcon size={22} rolling={bumpAnim} />
              {itemCount === 0 ? (
                <span>My Cart</span>
              ) : (
                <span className="flex flex-col items-start leading-tight text-left">
                  <span className="text-[10px] font-semibold uppercase tracking-wide tabular-nums">
                    {itemCount} {itemCount === 1 ? 'item' : 'items'}
                  </span>
                  <span className="text-xs font-extrabold tabular-nums">{formatINR(cartTotalPaise)}</span>
                </span>
              )}
            </motion.button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-ink hover:bg-bg-muted md:hidden"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile search row */}
        <div className="border-t border-border/70 px-4 py-2 md:hidden">
          <form onSubmit={handleHeaderSearchSubmit} className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              type="search"
              value={headerQuery}
              onChange={(e) => setHeaderQuery(e.target.value)}
              placeholder="Search groceries, snacks, dairy…"
              aria-label="Search groceries"
              className="h-10 w-full rounded-xl border border-border bg-bg-muted pl-9 pr-10 text-sm text-ink focus:border-ink focus:bg-bg-surface focus:outline-none"
            />
            <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
              <VoiceSearchButton
                size="sm"
                onTranscript={(text) => {
                  setHeaderQuery(text);
                  navigate(`/catalog?q=${encodeURIComponent(text)}`);
                }}
              />
            </div>
          </form>
        </div>

        {/* Mobile navigation drawer */}
        {mobileMenuOpen && (
          <div className="border-t border-border bg-bg-surface px-4 py-4 md:hidden">
            <div className="mb-3 grid grid-cols-2 gap-2 text-xs font-semibold">
              {categories.map((cat) => (
                <Link
                  key={cat.id}
                  to={`/catalog?category=${cat.slug}`}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 rounded-xl bg-bg-page p-2 text-ink"
                >
                  <SafeImage src={cat.imageUrl} alt={cat.name} className="h-8 w-8 shrink-0 rounded-lg" />
                  <span className="truncate">{cat.name}</span>
                </Link>
              ))}
            </div>
            <div className="flex flex-col gap-2 border-t border-border pt-3 text-sm font-medium">
              <Link to="/" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2 py-1 text-ink">
                <Home className="h-4 w-4" />
                Home
              </Link>
              <Link to="/catalog" onClick={() => setMobileMenuOpen(false)} className="py-1 text-ink">
                Shop All Products
              </Link>
              <Link to={user ? '/account' : '/login'} onClick={() => setMobileMenuOpen(false)} className="py-1 text-ink">
                {user ? 'My Account & Orders' : 'Sign In / Create Account'}
              </Link>
              <Link to="/support" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2 py-1 text-ink">
                <HelpCircle className="h-4 w-4" />
                Help, Support &amp; Refunds
              </Link>
              <Link to="/admin" onClick={() => setMobileMenuOpen(false)} className="py-1 text-ink">
                Owner Dashboard
              </Link>
              <Link to="/download" onClick={() => setMobileMenuOpen(false)} className="py-1 font-semibold text-ink">
                Download the Android app
              </Link>
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      {/* Complete 4-Column Storefront Footer */}
      <footer className="mt-16 border-t border-border bg-ink text-neutral-300">
        <div className="mx-auto max-w-7xl px-4 pt-14 pb-28 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-12">
            {/* Brand & Newsletter */}
            <div className="lg:col-span-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-ink">
                  <ShoppingBag className="h-5 w-5" strokeWidth={2.2} />
                </span>
                <span className="text-2xl font-extrabold tracking-tight text-white">YelloMart</span>
              </div>
              <p className="mt-3 max-w-sm text-sm leading-relaxed text-neutral-400">
                Your neighborhood mini supermarket for fresh vegetables, fruits, stone-ground spices, aged grains, dairy, snacks, beverages, and home essentials.
              </p>

              <form onSubmit={handleNewsletter} className="mt-5 max-w-sm">
                <label htmlFor="footer-newsletter" className="block text-xs font-semibold text-white">
                  Get weekly price drops &amp; fresh arrival alerts
                </label>
                {newsletterJoined ? (
                  <p className="mt-2 text-xs font-medium text-brand">Thanks for joining our store updates list.</p>
                ) : (
                  <div className="mt-2 flex gap-2">
                    <input
                      id="footer-newsletter"
                      type="email"
                      value={newsletterEmail}
                      onChange={(e) => setNewsletterEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="h-10 flex-1 rounded-xl border border-neutral-700 bg-neutral-900 px-3 text-xs text-white placeholder:text-neutral-500 focus:border-brand focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="h-10 shrink-0 rounded-xl bg-brand px-4 text-xs font-bold text-ink hover:bg-brand-hover"
                    >
                      Join
                    </button>
                  </div>
                )}
              </form>
            </div>

            {/* All 10 Categories */}
            <div className="lg:col-span-4">
              <h4 className="text-sm font-semibold text-white">Shop All 10 Categories</h4>
              <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-neutral-400">
                {categories.map((cat) => (
                  <li key={cat.id}>
                    <Link to={`/catalog?category=${cat.slug}`} className="transition-colors hover:text-brand">
                      {cat.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            {/* Company & Policies */}
            <div className="lg:col-span-2">
              <h4 className="text-sm font-semibold text-white">Policies &amp; Info</h4>
              <ul className="mt-4 space-y-2 text-xs text-neutral-400">
                <li><Link to="/about" className="hover:text-brand">About Us</Link></li>
                <li><Link to="/support" className="hover:text-brand">Support &amp; Refunds</Link></li>
                <li><Link to="/contact" className="hover:text-brand">Contact Us</Link></li>
                <li><Link to="/faq" className="hover:text-brand">FAQs</Link></li>
                <li><Link to="/shipping-policy" className="hover:text-brand">Shipping &amp; Delivery</Link></li>
                <li><Link to="/refund-policy" className="hover:text-brand">Returns &amp; Refunds</Link></li>
                <li><Link to="/privacy-policy" className="hover:text-brand">Privacy Policy</Link></li>
                <li><Link to="/terms" className="hover:text-brand">Terms &amp; Conditions</Link></li>
              </ul>
            </div>

            {/* Contact & Account */}
            <div className="lg:col-span-2">
              <h4 className="text-sm font-semibold text-white">Store &amp; Account</h4>
              <ul className="mt-4 space-y-2 text-xs text-neutral-400">
                {realContact(storeConfig?.supportPhone) && (
                  <li className="text-neutral-200 tabular-nums">{realContact(storeConfig?.supportPhone)}</li>
                )}
                {realContact(storeConfig?.supportEmail) && (
                  <li className="break-all">{realContact(storeConfig?.supportEmail)}</li>
                )}
                <li><Link to="/support" className="hover:text-brand">Help Center</Link></li>
                <li>Daily · 7:00 AM – 8:30 PM</li>
                <li className="pt-2"><Link to="/account" className="hover:text-brand">Track Orders</Link></li>
                <li><Link to="/cart" className="hover:text-brand">Shopping Basket</Link></li>
                <li><Link to="/admin" className="hover:text-brand">Owner Dashboard</Link></li>
                <li><Link to="/download" className="hover:text-brand">Android App</Link></li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-neutral-800 pt-6 text-xs text-neutral-500 sm:flex-row sm:items-center">
            <span>© {new Date().getFullYear()} YelloMart Supermarket. All rights reserved.</span>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-neutral-400">
              <AndroidDownloadButton dark label="Download for Android" className="px-3 py-1.5 text-[11px]" />
              <PWAInstallButton variant="footer" />
              <span className="rounded-md bg-neutral-800 px-2.5 py-1 text-neutral-200">Cash on Delivery Active</span>
              {storeConfig?.razorpayConfigured && (
                <span className="rounded-md bg-neutral-800 px-2.5 py-1 text-neutral-200">UPI, Cards &amp; Net Banking</span>
              )}
            </div>
          </div>
        </div>
      </footer>

      {/* Slide-over Cart Drawer (supports BOTH guest and signed-in baskets!) */}
      <AnimatePresence>
        {cartDrawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="absolute inset-0 bg-black/45"
              onClick={() => setCartDrawerOpen(false)}
            />
            <motion.aside
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative flex h-full w-full max-w-md flex-col bg-bg-surface shadow-2xl"
              aria-label="Shopping cart drawer"
            >
              <div className="flex items-center justify-between border-b border-border px-5 py-4">
                <div>
                  <h2 className="text-lg font-bold text-ink tabular-nums">
                    Your Basket ({itemCount})
                  </h2>
                  {isGuestCart && itemCount > 0 && (
                    <p className="text-[11px] text-text-secondary">
                      Guest basket — syncs automatically when you sign in.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setCartDrawerOpen(false)}
                  aria-label="Close cart"
                  className="rounded-lg p-1.5 text-text-secondary hover:bg-bg-muted hover:text-ink"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {cart && cart.items.length > 0 && (
                <div className="border-b border-border bg-bg-page px-5 py-3">
                  <p className="text-xs text-text-primary">
                    {cart.amountForFreeDeliveryPaise === 0 ? (
                      <span className="font-semibold text-success">You unlocked free local delivery.</span>
                    ) : (
                      <>
                        Add <strong className="tabular-nums">{formatINR(cart.amountForFreeDeliveryPaise)}</strong> more for free delivery.
                      </>
                    )}
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
                    <div
                      className="h-full bg-success transition-all duration-300"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            ((cart.freeDeliveryThresholdPaise - cart.amountForFreeDeliveryPaise) /
                              Math.max(1, cart.freeDeliveryThresholdPaise)) *
                              100,
                          ),
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              <div className="flex-1 overflow-y-auto px-5 py-4">
                {!cart || cart.items.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <ShoppingBag className="h-10 w-10 text-text-secondary/50" />
                    <p className="mt-3 text-sm font-semibold text-ink">Your basket is empty</p>
                    <p className="mt-1 max-w-xs text-xs text-text-secondary">
                      Browse vegetables, fruits, spices, dairy, snacks, beverages, and more — no login required to start shopping.
                    </p>
                    <Button
                      className="mt-5"
                      onClick={() => {
                        setCartDrawerOpen(false);
                        navigate('/catalog');
                      }}
                    >
                      Explore Aisles
                    </Button>
                  </div>
                ) : (
                  <ul className="divide-y divide-border">
                    {cart.items.map((item) => (
                      <li key={item.variantId} className="flex gap-3 py-4">
                        <SafeImage
                          src={item.imageUrl}
                          alt={item.productName}
                          className="h-16 w-16 shrink-0 rounded-xl bg-bg-muted"
                        />
                        <div className="min-w-0 flex-1">
                          <Link
                            to={`/products/${item.productSlug}`}
                            onClick={() => setCartDrawerOpen(false)}
                            className="block truncate text-sm font-semibold text-ink hover:underline"
                          >
                            {item.productName}
                          </Link>
                          <p className="text-xs text-text-secondary">
                            {item.variantLabel} · {formatINR(item.unitPricePaise)}
                          </p>
                          {item.issue && (
                            <p className="mt-1 text-xs font-medium text-danger">{item.issue}</p>
                          )}
                          <div className="mt-2 flex items-center justify-between">
                            <div className="inline-flex h-8 items-center gap-1 rounded-lg bg-brand px-1 text-ink">
                              <button
                                type="button"
                                aria-label="Decrease quantity"
                                onClick={() => updateCartQty(item.variantId, item.quantity - 1)}
                                className="flex h-6 w-6 items-center justify-center rounded hover:bg-brand-hover"
                              >
                                {item.quantity === 1 ? <Trash2 className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                              </button>
                              <span className="min-w-[18px] text-center text-xs font-bold tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label="Increase quantity"
                                disabled={item.quantity >= item.stockQty}
                                onClick={() => updateCartQty(item.variantId, item.quantity + 1)}
                                className="flex h-6 w-6 items-center justify-center rounded hover:bg-brand-hover disabled:opacity-40"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <span className="text-sm font-bold tabular-nums text-ink">
                              {formatINR(item.lineTotalPaise)}
                            </span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {cart && cart.items.length > 0 && (
                  <div className="mt-4 space-y-3">
                    {bestDrawerCoupon && (!cart.coupon?.valid || bestDrawerCoupon.savingsPaise > cart.couponDiscountPaise) && (
                      <div className="flex items-center justify-between gap-2 rounded-xl border border-success/30 bg-success-soft px-3 py-2.5">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 text-xs font-extrabold text-success">
                            <Sparkles className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">Offer: {bestDrawerCoupon.coupon.code}</span>
                          </div>
                          <div className="text-[11px] font-medium text-ink tabular-nums">
                            Save {formatINR(bestDrawerCoupon.savingsPaise)} in Basket
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setCartDrawerOpen(false);
                            navigate('/cart');
                          }}
                          className="shrink-0 rounded-lg bg-ink px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-ink-soft"
                        >
                          Offers
                        </button>
                      </div>
                    )}
                    <DriverTipSelector compact />
                    <CartAddOnsCarousel compact onNavigate={() => setCartDrawerOpen(false)} />
                  </div>
                )}
              </div>

              {cart && cart.items.length > 0 && (
                <div className="border-t border-border bg-bg-surface p-5">
                  <div className="space-y-1.5 text-sm">
                    <div className="flex justify-between text-text-secondary">
                      <span>Subtotal</span>
                      <span className="tabular-nums">{formatINR(cart.subtotalSellingPaise)}</span>
                    </div>
                    {cart.productDiscountPaise > 0 && (
                      <div className="flex justify-between text-success text-xs font-medium">
                        <span>Total MRP Savings</span>
                        <span className="tabular-nums">-{formatINR(cart.productDiscountPaise)}</span>
                      </div>
                    )}
                    {cart.couponDiscountPaise > 0 && (
                      <div className="flex justify-between text-success">
                        <span>Coupon ({cart.coupon?.code})</span>
                        <span className="tabular-nums">-{formatINR(cart.couponDiscountPaise)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-text-secondary">
                      <span>Delivery</span>
                      <span className="tabular-nums">
                        {cart.deliveryFeePaise === 0 ? 'Free' : formatINR(cart.deliveryFeePaise)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-border pt-2 text-base font-bold text-ink">
                      <span>Grand Total</span>
                      <span className="tabular-nums">{formatINR(cart.grandTotalPaise)}</span>
                    </div>
                    {driverTipPaise > 0 && (
                      <div className="flex justify-between text-xs font-medium text-text-secondary">
                        <span>Driver Tip (paid on delivery)</span>
                        <span className="tabular-nums">+{formatINR(driverTipPaise)}</span>
                      </div>
                    )}
                    {driverTipPaise > 0 && (
                      <div className="flex justify-between text-xs font-extrabold text-ink">
                        <span>Total incl. tip</span>
                        <span className="tabular-nums">{formatINR(cart.grandTotalPaise + driverTipPaise)}</span>
                      </div>
                    )}
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-2.5">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setCartDrawerOpen(false);
                        navigate('/cart');
                      }}
                    >
                      View Basket
                    </Button>
                    <Button
                      disabled={cart.hasIssues}
                      onClick={() => {
                        setCartDrawerOpen(false);
                        navigate(user ? '/checkout' : '/login?next=/checkout');
                      }}
                    >
                      <span>{user ? 'Checkout' : 'Sign in & Pay'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
      <MovableCart3DFab />
      <OfflineIndicator />
    </div>
  );
}
