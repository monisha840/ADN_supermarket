import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  PackageCheck,
  Search,
  ShieldCheck,
  ShoppingBasket,
  Tag,
  Truck,
  Wallet,
} from 'lucide-react';
import { motion } from 'motion/react';
import { apiFetch } from '../../lib/api.ts';
import { formatINR } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { ProductCard } from '../../components/storefront/ProductCard.tsx';
import { VoiceSearchButton } from '../../components/storefront/VoiceSearchButton.tsx';
import { SafeImage, SkeletonCard } from '../../components/ui/Primitives.tsx';
import { FaqAccordion } from './InfoPages.tsx';
import type { OrderRecord, ProductSummary } from '../../types.ts';

const GroceryHero3D = lazy(() =>
  import('../../components/storefront/GroceryHero3D.tsx').then((m) => ({ default: m.GroceryHero3D })),
);

const HERO_FALLBACK = '/src/assets/images/hero_grocery_basket_1797961432276.jpg';

const QUICK_SEARCH_TERMS = ['Basmati Rice', 'Paneer', 'Mangoes', 'Chips', 'Turmeric', 'Milk'];

const PROMO_TILES = [
  {
    title: 'Farm Produce',
    subtitle: 'Crisp greens, roots & seasonal fruits',
    cta: 'Shop Produce',
    to: '/catalog?category=vegetables',
    image: '/src/assets/images/prod_green_veggies_1797963353228.jpg',
    bg: 'bg-[#171717] text-white',
  },
  {
    title: 'Snacks & Chilled Drinks',
    subtitle: 'Kettle chips, nuts, juices & cold brew',
    cta: 'Grab Snacks',
    to: '/catalog?category=snacks-beverages',
    image: '/src/assets/images/cat_beverages_drinks_1797963316194.jpg',
    bg: 'bg-[#FEF9C3] text-ink',
  },
  {
    title: 'Home & Cleaning',
    subtitle: 'Eco sprays, pantry jars & dishwash care',
    cta: 'Restock Home',
    to: '/catalog?category=cleaning-products',
    image: '/src/assets/images/cat_cleaning_products_1797963350182.jpg',
    bg: 'bg-[#F5F5F5] text-ink',
  },
];

function ProductShelf({
  title,
  subtitle,
  seeAllTo,
  products,
  loading,
}: {
  title: string;
  subtitle: string;
  seeAllTo: string;
  products: ProductSummary[];
  loading: boolean;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scrollBy = (dir: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  if (!loading && products.length === 0) return null;

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-ink sm:text-2xl">{title}</h2>
          <p className="mt-0.5 text-xs text-text-secondary sm:text-sm">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              onClick={() => scrollBy(-1)}
              aria-label={`Scroll ${title} left`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-bg-surface text-ink hover:bg-bg-muted"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollBy(1)}
              aria-label={`Scroll ${title} right`}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-bg-surface text-ink hover:bg-bg-muted"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <Link
            to={seeAllTo}
            className="text-xs font-bold text-ink underline decoration-brand decoration-2 underline-offset-4 hover:opacity-80 whitespace-nowrap sm:text-sm"
          >
            See all
          </Link>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="no-scrollbar mt-5 flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory"
      >
        {loading
          ? Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="w-[228px] shrink-0 snap-start sm:w-[248px]">
                <SkeletonCard />
              </div>
            ))
          : products.map((p) => (
              <div key={p.id} className="w-[228px] shrink-0 snap-start sm:w-[248px]">
                <ProductCard product={p} />
              </div>
            ))}
      </div>
    </section>
  );
}

export function HomePage() {
  const { user, recentSlugs, storeConfig, categories, activeCoupons, showToast } = useApp();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [allProducts, setAllProducts] = useState<ProductSummary[]>([]);
  const [buyAgainIds, setBuyAgainIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedCoupon, setCopiedCoupon] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<ProductSummary[]>('/api/v1/products?limit=100')
      .then((rows) => {
        if (active) setAllProducts(rows);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load store catalogue.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setBuyAgainIds([]);
      return;
    }
    let active = true;
    apiFetch<OrderRecord[]>('/api/v1/orders', { requireAuth: true })
      .then((orders) => {
        if (!active) return;
        const ids: string[] = [];
        const seen = new Set<string>();
        for (const o of orders) {
          for (const item of o.items ?? []) {
            if (!seen.has(item.productId)) {
              seen.add(item.productId);
              ids.push(item.productId);
            }
          }
        }
        setBuyAgainIds(ids.slice(0, 12));
      })
      .catch(() => {
        if (active) setBuyAgainIds([]);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const topDeals = useMemo(
    () =>
      [...allProducts]
        .filter((p) => p.maxDiscountPercent > 0)
        .sort((a, b) => b.maxDiscountPercent - a.maxDiscountPercent)
        .slice(0, 10),
    [allProducts],
  );

  const produceShelf = useMemo(
    () => allProducts.filter((p) => p.categorySlug === 'vegetables' || p.categorySlug === 'fruits'),
    [allProducts],
  );

  const snacksBevShelf = useMemo(
    () => allProducts.filter((p) => p.categorySlug === 'snacks-beverages'),
    [allProducts],
  );

  const dairyShelf = useMemo(
    () => allProducts.filter((p) => p.categorySlug === 'dairy'),
    [allProducts],
  );

  const pantryShelf = useMemo(
    () =>
      allProducts.filter(
        (p) =>
          p.categorySlug === 'masala-spices' ||
          p.categorySlug === 'rice-grains' ||
          p.categorySlug === 'groceries',
      ),
    [allProducts],
  );

  const homeCareShelf = useMemo(
    () =>
      allProducts.filter(
        (p) =>
          p.categorySlug === 'home-essentials' ||
          p.categorySlug === 'personal-care' ||
          p.categorySlug === 'cleaning-products',
      ),
    [allProducts],
  );

  const buyAgainShelf = useMemo(() => {
    if (buyAgainIds.length === 0) return [];
    const byId = new Map(allProducts.map((p) => [p.id, p]));
    return buyAgainIds.map((id) => byId.get(id)).filter((p): p is ProductSummary => Boolean(p));
  }, [allProducts, buyAgainIds]);

  const recentlyViewedShelf = useMemo(() => {
    if (recentSlugs.length === 0) return [];
    const bySlug = new Map(allProducts.map((p) => [p.slug, p]));
    return recentSlugs.map((slug) => bySlug.get(slug)).filter((p): p is ProductSummary => Boolean(p)).slice(0, 10);
  }, [allProducts, recentSlugs]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    navigate(q ? `/catalog?q=${encodeURIComponent(q)}` : '/catalog');
  };

  const copyCoupon = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCoupon(code);
    showToast(`Copied ${code} — apply it inside Cart or Checkout.`);
    window.setTimeout(() => setCopiedCoupon(null), 1800);
  };

  return (
    <div>
      {/* 1. Zepto/Blinkit-inspired Energetic Hero with Interactive 3D Grocery Basket */}
      <section className="border-b border-border bg-bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-10">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6"
            >
              <div className="inline-flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-1 text-xs font-bold text-ink">
                <Clock className="h-3.5 w-3.5 text-success" />
                <span>Same-day slots · 7:00 AM – 8:30 PM</span>
              </div>

              <h1 className="mt-4 max-w-xl text-balance text-4xl font-extrabold leading-[1.06] tracking-tight text-ink sm:text-5xl lg:text-[52px]">
                Everything in your kitchen, packed fresh &amp; delivered fast.
              </h1>

              <p className="mt-4 max-w-lg text-sm leading-relaxed text-text-secondary sm:text-base">
                Browse <strong className="text-ink tabular-nums">{allProducts.length || 51} stocked essentials</strong> across all 10 supermarket aisles — distinct farm produce, authentic spices, aged rice, chilled dairy, crunchy snacks, beverages, and home care.
              </p>

              {/* Prominent storefront search */}
              <form onSubmit={handleSearch} className="mt-6 flex max-w-lg gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search mangoes, paneer, chips, rice…"
                    aria-label="Search products"
                    className="h-12 w-full rounded-xl border border-border bg-bg-page pl-10 pr-11 text-sm text-ink placeholder:text-text-secondary/80 focus:border-ink focus:bg-bg-surface focus:outline-none"
                  />
                  <div className="absolute right-2 top-1/2 -translate-y-1/2">
                    <VoiceSearchButton
                      onTranscript={(text) => {
                        setSearchQuery(text);
                        navigate(`/catalog?q=${encodeURIComponent(text)}`);
                      }}
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="h-12 shrink-0 rounded-xl bg-brand px-5 text-sm font-bold text-ink transition-colors hover:bg-brand-hover"
                >
                  Search
                </button>
              </form>

              {/* Quick search links */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="mr-1 font-medium text-text-secondary">Popular:</span>
                {QUICK_SEARCH_TERMS.map((term) => (
                  <Link
                    key={term}
                    to={`/catalog?q=${encodeURIComponent(term)}`}
                    className="rounded-lg bg-bg-muted px-2.5 py-1 font-medium text-ink transition-colors hover:bg-brand"
                  >
                    {term}
                  </Link>
                ))}
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-4 text-sm">
                <Link
                  to="/catalog"
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-ink px-5 font-bold text-white transition-colors hover:bg-ink-soft"
                >
                  <span>Shop All Aisles</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/catalog?minDiscount=15"
                  className="font-bold text-ink underline decoration-brand decoration-2 underline-offset-4 hover:opacity-75"
                >
                  Today’s 15%+ Deals
                </Link>
              </div>
            </motion.div>

            {/* Interactive 3D Grocery Basket Composition (lazy-loaded with image fallback) */}
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6"
            >
              <div className="relative h-[340px] w-full overflow-hidden rounded-[22px] border border-border bg-gradient-to-b from-[#FAFAF7] via-[#FFFDF2] to-[#FEF9C3]/70 sm:h-[400px] lg:h-[430px]">
                <Suspense
                  fallback={
                    <img
                      src={HERO_FALLBACK}
                      alt="YelloMart fresh grocery basket"
                      className="h-full w-full object-cover"
                    />
                  }
                >
                  <GroceryHero3D />
                </Suspense>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 2. Zepto/Blinkit 3-Banner Merchandising Strip */}
      <section className="mx-auto max-w-7xl px-4 pt-8 pb-4 sm:px-6 lg:px-8">
        <div className="grid gap-4 md:grid-cols-3">
          {PROMO_TILES.map((tile) => (
            <Link
              key={tile.title}
              to={tile.to}
              className={`group flex min-h-[160px] items-stretch justify-between overflow-hidden rounded-2xl border border-border ${tile.bg} transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md`}
            >
              <div className="flex flex-col justify-between p-5">
                <div>
                  <h2 className="text-lg font-extrabold leading-tight">{tile.title}</h2>
                  <p className="mt-1 text-xs opacity-80">{tile.subtitle}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-bold underline decoration-2 underline-offset-4">
                  {tile.cta}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </div>
              <div className="w-[42%] shrink-0 overflow-hidden">
                <SafeImage
                  src={tile.image}
                  alt={tile.title}
                  className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 3. Shop by Category (Exact 10 Unique-Photo Departments) */}
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
              Shop by Category
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary sm:text-sm">
              All {categories.length || 10} departments with dedicated product assortments and photography.
            </p>
          </div>
          <Link
            to="/catalog"
            className="text-xs font-bold text-ink underline decoration-brand decoration-2 underline-offset-4 hover:opacity-80 whitespace-nowrap sm:text-sm"
          >
            View all
          </Link>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 lg:gap-4">
          {categories.length === 0
            ? Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="h-36 animate-pulse rounded-2xl bg-bg-muted" />
              ))
            : categories.map((cat) => (
                <Link
                  key={cat.id}
                  to={`/catalog?category=${cat.slug}`}
                  className="group overflow-hidden rounded-2xl border border-border bg-bg-surface transition-all duration-200 hover:-translate-y-0.5 hover:border-ink/30 hover:shadow-sm"
                >
                  <div className="aspect-[4/3] overflow-hidden bg-bg-page">
                    <SafeImage
                      src={cat.imageUrl}
                      alt={cat.name}
                      className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                    />
                  </div>
                  <div className="px-3 py-2.5 text-center">
                    <div className="truncate text-[13px] font-bold text-ink">{cat.name}</div>
                    <div className="text-[11px] text-text-secondary tabular-nums">
                      {cat.productCount} {cat.productCount === 1 ? 'item' : 'items'}
                    </div>
                  </div>
                </Link>
              ))}
        </div>
      </section>

      {error && (
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
            {error}
          </div>
        </div>
      )}

      {/* 4. Personalized Quick-Commerce Shelves (only rendered when populated) */}
      {buyAgainShelf.length > 0 && (
        <ProductShelf
          title="Buy Again in 1 Tap"
          subtitle="Items from your previous YelloMart orders, ready to reorder."
          seeAllTo="/account"
          products={buyAgainShelf}
          loading={false}
        />
      )}

      {/* 5. Top Deals & Weekly Discounts */}
      <ProductShelf
        title="Biggest Savings Today"
        subtitle="Real-time discounts computed from MRP and selling prices across all aisles."
        seeAllTo="/catalog?minDiscount=15"
        products={topDeals}
        loading={loading}
      />

      {/* 5. Active Store Coupons Band (fetched live from PostgreSQL!) */}
      {activeCoupons.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="rounded-[22px] bg-ink px-5 py-8 text-white sm:px-8">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
              <div>
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand">
                  <Tag className="h-3.5 w-3.5" />
                  Live Promo Codes
                </p>
                <h2 className="mt-1 text-2xl font-extrabold tracking-tight">Save extra at checkout</h2>
              </div>
              <p className="text-xs text-neutral-400">Copy a code or pick it directly inside your Cart.</p>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {activeCoupons.map((c) => {
                const isCopied = copiedCoupon === c.code;
                return (
                  <div
                    key={c.code}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-4"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-sm font-bold text-brand">{c.code}</div>
                      <div className="mt-0.5 truncate text-sm font-semibold text-white">{c.title}</div>
                      <div className="mt-1 text-[11px] text-neutral-400 tabular-nums">
                        Min order {formatINR(c.minOrderPaise)}
                        {c.maxDiscountPaise ? ` · Up to ${formatINR(c.maxDiscountPaise)} off` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyCoupon(c.code)}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-brand px-3 text-xs font-bold text-ink transition-colors hover:bg-brand-hover"
                    >
                      {isCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {isCopied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* 6. Zepto/Blinkit Aisle-by-Aisle Shelves */}
      <ProductShelf
        title="Fresh Vegetables & Orchard Fruits"
        subtitle="Crisp greens, everyday roots, mangoes, berries, and juicy seasonal picks."
        seeAllTo="/catalog?category=vegetables"
        products={produceShelf}
        loading={loading}
      />

      <ProductShelf
        title="Snacks, Nuts & Chilled Beverages"
        subtitle="Kettle chips, cookies, dry-roasted almonds, cold-pressed juices, and iced filter coffee."
        seeAllTo="/catalog?category=snacks-beverages"
        products={snacksBevShelf}
        loading={loading}
      />

      <ProductShelf
        title="Dairy, Paneer & Daily Breakfast"
        subtitle="Chilled milk, fresh malai paneer, thick curd, cultured butter, and farm eggs."
        seeAllTo="/catalog?category=dairy"
        products={dairyShelf}
        loading={loading}
      />

      <ProductShelf
        title="Masala, Rice & Pantry Staples"
        subtitle="Single-origin spices, aged basmati rice, unpolished dals, cold-pressed oils, and honey."
        seeAllTo="/catalog?category=rice-grains"
        products={pantryShelf}
        loading={loading}
      />

      <ProductShelf
        title="Home, Personal Care & Cleaning"
        subtitle="Glass storage jars, kitchen towels, botanical bath essentials, and plant-based cleaners."
        seeAllTo="/catalog?category=home-essentials"
        products={homeCareShelf}
        loading={loading}
      />

      {recentlyViewedShelf.length > 0 && (
        <ProductShelf
          title="Recently Viewed"
          subtitle="Pick up where you left off across aisles."
          seeAllTo="/catalog"
          products={recentlyViewedShelf}
          loading={false}
        />
      )}

      {/* 7. How It Works & Store Trust Promises */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-[22px] border border-border bg-bg-surface p-6 sm:p-10">
          <div className="max-w-xl">
            <h2 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Built like a modern neighborhood supermarket
            </h2>
            <p className="mt-1.5 text-sm text-text-secondary">
              Quick ordering without sacrificing produce quality, transparent pricing, or local accountability.
            </p>
          </div>

          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: ShoppingBasket,
                step: 'Step 1',
                title: 'Fill your basket effortlessly',
                desc: 'Pick exact pack weights across all 10 aisles — even as a guest before signing in.',
              },
              {
                icon: PackageCheck,
                step: 'Step 2',
                title: 'Hand-inspected & packed fresh',
                desc: 'Store staff verify produce firmness, expiry dates, and seal chilled items separately.',
              },
              {
                icon: Truck,
                step: 'Step 3',
                title: 'Delivered in your time slot',
                desc: `Track every order live from Placed to Delivered. Free above ${formatINR(storeConfig?.freeDeliveryThresholdPaise ?? 49900)}.`,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.step} className="rounded-2xl bg-bg-page p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-ink">
                      <Icon className="h-5 w-5" strokeWidth={2} />
                    </span>
                    <span className="font-mono text-[11px] font-bold uppercase text-text-secondary">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold text-ink">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-text-secondary">{item.desc}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-8 grid grid-cols-2 gap-4 border-t border-border pt-6 lg:grid-cols-4">
            {[
              { icon: Truck, title: 'Same-day local delivery', desc: `Free above ${formatINR(storeConfig?.freeDeliveryThresholdPaise ?? 49900)}` },
              { icon: Clock, title: '4 daily delivery slots', desc: 'Morning to evening windows' },
              { icon: ShieldCheck, title: 'Daily freshness checks', desc: 'Direct-sourced produce & grains' },
              { icon: Wallet, title: 'Cash on Delivery active', desc: 'Online Razorpay ready later' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-2.5">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                  <div>
                    <div className="text-xs font-bold text-ink">{item.title}</div>
                    <div className="text-[11px] text-text-secondary">{item.desc}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 8. Quick Answers FAQ */}
      <section className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight text-ink">Frequently Asked Questions</h2>
            <p className="mt-1 text-sm text-text-secondary">Quick answers about delivery, coupons, and cancellations.</p>
          </div>
          <Link to="/faq" className="text-xs font-bold text-ink underline decoration-brand decoration-2 underline-offset-4 whitespace-nowrap sm:text-sm">
            All FAQs
          </Link>
        </div>
        <FaqAccordion compact />
      </section>
    </div>
  );
}
