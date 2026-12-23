import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flame,
  Gift,
  Percent,
  Search,
  Sparkles,
  Zap,
} from 'lucide-react';
import { formatINR } from '../../lib/format.ts';
import { apiFetch } from '../../lib/api.ts';
import { useApp } from '../../context/AppContext.tsx';
import { VoiceSearchButton } from './VoiceSearchButton.tsx';
import { SafeImage } from '../ui/Primitives.tsx';
import type { ProductSummary } from '../../types.ts';

interface LivePromoBanner {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  couponCode: string | null;
  theme: 'amber' | 'ink' | 'emerald' | 'crimson' | string;
  sortOrder: number;
  isActive: boolean;
}

const GroceryHero3D = lazy(() =>
  import('./GroceryHero3D.tsx').then((m) => ({ default: m.GroceryHero3D })),
);

const QUICK_SEARCH_TERMS = ['Basmati Rice', 'Paneer', 'Mangoes', 'Chips', 'Turmeric', 'Milk'];

function useMidnightCountdown() {
  const [text, setText] = useState('00h 00m 00s');
  useEffect(() => {
    const update = () => {
      const now = new Date();
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);
      const diff = Math.max(0, Math.floor((end.getTime() - now.getTime()) / 1000));
      const h = Math.floor(diff / 3600);
      const m = Math.floor((diff % 3600) / 60);
      const s = diff % 60;
      setText(
        `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`,
      );
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, []);
  return text;
}

export function SlidingPromoHero({ products }: { products: ProductSummary[] }) {
  const { activeCoupons, storeConfig, showToast } = useApp();
  const navigate = useNavigate();
  const countdown = useMidnightCountdown();

  const [activeIdx, setActiveIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [show3DModal, setShow3DModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [liveBanners, setLiveBanners] = useState<LivePromoBanner[]>([]);

  useEffect(() => {
    let active = true;
    apiFetch<LivePromoBanner[]>('/api/v1/banners')
      .then((rows) => {
        if (active && Array.isArray(rows) && rows.length > 0) {
          setLiveBanners(rows);
        }
      })
      .catch(() => {
        // Keep fallback curated slides if banners API is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const topDiscountProduct = useMemo(() => {
    if (products.length === 0) return null;
    return [...products].sort((a, b) => b.maxDiscountPercent - a.maxDiscountPercent)[0];
  }, [products]);

  const stealProducts = useMemo(() => {
    return [...products]
      .filter((p) => p.defaultPricePaise <= 18000 && p.totalStock > 0)
      .sort((a, b) => b.maxDiscountPercent - a.maxDiscountPercent)
      .slice(0, 3);
  }, [products]);

  const primaryCoupon = activeCoupons[0] ?? null;

  const slides = useMemo(() => {
    const defaultSlides = [
      {
        id: 'christmas',
        tabLabel: 'Christmas Offers',
        eyebrow: 'Christmas Offers · Limited Season',
        badgeIcon: Gift,
        title: 'Festive Feast & Holiday Basket Savings',
        subtitle:
          'Stock up on dry fruits, rich cookies, chocolates, chilled juices, spices, and kitchen essentials for holiday hosting — extra savings on every festive aisle.',
        ctaLabel: 'Shop Christmas Picks',
        ctaTo: '/catalog?category=snacks-beverages',
        secondaryLabel: 'Browse All Aisles',
        secondaryTo: '/catalog',
        couponCode: primaryCoupon?.code ?? 'FRESH10',
        themeClass: 'bg-gradient-to-br from-[#064E3B] via-[#0B3B2E] to-[#171717] text-white',
        eyebrowClass: 'bg-brand text-ink',
        isLight: false,
        image: '/src/assets/images/cat_snacks_crunchy_1797963320132.jpg',
        secondaryImage: '/src/assets/images/cat_fruits_basket_1797963330771.jpg',
        tag: 'Holiday Special',
        decor: 'snow' as const,
      },
      {
        id: 'deal-of-day',
        tabLabel: 'Deal of the Day',
        eyebrow: `Deal of the Day · Ends in ${countdown}`,
        badgeIcon: Zap,
        title: topDiscountProduct
          ? `${topDiscountProduct.name} — Up to ${topDiscountProduct.maxDiscountPercent}% OFF`
          : 'Flash Grocery Markdowns Every Morning',
        subtitle:
          'Hand-picked daily price drops refreshed from our live inventory. Grab maximum discounts before tonight’s reset.',
        ctaLabel: topDiscountProduct ? 'Grab Today’s Deal' : 'Explore Daily Deals',
        ctaTo: topDiscountProduct ? `/products/${topDiscountProduct.slug}` : '/catalog?minDiscount=15',
        secondaryLabel: 'See 15%+ Off',
        secondaryTo: '/catalog?minDiscount=15',
        couponCode: activeCoupons[1]?.code ?? null,
        themeClass: 'bg-gradient-to-br from-[#FACC15] via-[#FDE047] to-[#FEF08A] text-ink',
        eyebrowClass: 'bg-ink text-brand',
        isLight: true,
        image: topDiscountProduct?.imageUrl ?? '/src/assets/images/hero_grocery_basket_1797961432276.jpg',
        secondaryImage: '/src/assets/images/prod_green_veggies_1797963353228.jpg',
        tag: 'Live Countdown',
        decor: 'zap' as const,
      },
      {
        id: 'best-offers',
        tabLabel: 'Best Offers',
        eyebrow: 'Best Offers · Live Store Coupons',
        badgeIcon: Percent,
        title: `Free Delivery Above ${formatINR(storeConfig?.freeDeliveryThresholdPaise ?? 49900)} + Extra Coupon Cash`,
        subtitle:
          'Stack MRP discounts with verified checkout promo codes across grains, dairy, masala, produce, and home care.',
        ctaLabel: 'Shop Pantry & Grains',
        ctaTo: '/catalog?category=rice-grains',
        secondaryLabel: 'View Cart Offers',
        secondaryTo: '/cart',
        couponCode: activeCoupons[2]?.code ?? activeCoupons[0]?.code ?? 'SAVE100',
        themeClass: 'bg-gradient-to-br from-[#171717] via-[#262626] to-[#0A0A0A] text-white',
        eyebrowClass: 'bg-brand text-ink',
        isLight: false,
        image: '/src/assets/images/product_rice_grains_1797961434955.jpg',
        secondaryImage: '/src/assets/images/product_dairy_fresh_1797961434382.jpg',
        tag: 'Top Value',
        decor: 'sparkles' as const,
      },
      {
        id: 'steal-deals',
        tabLabel: 'Steal Deals',
        eyebrow: 'Steal Deals · Under ₹180 Picks',
        badgeIcon: Flame,
        title: 'Pocket-Friendly Essentials at Unbeatable Prices',
        subtitle:
          'Everyday snacks, juices, spices, and household staples priced to toss straight into your basket.',
        ctaLabel: 'Shop Under ₹250',
        ctaTo: '/catalog?maxPrice=250',
        secondaryLabel: 'Fresh Produce',
        secondaryTo: '/catalog?category=vegetables',
        couponCode: null,
        themeClass: 'bg-gradient-to-br from-[#9A3412] via-[#7C2D12] to-[#171717] text-white',
        eyebrowClass: 'bg-brand text-ink',
        isLight: false,
        image: stealProducts[0]?.imageUrl ?? '/src/assets/images/cat_beverages_drinks_1797963316194.jpg',
        secondaryImage: stealProducts[1]?.imageUrl ?? '/src/assets/images/prod_cookies_chips_1797963352801.jpg',
        tag: 'Steal Zone',
        decor: 'flame' as const,
      },
    ];

    if (liveBanners.length === 0) return defaultSlides;

    return liveBanners.map((b, idx) => {
      const base = defaultSlides[idx % defaultSlides.length];
      const themeMap: Record<string, { cls: string; eyebrow: string; isLight: boolean; icon: typeof Gift; decor: 'snow' | 'zap' | 'sparkles' | 'flame' }> = {
        emerald: { cls: 'bg-gradient-to-br from-[#064E3B] via-[#0B3B2E] to-[#171717] text-white', eyebrow: 'bg-brand text-ink', isLight: false, icon: Gift, decor: 'snow' },
        amber: { cls: 'bg-gradient-to-br from-[#FACC15] via-[#FDE047] to-[#FEF08A] text-ink', eyebrow: 'bg-ink text-brand', isLight: true, icon: Zap, decor: 'zap' },
        ink: { cls: 'bg-gradient-to-br from-[#171717] via-[#262626] to-[#0A0A0A] text-white', eyebrow: 'bg-brand text-ink', isLight: false, icon: Percent, decor: 'sparkles' },
        crimson: { cls: 'bg-gradient-to-br from-[#9A3412] via-[#7C2D12] to-[#171717] text-white', eyebrow: 'bg-brand text-ink', isLight: false, icon: Flame, decor: 'flame' },
      };
      const style = themeMap[b.theme] ?? themeMap.ink;
      return {
        id: b.id,
        tabLabel: b.badge.length > 20 ? `${b.badge.slice(0, 18)}…` : b.badge,
        eyebrow: style.decor === 'zap' ? `${b.badge} · Ends in ${countdown}` : b.badge,
        badgeIcon: style.icon,
        title: b.title,
        subtitle: b.subtitle,
        ctaLabel: b.ctaLabel || 'Shop Now',
        ctaTo: b.ctaHref || '/catalog',
        secondaryLabel: base.secondaryLabel,
        secondaryTo: base.secondaryTo,
        couponCode: b.couponCode || null,
        themeClass: style.cls,
        eyebrowClass: style.eyebrow,
        isLight: style.isLight,
        image: base.image,
        secondaryImage: base.secondaryImage,
        tag: b.badge.split('·')[0].trim() || base.tag,
        decor: style.decor,
      };
    });
  }, [activeCoupons, countdown, liveBanners, primaryCoupon, stealProducts, storeConfig?.freeDeliveryThresholdPaise, topDiscountProduct]);

  useEffect(() => {
    if (paused || show3DModal) return;
    const timer = window.setInterval(() => {
      setActiveIdx((i) => (i + 1) % slides.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [paused, show3DModal, slides.length]);

  const safeIdx = activeIdx % slides.length;
  const current = slides[safeIdx];
  const BadgeIcon = current.badgeIcon;

  const copyCoupon = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    showToast(`Copied coupon code ${code}`);
    window.setTimeout(() => setCopiedCode(null), 1800);
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    navigate(q ? `/catalog?q=${encodeURIComponent(q)}` : '/catalog');
  };

  return (
    <section className="border-b border-border bg-bg-surface">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {/* Sliding Interactive Promo Banner */}
        <div
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          className="relative overflow-hidden rounded-[26px] border border-border shadow-md"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={{ opacity: 0.4, x: 36 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0.25, x: -36 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className={`relative grid min-h-[340px] items-center gap-6 p-6 sm:min-h-[370px] sm:p-10 lg:grid-cols-12 ${current.themeClass}`}
            >
              {/* Subtle festive floating sparkle / snow accents on Christmas slide */}
              {current.decor === 'snow' && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-40" aria-hidden="true">
                  {Array.from({ length: 14 }).map((_, i) => (
                    <motion.span
                      key={i}
                      initial={{ y: -20, x: `${(i * 7.3) % 100}%`, opacity: 0.3 }}
                      animate={{ y: 420, opacity: [0.2, 0.85, 0.2] }}
                      transition={{
                        duration: 5 + (i % 4) * 1.4,
                        repeat: Infinity,
                        delay: (i % 5) * 0.6,
                        ease: 'linear',
                      }}
                      className="absolute h-2 w-2 rounded-full bg-white/80"
                    />
                  ))}
                </div>
              )}

              {/* Left Copy & CTAs */}
              <div className="relative z-10 lg:col-span-7">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-extrabold uppercase tracking-wide tabular-nums ${current.eyebrowClass}`}
                  >
                    <BadgeIcon className="h-3.5 w-3.5" />
                    {current.eyebrow}
                  </span>
                  {current.couponCode && (
                    <button
                      type="button"
                      onClick={() => copyCoupon(current.couponCode!)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
                        current.isLight
                          ? 'border-ink/30 bg-white/75 text-ink hover:bg-white'
                          : 'border-white/25 bg-white/10 text-brand hover:bg-white/20'
                      }`}
                    >
                      {copiedCode === current.couponCode ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {current.couponCode}
                    </button>
                  )}
                </div>

                <h1 className="mt-4 max-w-2xl text-balance text-3xl font-extrabold leading-[1.08] tracking-tight sm:text-4xl lg:text-[46px]">
                  {current.title}
                </h1>
                <p
                  className={`mt-3 max-w-xl text-sm leading-relaxed sm:text-base ${
                    current.isLight ? 'text-ink/80' : 'text-white/80'
                  }`}
                >
                  {current.subtitle}
                </p>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <Link
                    to={current.ctaTo}
                    className={`inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-extrabold transition-transform hover:-translate-y-0.5 ${
                      current.isLight
                        ? 'bg-ink text-brand hover:bg-ink-soft'
                        : 'bg-brand text-ink hover:bg-brand-hover'
                    }`}
                  >
                    <span>{current.ctaLabel}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    to={current.secondaryTo}
                    className={`inline-flex h-11 items-center rounded-xl border px-4 text-sm font-bold transition-colors ${
                      current.isLight
                        ? 'border-ink/30 bg-white/60 text-ink hover:bg-white'
                        : 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                    }`}
                  >
                    {current.secondaryLabel}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setShow3DModal(true)}
                    className={`inline-flex h-11 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                      current.isLight
                        ? 'border-ink/25 bg-ink/5 text-ink hover:bg-ink/10'
                        : 'border-white/20 bg-black/25 text-white hover:bg-black/40'
                    }`}
                  >
                    <Box className="h-4 w-4" />
                    <span>View 3D Basket</span>
                  </button>
                </div>
              </div>

              {/* Right Animated Layered Product Cards */}
              <div className="relative z-10 flex items-center justify-center lg:col-span-5">
                <div className="relative h-[220px] w-full max-w-[380px] sm:h-[260px]">
                  <motion.div
                    initial={{ rotate: -5, y: 12, opacity: 0 }}
                    animate={{ rotate: -4, y: 0, opacity: 1 }}
                    transition={{ duration: 0.5 }}
                    className="absolute bottom-2 left-0 h-[78%] w-[64%] overflow-hidden rounded-2xl border-2 border-white/60 bg-white shadow-xl"
                  >
                    <SafeImage src={current.secondaryImage} alt={current.tag} className="h-full w-full" />
                  </motion.div>
                  <motion.div
                    initial={{ rotate: 3, y: -12, scale: 0.96, opacity: 0 }}
                    animate={{ rotate: 3, y: [0, -6, 0], scale: 1, opacity: 1 }}
                    transition={{
                      opacity: { duration: 0.4 },
                      scale: { duration: 0.4 },
                      y: { duration: 3.6, repeat: Infinity, ease: 'easeInOut' },
                    }}
                    className="absolute right-0 top-0 h-[84%] w-[68%] overflow-hidden rounded-2xl border-2 border-white bg-white shadow-2xl"
                  >
                    <SafeImage src={current.image} alt={current.title} className="h-full w-full" />
                    <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg bg-ink px-2.5 py-1 text-[11px] font-extrabold text-brand shadow">
                      <Sparkles className="h-3 w-3" />
                      {current.tag}
                    </span>
                  </motion.div>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Left / Right Slide Controls */}
          <button
            type="button"
            aria-label="Previous offer slide"
            onClick={() => setActiveIdx((i) => (i - 1 + slides.length) % slides.length)}
            className="absolute left-3 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-md transition hover:scale-105 hover:bg-white"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Next offer slide"
            onClick={() => setActiveIdx((i) => (i + 1) % slides.length)}
            className="absolute right-3 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-md transition hover:scale-105 hover:bg-white"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          {/* Bottom Animated Slide Progress Tabs */}
          <div className="absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-center justify-center gap-2 bg-gradient-to-t from-black/45 to-transparent px-4 py-3">
            {slides.map((s, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`relative overflow-hidden rounded-full px-3 py-1 text-[11px] font-bold transition-colors ${
                    active ? 'bg-white text-ink shadow-sm' : 'bg-black/40 text-white/85 hover:bg-black/60'
                  }`}
                >
                  <span className="relative z-10">{s.tabLabel}</span>
                  {active && !paused && (
                    <motion.span
                      key={`bar-${safeIdx}`}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 5.5, ease: 'linear' }}
                      style={{ transformOrigin: 'left' }}
                      className="absolute inset-0 bg-brand/35"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Clean Integrated Search & Quick Pills Strip */}
        <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <form onSubmit={handleSearch} className="flex w-full max-w-xl gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search mangoes, paneer, chips, rice…"
                aria-label="Search products"
                className="h-11 w-full rounded-xl border border-border bg-bg-page pl-10 pr-11 text-sm text-ink placeholder:text-text-secondary/80 focus:border-ink focus:bg-bg-surface focus:outline-none"
              />
              <div className="absolute right-1.5 top-1/2 -translate-y-1/2">
                <VoiceSearchButton
                  size="sm"
                  onTranscript={(text) => {
                    setSearchQuery(text);
                    navigate(`/catalog?q=${encodeURIComponent(text)}`);
                  }}
                />
              </div>
            </div>
            <button
              type="submit"
              className="h-11 shrink-0 rounded-xl bg-brand px-5 text-sm font-bold text-ink transition-colors hover:bg-brand-hover"
            >
              Search
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="mr-1 font-semibold text-text-secondary">Trending:</span>
            {QUICK_SEARCH_TERMS.map((term) => (
              <Link
                key={term}
                to={`/catalog?q=${encodeURIComponent(term)}`}
                className="rounded-lg bg-bg-muted px-2.5 py-1.5 font-medium text-ink transition-colors hover:bg-brand"
              >
                {term}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive 3D Grocery Basket Modal */}
      {show3DModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setShow3DModal(false)}
        >
          <div
            className="relative w-full max-w-2xl overflow-hidden rounded-3xl border border-border bg-bg-surface p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-ink">Interactive 3D YelloMart Basket</h2>
                <p className="text-xs text-text-secondary">Drag to spin in 360° and explore our store showcase.</p>
              </div>
              <button
                type="button"
                onClick={() => setShow3DModal(false)}
                className="rounded-xl border border-border px-3 py-1.5 text-xs font-bold text-ink hover:bg-bg-muted"
              >
                Close
              </button>
            </div>
            <div className="h-[360px] w-full overflow-hidden rounded-2xl border border-border bg-gradient-to-b from-[#FAFAF7] via-[#FFFDF2] to-[#FEF9C3]/70">
              <Suspense
                fallback={
                  <img
                    src="/src/assets/images/hero_grocery_basket_1797961432276.jpg"
                    alt="YelloMart grocery basket"
                    className="h-full w-full object-cover"
                  />
                }
              >
                <GroceryHero3D />
              </Suspense>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
