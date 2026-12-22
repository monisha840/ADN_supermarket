import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Minus, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { computeUnitPrice, formatINR } from '../../lib/format.ts';
import { SafeImage } from '../ui/Primitives.tsx';
import type { ProductSummary } from '../../types.ts';

export function ProductCard({ product }: { product: ProductSummary }) {
  const { addToCart, updateCartQty, cart, wishlistIds, toggleWishlist } = useApp();
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [busy, setBusy] = useState(false);

  const variant = product.variants[selectedIdx] ?? product.variants[0];
  if (!variant) return null;

  const cartItem = cart?.items.find((i) => i.variantId === variant.id);
  const isWishlisted = wishlistIds.has(product.id);
  const outOfStock = variant.stockQty === 0;
  const lowStock = variant.stockQty > 0 && variant.stockQty <= variant.lowStockThreshold;
  const unitPrice = computeUnitPrice(variant.sellingPricePaise, variant.label);

  const handleAdd = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    await addToCart(variant.id, 1, { product, variant });
    setBusy(false);
  };

  const handleWishlist = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    await toggleWishlist(product.id);
  };

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-bg-surface transition-all duration-200 hover:-translate-y-0.5 hover:border-ink/25 hover:shadow-md">
      <Link to={`/products/${product.slug}`} className="relative block aspect-[4/3] overflow-hidden bg-bg-page">
        <SafeImage
          src={product.imageUrl}
          alt={product.name}
          fallbackLabel={product.name}
          className="h-full w-full transition-transform duration-300 group-hover:scale-[1.04]"
        />

        {/* Zepto/Blinkit sharp discount callout on top-left corner when discounted */}
        {variant.discountPercent > 0 && (
          <span className="absolute left-0 top-3 rounded-r-lg bg-ink px-2 py-1 text-[11px] font-bold tracking-tight text-brand tabular-nums shadow-sm">
            {variant.discountPercent}% OFF
          </span>
        )}

        <button
          type="button"
          onClick={handleWishlist}
          aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-ink shadow-sm transition-colors hover:bg-brand"
        >
          <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-ink text-ink' : ''}`} strokeWidth={1.8} />
        </button>
      </Link>

      <div className="flex flex-1 flex-col p-3.5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-text-secondary">
          <span className="truncate">{product.categoryName}</span>
          {outOfStock ? (
            <span className="shrink-0 font-semibold text-danger">Out of stock</span>
          ) : lowStock ? (
            <span className="shrink-0 font-semibold text-warning">{variant.stockQty} left</span>
          ) : null}
        </div>

        <Link
          to={`/products/${product.slug}`}
          className="mt-1 line-clamp-2 min-h-[38px] text-[14px] font-bold leading-snug text-ink hover:underline"
        >
          {product.name}
        </Link>

        {/* Compact pack/weight switcher */}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {product.variants.slice(0, 3).map((v, idx) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`rounded-lg border px-2 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                idx === selectedIdx
                  ? 'border-ink bg-ink text-white'
                  : 'border-border bg-bg-page text-text-primary hover:border-ink/40'
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>

        {/* Zepto/Blinkit bold price + crisp ADD / stepper button */}
        <div className="mt-auto flex items-center justify-between gap-2 pt-3.5">
          <div className="flex flex-col tabular-nums leading-tight">
            <span className="text-[15px] font-extrabold text-ink">{formatINR(variant.sellingPricePaise)}</span>
            {variant.mrpPaise > variant.sellingPricePaise && (
              <span className="text-[11px] text-text-secondary line-through">{formatINR(variant.mrpPaise)}</span>
            )}
            {unitPrice && (
              <span className="mt-0.5 text-[10px] font-medium text-text-secondary">{unitPrice.label}</span>
            )}
          </div>

          {cartItem ? (
            <div className="flex h-9 items-center gap-0.5 rounded-xl bg-brand px-1 text-ink shadow-sm">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => updateCartQty(variant.id, cartItem.quantity - 1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-brand-hover"
              >
                {cartItem.quantity === 1 ? <Trash2 className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
              </button>
              <span className="min-w-[20px] text-center text-xs font-extrabold tabular-nums">
                {cartItem.quantity}
              </span>
              <button
                type="button"
                aria-label="Increase quantity"
                disabled={cartItem.quantity >= variant.stockQty}
                onClick={() => updateCartQty(variant.id, cartItem.quantity + 1)}
                className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-brand-hover disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={outOfStock || busy}
              onClick={handleAdd}
              className="inline-flex h-9 min-w-[74px] items-center justify-center rounded-xl border-2 border-brand bg-brand-soft px-3 text-xs font-extrabold uppercase tracking-wide text-ink transition-colors hover:bg-brand disabled:border-border disabled:bg-bg-muted disabled:text-text-secondary"
            >
              {outOfStock ? 'Sold' : busy ? '…' : 'Add'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
