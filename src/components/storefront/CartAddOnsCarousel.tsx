import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatINR } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { SafeImage } from '../ui/Primitives.tsx';
import type { ProductSummary } from '../../types.ts';

export function CartAddOnsCarousel({
  compact = false,
  onNavigate,
}: {
  compact?: boolean;
  onNavigate?: () => void;
}) {
  const { cart, addToCart } = useApp();
  const [pool, setPool] = useState<ProductSummary[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<ProductSummary[]>('/api/v1/products?limit=24&sort=popular&inStock=true')
      .then((rows) => {
        if (active) setPool(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const suggestions = useMemo(() => {
    const inCartVariants = new Set((cart?.items ?? []).map((i) => i.variantId));
    return pool
      .filter((p) => {
        const def = p.variants[0];
        return def && def.stockQty > 0 && !inCartVariants.has(def.id);
      })
      .sort((a, b) => a.defaultPricePaise - b.defaultPricePaise)
      .slice(0, 8);
  }, [pool, cart?.items]);

  if (suggestions.length === 0) return null;

  const handleQuickAdd = async (p: ProductSummary) => {
    const def = p.variants[0];
    if (!def) return;
    setBusyId(def.id);
    await addToCart(def.id, 1, { product: p, variant: def });
    setBusyId(null);
  };

  return (
    <div className={compact ? 'mt-5 border-t border-border pt-4' : 'mt-6 rounded-2xl border border-border bg-bg-surface p-5'}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className={compact ? 'text-xs font-bold uppercase tracking-wider text-text-secondary' : 'text-base font-extrabold text-ink'}>
          Forgot something?
        </h3>
        <span className="text-[11px] text-text-secondary">Quick low-ticket staples</span>
      </div>

      <div className="no-scrollbar mt-3 flex gap-2.5 overflow-x-auto pb-1 snap-x">
        {suggestions.map((p) => {
          const def = p.variants[0];
          if (!def) return null;
          return (
            <div
              key={p.id}
              className={`flex shrink-0 snap-start flex-col rounded-xl border border-border bg-bg-page p-2 ${
                compact ? 'w-[126px]' : 'w-[152px]'
              }`}
            >
              <Link
                to={`/products/${p.slug}`}
                onClick={onNavigate}
                className="block aspect-[4/3] overflow-hidden rounded-lg bg-bg-surface"
              >
                <SafeImage src={p.imageUrl} alt={p.name} className="h-full w-full" />
              </Link>
              <Link
                to={`/products/${p.slug}`}
                onClick={onNavigate}
                className="mt-2 line-clamp-2 min-h-[30px] text-[11px] font-semibold leading-tight text-ink hover:underline"
              >
                {p.name}
              </Link>
              <div className="mt-0.5 text-[10px] text-text-secondary">{def.label}</div>
              <div className="mt-auto flex items-center justify-between gap-1 pt-2">
                <span className="text-xs font-extrabold text-ink tabular-nums">
                  {formatINR(def.sellingPricePaise)}
                </span>
                <button
                  type="button"
                  disabled={busyId === def.id}
                  onClick={() => void handleQuickAdd(p)}
                  aria-label={`Add ${p.name}`}
                  className="inline-flex h-6 items-center gap-0.5 rounded-lg border border-brand bg-brand-soft px-2 text-[10px] font-extrabold text-ink transition-colors hover:bg-brand disabled:opacity-50"
                >
                  <Plus className="h-3 w-3" />
                  <span>Add</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
