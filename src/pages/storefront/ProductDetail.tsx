import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Heart,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { computeUnitPrice, formatDate, formatINR } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { ProductCard } from '../../components/storefront/ProductCard.tsx';
import { Button, Field, inputClass, SafeImage } from '../../components/ui/Primitives.tsx';
import type { ProductDetail } from '../../types.ts';

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { addToCart, user, storeConfig, wishlistIds, toggleWishlist, showToast, recordRecentlyViewed } = useApp();

  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Review state
  const [rating, setRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [openAccordion, setOpenAccordion] = useState<string | null>('storage');

  const loadProduct = async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<ProductDetail>(`/api/v1/products/${slug}`);
      setProduct(data);
      setSelectedVariantIdx(0);
      setActiveImageIdx(0);
      setQty(1);
      recordRecentlyViewed(data.slug);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Product not found.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadProduct();
  }, [slug]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-2">
          <div className="aspect-[4/3] animate-pulse rounded-2xl bg-bg-muted" />
          <div className="space-y-4">
            <div className="h-4 w-28 animate-pulse rounded bg-bg-muted" />
            <div className="h-9 w-3/4 animate-pulse rounded bg-bg-muted" />
            <div className="h-24 w-full animate-pulse rounded bg-bg-muted" />
            <div className="h-12 w-1/2 animate-pulse rounded bg-bg-muted" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-ink">Product unavailable</h1>
        <p className="mt-2 text-sm text-text-secondary">{error ?? 'This item could not be found.'}</p>
        <Button className="mt-6" onClick={() => navigate('/catalog')}>
          Back to Catalogue
        </Button>
      </div>
    );
  }

  const galleryImages =
    product.images && product.images.length > 0
      ? product.images
      : product.imageUrl
        ? [{ id: 'primary', url: product.imageUrl, altText: product.name, isPrimary: true }]
        : [];
  const activeImage = galleryImages[activeImageIdx] ?? galleryImages[0];
  const variant = product.variants[selectedVariantIdx] ?? product.variants[0];
  const isWishlisted = wishlistIds.has(product.id);
  const outOfStock = !variant || variant.stockQty === 0;
  const activeUnitPrice = variant ? computeUnitPrice(variant.sellingPricePaise, variant.label) : null;

  // Compute lowest unit-cost variant when >= 2 comparable variants exist
  const variantUnitInfos = product.variants.map((v) => computeUnitPrice(v.sellingPricePaise, v.label));
  let bestValueIdx = -1;
  if (product.variants.length >= 2) {
    const baseUnits = new Set(variantUnitInfos.filter(Boolean).map((u) => u!.baseUnit));
    if (baseUnits.size === 1) {
      let minVal = Infinity;
      variantUnitInfos.forEach((info, i) => {
        if (info && info.pricePerBasePaise < minVal) {
          minVal = info.pricePerBasePaise;
          bestValueIdx = i;
        }
      });
    }
  }

  const handleAdd = async (goCheckout = false) => {
    if (!variant) return;
    setAdding(true);
    const ok = await addToCart(variant.id, qty, { product, variant });
    setAdding(false);
    if (ok && goCheckout) {
      navigate(user ? '/checkout' : '/login?next=/checkout');
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      navigate('/login');
      return;
    }
    setSubmittingReview(true);
    try {
      await apiFetch(`/api/v1/products/${product.id}/reviews`, {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ rating, title: reviewTitle, comment: reviewComment }),
      });
      showToast('Thank you for your review.');
      setReviewTitle('');
      setReviewComment('');
      await loadProduct();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit review.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:px-6 sm:py-8 lg:px-8 lg:pb-12">
      {/* Breadcrumb navigation */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-text-secondary">
        <Link to="/" className="hover:text-ink">Home</Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link to={`/catalog?category=${product.categorySlug}`} className="hover:text-ink">
          {product.categoryName}
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="truncate font-medium text-ink">{product.name}</span>
      </nav>

      <div className="mt-6 grid gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Multi-image Gallery */}
        <div className="lg:col-span-6">
          <div className="relative overflow-hidden rounded-2xl border border-border bg-bg-surface aspect-[4/3]">
            <SafeImage
              src={activeImage?.url ?? product.imageUrl}
              alt={activeImage?.altText ?? product.name}
              fallbackLabel={product.name}
              className="h-full w-full transition-transform duration-300 hover:scale-[1.03]"
            />
            {variant && variant.discountPercent > 0 && (
              <span className="absolute left-0 top-4 rounded-r-lg bg-ink px-3 py-1.5 text-xs font-extrabold text-brand tabular-nums shadow">
                {variant.discountPercent}% OFF
              </span>
            )}
          </div>

          {galleryImages.length > 1 && (
            <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
              {galleryImages.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  className={`h-18 w-24 shrink-0 overflow-hidden rounded-xl border-2 transition-colors ${
                    idx === activeImageIdx ? 'border-ink' : 'border-border hover:border-ink/40'
                  }`}
                >
                  <SafeImage src={img.url} alt={img.altText} className="h-full w-full" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Purchase Module */}
        <div className="lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
            <Link to={`/catalog?category=${product.categorySlug}`} className="font-semibold text-ink hover:underline">
              {product.categoryName}
            </Link>
            {product.avgRating !== null && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-semibold text-ink">
                  <Star className="h-3.5 w-3.5 fill-brand text-brand" />
                  {product.avgRating} ({product.reviews.length})
                </span>
              </>
            )}
          </div>

          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink">{product.name}</h1>
          <p className="mt-3 text-sm leading-relaxed text-text-secondary">{product.description}</p>

          {variant && (
            <>
              <div className="mt-6 flex flex-wrap items-baseline gap-3 tabular-nums">
                <span className="text-3xl font-extrabold text-ink">{formatINR(variant.sellingPricePaise)}</span>
                {variant.mrpPaise > variant.sellingPricePaise && (
                  <>
                    <span className="text-base text-text-secondary line-through">{formatINR(variant.mrpPaise)}</span>
                    <span className="rounded-md bg-success-soft px-2 py-0.5 text-xs font-bold text-success">
                      Save {formatINR(variant.mrpPaise - variant.sellingPricePaise)} ({variant.discountPercent}%)
                    </span>
                  </>
                )}
              </div>
              <p className="mt-1 text-[11px] text-text-secondary">
                Inclusive of all taxes · Verified live store price
                {activeUnitPrice ? ` · ${activeUnitPrice.label}` : ''}
              </p>

              <div className="mt-3 text-xs">
                {outOfStock ? (
                  <span className="font-semibold text-danger">Currently out of stock</span>
                ) : variant.stockQty <= variant.lowStockThreshold ? (
                  <span className="font-semibold text-warning">Low stock — only {variant.stockQty} left</span>
                ) : (
                  <span className="font-semibold text-success">In stock ({variant.stockQty} available)</span>
                )}
                <span className="mx-2 text-border">|</span>
                <span className="font-mono text-text-secondary">SKU: {variant.sku}</span>
              </div>

              {/* Weight / Pack Variants */}
              <div className="mt-6">
                <div className="text-sm font-bold text-ink">Select Pack Size</div>
                <div className="mt-2.5 flex flex-wrap gap-2.5">
                  {product.variants.map((v, idx) => {
                    const u = variantUnitInfos[idx];
                    const isBest = idx === bestValueIdx;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setSelectedVariantIdx(idx);
                          setQty(1);
                        }}
                        className={`relative min-w-[116px] rounded-xl border-2 px-3.5 py-2.5 text-left transition-colors ${
                          idx === selectedVariantIdx
                            ? 'border-ink bg-ink text-white'
                            : 'border-border bg-bg-surface text-ink hover:border-ink/40'
                        }`}
                      >
                        {isBest && (
                          <span className="absolute -top-2.5 right-2 rounded bg-success px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                            Best value
                          </span>
                        )}
                        <div className="text-sm font-bold">{v.label}</div>
                        <div className={`text-xs tabular-nums ${idx === selectedVariantIdx ? 'text-brand' : 'text-text-secondary'}`}>
                          {formatINR(v.sellingPricePaise)}
                          {v.discountPercent > 0 && ` · ${v.discountPercent}% off`}
                        </div>
                        {u && (
                          <div className={`mt-0.5 text-[10px] tabular-nums ${idx === selectedVariantIdx ? 'text-neutral-300' : 'text-text-secondary'}`}>
                            {u.label}
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quantity & Desktop CTAs */}
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <div className="inline-flex h-12 items-center gap-2 rounded-xl border border-border bg-bg-surface px-2">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-bg-muted"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="min-w-[24px] text-center text-sm font-bold tabular-nums">{qty}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    disabled={qty >= variant.stockQty}
                    onClick={() => setQty((q) => Math.min(variant.stockQty, q + 1))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-bg-muted disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <Button
                  size="lg"
                  disabled={outOfStock}
                  loading={adding}
                  onClick={() => handleAdd(false)}
                  className="flex-1 sm:flex-none"
                >
                  <ShoppingBag className="h-4 w-4" />
                  <span>{outOfStock ? 'Out of Stock' : 'Add to Basket'}</span>
                </Button>

                <Button
                  variant="dark"
                  size="lg"
                  disabled={outOfStock}
                  onClick={() => handleAdd(true)}
                >
                  Buy Now
                </Button>

                <button
                  type="button"
                  onClick={() => toggleWishlist(product.id)}
                  aria-label="Toggle wishlist"
                  className="flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-bg-surface hover:bg-bg-muted"
                >
                  <Heart className={`h-5 w-5 ${isWishlisted ? 'fill-ink text-ink' : 'text-ink'}`} />
                </button>
              </div>
            </>
          )}

          {/* Delivery & Freshness Promises */}
          <div className="mt-7 grid grid-cols-1 gap-3 rounded-2xl border border-border bg-bg-page p-4 sm:grid-cols-3">
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              <div className="text-xs">
                <div className="font-bold text-ink">Same-day slots</div>
                <div className="text-text-secondary">7:00 AM – 8:30 PM</div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Truck className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
              <div className="text-xs">
                <div className="font-bold text-ink">Free delivery</div>
                <div className="text-text-secondary tabular-nums">
                  Above {formatINR(storeConfig?.freeDeliveryThresholdPaise ?? 49900)}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
              <div className="text-xs">
                <div className="font-bold text-ink">Easy returns</div>
                <div className="text-text-secondary">24h freshness promise</div>
              </div>
            </div>
          </div>

          {/* Highlights / Benefits */}
          {product.benefits && product.benefits.length > 0 && (
            <div className="mt-6 border-t border-border pt-6">
              <h2 className="text-sm font-bold text-ink">Why we stock this</h2>
              <ul className="mt-3 space-y-2">
                {product.benefits.map((b) => (
                  <li key={b} className="flex items-center gap-2 text-sm text-text-primary">
                    <Check className="h-4 w-4 shrink-0 text-success" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Product Info Accordions */}
          <div className="mt-6 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-bg-surface">
            {[
              {
                id: 'storage',
                title: 'Shelf Life & Storage',
                body:
                  product.categorySlug === 'vegetables' || product.categorySlug === 'fruits'
                    ? 'Best enjoyed within 2–4 days of delivery. Store leafy greens wrapped loosely in a damp cloth in your vegetable crisper; keep fruits away from direct sunlight.'
                    : product.categorySlug === 'dairy'
                      ? 'Refrigerate immediately at 2–4°C upon delivery and consume before the printed use-by date on the pack.'
                      : 'Store in a cool, dry place away from moisture and direct sunlight. Reseal tightly after opening to preserve aroma and freshness.',
              },
              {
                id: 'origin',
                title: 'Sourcing & Quality Check',
                body: 'Selected directly from trusted regional distributors and farms. Every batch is inspected for packaging seal integrity, freshness, and batch expiry before dispatch.',
              },
              {
                id: 'returns',
                title: 'Delivery & 24h Returns',
                body: 'Delivered in your chosen same-day slot between 7:00 AM and 8:30 PM. If an item arrives damaged or below freshness expectations, contact support within 24 hours for a replacement or refund.',
              },
            ].map((acc) => {
              const isOpen = openAccordion === acc.id;
              return (
                <div key={acc.id}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenAccordion(isOpen ? null : acc.id)}
                    className="flex w-full items-center justify-between px-4 py-3.5 text-left text-sm font-bold text-ink hover:bg-bg-page"
                  >
                    <span>{acc.title}</span>
                    <ChevronDown className={`h-4 w-4 text-text-secondary transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                  </button>
                  {isOpen && (
                    <div className="px-4 pb-4 text-xs leading-relaxed text-text-secondary">
                      {acc.body}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex items-center gap-2 text-xs text-text-secondary">
            <ShieldCheck className="h-4 w-4 text-success" />
            <span>Hand-inspected at YelloMart before dispatch. Cash on Delivery available.</span>
          </div>
        </div>
      </div>

      {/* Verified Customer Reviews */}
      <section className="mt-16 border-t border-border pt-10">
        <h2 className="text-xl font-extrabold text-ink">Customer Reviews ({product.reviews.length})</h2>
        {product.canReview && (
          <form onSubmit={submitReview} className="mt-5 max-w-xl space-y-4 rounded-2xl border border-border bg-bg-surface p-5">
            <h3 className="text-sm font-bold text-ink">Write a verified review</h3>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  aria-label={`Rate ${n} stars`}
                  className="p-1"
                >
                  <Star className={`h-5 w-5 ${n <= rating ? 'fill-brand text-brand' : 'text-border'}`} />
                </button>
              ))}
            </div>
            <Field label="Title (optional)">
              <input value={reviewTitle} onChange={(e) => setReviewTitle(e.target.value)} className={inputClass} placeholder="Short summary" />
            </Field>
            <Field label="Review">
              <textarea
                required
                minLength={4}
                rows={3}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                className="w-full rounded-xl border border-border bg-bg-surface p-3 text-sm focus:border-ink focus:outline-none"
                placeholder="Share quality, freshness, or packaging notes…"
              />
            </Field>
            <Button type="submit" loading={submittingReview}>Submit Review</Button>
          </form>
        )}

        {product.reviews.length === 0 ? (
          <p className="mt-3 text-sm text-text-secondary">
            No customer reviews yet. Verified buyers can share a review after delivery.
          </p>
        ) : (
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {product.reviews.map((r) => (
              <div key={r.id} className="rounded-2xl border border-border bg-bg-surface p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {Array.from({ length: r.rating }).map((_, i) => (
                      <Star key={i} className="h-3.5 w-3.5 fill-brand text-brand" />
                    ))}
                  </div>
                  <span className="text-xs text-text-secondary">{formatDate(r.createdAt)}</span>
                </div>
                {r.title && <div className="mt-2 text-sm font-semibold text-ink">{r.title}</div>}
                <p className="mt-1 text-sm text-text-primary">{r.comment}</p>
                <div className="mt-2 text-xs text-text-secondary">{r.reviewerName} · Verified purchaser</div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Related products */}
      {product.related.length > 0 && (
        <section className="mt-16 border-t border-border pt-10">
          <h2 className="text-xl font-extrabold text-ink">More from {product.categoryName}</h2>
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {product.related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Sticky mobile bottom Add-to-Cart bar */}
      {variant && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-border bg-bg-surface px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.06)] lg:hidden">
          <div className="tabular-nums leading-tight">
            <div className="text-xs text-text-secondary">{variant.label}</div>
            <div className="text-base font-extrabold text-ink">{formatINR(variant.sellingPricePaise * qty)}</div>
          </div>
          <Button
            size="md"
            disabled={outOfStock}
            loading={adding}
            onClick={() => handleAdd(false)}
            className="min-w-[150px]"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>{outOfStock ? 'Out of Stock' : 'Add to Basket'}</span>
          </Button>
        </div>
      )}
    </div>
  );
}
