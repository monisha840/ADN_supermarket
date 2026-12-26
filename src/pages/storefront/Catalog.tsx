import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LayoutGrid, Search, SlidersHorizontal, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useApp } from '../../context/AppContext.tsx';
import { ProductCard } from '../../components/storefront/ProductCard.tsx';
import { VoiceSearchButton } from '../../components/storefront/VoiceSearchButton.tsx';
import { Button, EmptyState, SafeImage, SkeletonCard } from '../../components/ui/Primitives.tsx';
import type { ProductSummary } from '../../types.ts';

const AISLE_SUBCATEGORIES: Record<string, Array<{ label: string; keywords: string[] }>> = {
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

export function CatalogPage() {
  const { categories } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const q = searchParams.get('q') ?? '';
  const category = searchParams.get('category') ?? 'all';
  const sort = searchParams.get('sort') ?? 'popular';
  const inStock = searchParams.get('inStock') === 'true';
  const minDiscount = searchParams.get('minDiscount') ?? '';
  const maxPrice = searchParams.get('maxPrice') ?? '';

  const [searchDraft, setSearchDraft] = useState(q);
  const [subCategory, setSubCategory] = useState('All');

  useEffect(() => {
    setSubCategory('All');
  }, [category]);

  useEffect(() => {
    setSearchDraft(q);
  }, [q]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (category && category !== 'all') params.set('category', category);
    if (sort) params.set('sort', sort);
    if (inStock) params.set('inStock', 'true');
    if (minDiscount) params.set('minDiscount', minDiscount);
    if (maxPrice) params.set('maxPrice', maxPrice);

    apiFetch<ProductSummary[]>(`/api/v1/products?${params.toString()}`)
      .then((rows) => {
        if (active) setProducts(rows);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load products.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [q, category, sort, inStock, minDiscount, maxPrice]);

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setSearchParams(next);
  };

  const resetFilters = () => {
    setSearchDraft('');
    setSearchParams({});
  };

  const activeCategoryObj = categories.find((c) => c.slug === category);
  const activeCategoryName = category === 'all' ? 'All Products' : activeCategoryObj?.name ?? 'Catalogue';

  const subCategories = AISLE_SUBCATEGORIES[category] ?? [];

  const displayedProducts = useMemo(() => {
    if (subCategory === 'All' || subCategories.length === 0) return products;
    const def = subCategories.find((s) => s.label === subCategory);
    if (!def) return products;
    return products.filter((p) => {
      const hay = `${p.name} ${p.shortDescription ?? ''} ${p.description ?? ''}`.toLowerCase();
      return def.keywords.some((kw) => hay.includes(kw));
    });
  }, [products, subCategory, subCategories]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      {/* Mobile / Tablet Horizontal Category Scroller */}
      <div className="no-scrollbar mb-4 flex gap-2 overflow-x-auto pb-2 lg:hidden">
        <button
          type="button"
          onClick={() => updateParam('category', null)}
          className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-bold whitespace-nowrap transition-colors ${
            category === 'all' ? 'border-ink bg-ink text-white' : 'border-border bg-bg-surface text-ink'
          }`}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          <span>All</span>
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => updateParam('category', cat.slug)}
            className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border pr-3 pl-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              category === cat.slug ? 'border-ink bg-ink text-white' : 'border-border bg-bg-surface text-ink'
            }`}
          >
            <SafeImage src={cat.imageUrl} alt={cat.name} className="h-7 w-7 rounded-lg" />
            <span>{cat.name}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Zepto/Blinkit Signature Sticky Left Category Rail (Desktop) */}
        <aside className="hidden lg:col-span-3 lg:block xl:col-span-2">
          <div className="sticky top-[88px] overflow-hidden rounded-2xl border border-border bg-bg-surface p-2">
            <div className="px-2.5 pt-2 pb-2 text-[11px] font-bold uppercase tracking-wider text-text-secondary">
              Departments
            </div>
            <ul className="space-y-1">
              <li>
                <button
                  type="button"
                  onClick={() => updateParam('category', null)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs font-bold transition-colors ${
                    category === 'all' ? 'bg-brand text-ink' : 'text-ink hover:bg-bg-muted'
                  }`}
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink text-brand">
                    <LayoutGrid className="h-4 w-4" />
                  </span>
                  <span className="truncate">All Categories</span>
                </button>
              </li>
              {categories.map((cat) => {
                const active = category === cat.slug;
                return (
                  <li key={cat.id}>
                    <button
                      type="button"
                      onClick={() => updateParam('category', cat.slug)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                        active ? 'bg-brand font-bold text-ink' : 'font-medium text-text-primary hover:bg-bg-muted'
                      }`}
                    >
                      <SafeImage src={cat.imageUrl} alt={cat.name} className="h-8 w-8 shrink-0 rounded-lg bg-bg-page" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{cat.name}</div>
                        <div className="text-[10px] text-text-secondary tabular-nums">{cat.productCount} items</div>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        {/* Main Products Grid Area */}
        <div className="lg:col-span-9 xl:col-span-10">
          {/* Category header card */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-bg-surface p-5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              {activeCategoryObj && (
                <SafeImage
                  src={activeCategoryObj.imageUrl}
                  alt={activeCategoryObj.name}
                  className="hidden h-14 w-16 shrink-0 rounded-xl bg-bg-page sm:block"
                />
              )}
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                  {activeCategoryName}
                </h1>
                <p className="mt-0.5 text-xs text-text-secondary tabular-nums sm:text-sm">
                  {loading ? 'Loading products…' : `${displayedProducts.length} ${displayedProducts.length === 1 ? 'product' : 'products'} available`}
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                updateParam('q', searchDraft.trim() || null);
              }}
              className="flex w-full gap-2 sm:max-w-xs"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
                <input
                  type="search"
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                  placeholder="Filter in aisle…"
                  className="h-10 w-full rounded-xl border border-border bg-bg-page pl-9 pr-9 text-xs text-ink focus:border-ink focus:outline-none"
                />
                <div className="absolute right-1 top-1/2 -translate-y-1/2">
                  <VoiceSearchButton
                    size="sm"
                    onTranscript={(text) => {
                      setSearchDraft(text);
                      updateParam('q', text);
                    }}
                  />
                </div>
              </div>
              <Button type="submit" variant="dark" size="sm" className="h-10">
                Go
              </Button>
            </form>
          </div>

          {/* Sub-category chips inside selected aisle */}
          {subCategories.length > 0 && (
            <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSubCategory('All')}
                className={`h-8 shrink-0 rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  subCategory === 'All'
                    ? 'border-ink bg-ink text-white'
                    : 'border-border bg-bg-surface text-ink hover:border-ink/40'
                }`}
              >
                All {activeCategoryName}
              </button>
              {subCategories.map((sub) => (
                <button
                  key={sub.label}
                  type="button"
                  onClick={() => setSubCategory(sub.label)}
                  className={`h-8 shrink-0 rounded-full border px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                    subCategory === sub.label
                      ? 'border-ink bg-ink text-white'
                      : 'border-border bg-bg-surface text-ink hover:border-ink/40'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          )}

          {/* Filters & Sorting Bar */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-bg-surface px-3 text-xs font-semibold text-ink hover:bg-bg-muted md:hidden"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Filters</span>
              </button>

              <div className={`${filtersOpen ? 'flex' : 'hidden'} w-full flex-wrap items-center gap-2 md:flex md:w-auto`}>
                <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-border bg-bg-surface px-3 text-xs font-medium text-ink">
                  <input
                    type="checkbox"
                    checked={inStock}
                    onChange={(e) => updateParam('inStock', e.target.checked ? 'true' : null)}
                    className="accent-ink"
                  />
                  In stock only
                </label>

                <select
                  aria-label="Filter by minimum discount"
                  value={minDiscount}
                  onChange={(e) => updateParam('minDiscount', e.target.value || null)}
                  className="h-9 rounded-xl border border-border bg-bg-surface px-3 text-xs font-medium text-ink focus:border-ink focus:outline-none"
                >
                  <option value="">Any discount</option>
                  <option value="10">10% off or more</option>
                  <option value="15">15% off or more</option>
                  <option value="20">20% off or more</option>
                </select>

                <select
                  aria-label="Filter by maximum price"
                  value={maxPrice}
                  onChange={(e) => updateParam('maxPrice', e.target.value || null)}
                  className="h-9 rounded-xl border border-border bg-bg-surface px-3 text-xs font-medium text-ink focus:border-ink focus:outline-none"
                >
                  <option value="">Any price</option>
                  <option value="100">Under ₹100</option>
                  <option value="250">Under ₹250</option>
                  <option value="500">Under ₹500</option>
                  <option value="1000">Under ₹1,000</option>
                </select>

                {(q || category !== 'all' || inStock || minDiscount || maxPrice) && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex h-9 items-center gap-1 px-2 text-xs font-semibold text-text-secondary hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                    Reset
                  </button>
                )}
              </div>
            </div>

            <select
              aria-label="Sort products"
              value={sort}
              onChange={(e) => updateParam('sort', e.target.value)}
              className="h-9 rounded-xl border border-border bg-bg-surface px-3 text-xs font-semibold text-ink focus:border-ink focus:outline-none"
            >
              <option value="popular">Sort: Popular</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="newest">Sort: Newest</option>
            </select>
          </div>

          {error && (
            <div className="mt-6 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
              {error}
            </div>
          )}

          {/* Product Grid */}
          <div className="mt-5">
            {loading ? (
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 3xl:grid-cols-6">
                {Array.from({ length: 8 }).map((_, i) => <SkeletonCard key={i} />)}
              </div>
            ) : displayedProducts.length === 0 ? (
              <EmptyState
                icon={Search}
                title="No products matched your filters"
                description="Try switching back to All in this aisle or clearing a filter."
                action={
                  <Button
                    onClick={() => {
                      setSubCategory('All');
                      resetFilters();
                    }}
                  >
                    Clear all filters
                  </Button>
                }
              />
            ) : (
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 3xl:grid-cols-6">
                {displayedProducts.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
