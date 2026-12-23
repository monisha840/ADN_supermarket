import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Copy, HelpCircle, Minus, Plus, ShoppingBag, Sparkles, Tag, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { apiFetch } from '../../lib/api.ts';
import { formatINR, pickBestCoupon } from '../../lib/format.ts';
import { CartAddOnsCarousel } from '../../components/storefront/CartAddOnsCarousel.tsx';
import { DeliverySlotCalendar } from '../../components/storefront/DeliverySlotCalendar.tsx';
import { DriverTipSelector } from '../../components/storefront/DriverTipSelector.tsx';
import { Button, EmptyState, SafeImage } from '../../components/ui/Primitives.tsx';
import type { CartSummary } from '../../types.ts';

export function CartPage() {
  const {
    user,
    cart,
    isGuestCart,
    activeCoupons,
    storeConfig,
    driverTipRupees,
    preferredDeliveryDate,
    setPreferredDeliveryDate,
    preferredSlotId,
    setPreferredSlotId,
    updateCartQty,
    refreshCart,
    showToast,
  } = useApp();
  const navigate = useNavigate();
  const [couponInput, setCouponInput] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponFeedback, setCouponFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          icon={ShoppingBag}
          title="Your basket is empty"
          description="Explore vegetables, fruits, spices, grains, dairy, snacks, beverages, and home essentials to fill your basket."
          action={<Button onClick={() => navigate('/catalog')}>Browse All Aisles</Button>}
        />
      </div>
    );
  }

  const applyCode = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    if (!user) {
      navigator.clipboard?.writeText(clean).catch(() => {});
      setCopiedCode(clean);
      showToast(`Copied ${clean} — sign in at checkout to apply it.`);
      window.setTimeout(() => setCopiedCode(null), 1600);
      return;
    }
    setCouponBusy(true);
    setCouponFeedback(null);
    try {
      const updated = await apiFetch<CartSummary>('/api/v1/cart/coupon', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ code: clean }),
      });
      setCouponFeedback({ type: 'ok', text: updated.coupon?.message ?? 'Coupon applied.' });
      setCouponInput('');
      await refreshCart();
    } catch (err) {
      setCouponFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Invalid coupon.' });
    } finally {
      setCouponBusy(false);
    }
  };

  const handleCouponForm = (e: React.FormEvent) => {
    e.preventDefault();
    void applyCode(couponInput);
  };

  const removeCoupon = async () => {
    try {
      await apiFetch('/api/v1/cart/coupon', { method: 'DELETE', requireAuth: true });
      setCouponFeedback(null);
      await refreshCart();
      showToast('Coupon removed', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove coupon.', 'error');
    }
  };

  const bestCoupon = pickBestCoupon(activeCoupons, cart.subtotalSellingPaise);
  const showBestBanner =
    bestCoupon &&
    (!cart.coupon?.valid || bestCoupon.savingsPaise > cart.couponDiscountPaise);

  const freePct = Math.min(
    100,
    Math.round(
      ((cart.freeDeliveryThresholdPaise - cart.amountForFreeDeliveryPaise) /
        Math.max(1, cart.freeDeliveryThresholdPaise)) *
        100,
    ),
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">Shopping Basket</h1>
          <p className="mt-1 text-sm text-text-secondary tabular-nums">
            {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'} in your basket
            {isGuestCart ? ' · Guest mode (syncs when you sign in)' : ''}
          </p>
        </div>
        <Link to="/catalog" className="text-sm font-semibold text-ink underline decoration-brand decoration-2 underline-offset-4">
          Continue shopping
        </Link>
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Items */}
        <div className="space-y-4 lg:col-span-8">
          <div className="rounded-2xl border border-border bg-bg-surface p-4">
            <p className="text-sm text-ink">
              {cart.amountForFreeDeliveryPaise === 0 ? (
                <span className="font-semibold text-success">You unlocked free local delivery.</span>
              ) : (
                <>
                  Add <strong className="tabular-nums">{formatINR(cart.amountForFreeDeliveryPaise)}</strong> more for free delivery.
                </>
              )}
            </p>
            <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-bg-muted">
              <div className="h-full bg-success transition-all duration-300" style={{ width: `${freePct}%` }} />
            </div>
          </div>

          <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-bg-surface">
            {cart.items.map((item) => (
              <div key={item.variantId} className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
                <SafeImage
                  src={item.imageUrl}
                  alt={item.productName}
                  className="h-20 w-24 shrink-0 rounded-xl bg-bg-muted"
                />
                <div className="min-w-0 flex-1">
                  <Link to={`/products/${item.productSlug}`} className="font-bold text-ink hover:underline">
                    {item.productName}
                  </Link>
                  <div className="mt-0.5 text-xs text-text-secondary">
                    {item.categoryName} · {item.variantLabel} · <span className="font-mono">{item.sku}</span>
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
                    <span className="text-sm font-extrabold text-ink">{formatINR(item.unitPricePaise)}</span>
                    {item.mrpPaise > item.unitPricePaise && (
                      <span className="text-xs text-text-secondary line-through">{formatINR(item.mrpPaise)}</span>
                    )}
                  </div>
                  {item.issue && <p className="mt-1 text-xs font-medium text-danger">{item.issue}</p>}
                </div>

                <div className="flex items-center justify-between gap-4 sm:justify-end">
                  <div className="inline-flex h-10 items-center gap-1 rounded-xl bg-brand px-1.5 text-ink">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => updateCartQty(item.variantId, item.quantity - 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-brand-hover"
                    >
                      {item.quantity === 1 ? <Trash2 className="h-4 w-4" /> : <Minus className="h-4 w-4" />}
                    </button>
                    <span className="min-w-[24px] text-center text-sm font-extrabold tabular-nums">{item.quantity}</span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      disabled={item.quantity >= item.stockQty}
                      onClick={() => updateCartQty(item.variantId, item.quantity + 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-brand-hover disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="w-24 text-right text-base font-extrabold tabular-nums text-ink">
                    {formatINR(item.lineTotalPaise)}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {(storeConfig?.deliverySlots?.length ?? 0) > 0 && (
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <DeliverySlotCalendar
                slots={storeConfig?.deliverySlots ?? []}
                selectedDate={preferredDeliveryDate}
                onSelectDate={setPreferredDeliveryDate}
                selectedSlotId={preferredSlotId}
                onSelectSlot={setPreferredSlotId}
              />
            </div>
          )}

          <CartAddOnsCarousel />
        </div>

        {/* Summary & Available Coupon Picker */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 space-y-5 rounded-2xl border border-border bg-bg-surface p-6">
            <h2 className="text-lg font-extrabold text-ink">Bill Summary</h2>

            {/* Auto-Apply Best Coupon Banner */}
            {showBestBanner && bestCoupon && (
              <div className="flex items-center justify-between gap-2.5 rounded-xl border border-success/30 bg-success-soft px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-extrabold text-success">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Best offer: {bestCoupon.coupon.code}</span>
                  </div>
                  <div className="text-[11px] font-medium text-ink tabular-nums">
                    Save {formatINR(bestCoupon.savingsPaise)} on this basket
                  </div>
                </div>
                <button
                  type="button"
                  disabled={couponBusy}
                  onClick={() => void applyCode(bestCoupon.coupon.code)}
                  className="shrink-0 rounded-lg bg-ink px-3 py-1.5 text-[11px] font-bold text-brand hover:bg-ink-soft disabled:opacity-50"
                >
                  {user ? 'Apply Best' : 'Copy'}
                </button>
              </div>
            )}

            {/* Coupon Input */}
            <div>
              <form onSubmit={handleCouponForm} className="flex gap-2">
                <div className="relative flex-1">
                  <Tag className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
                  <input
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Enter coupon code"
                    className="h-10 w-full rounded-xl border border-border bg-bg-page pl-9 pr-3 font-mono text-xs uppercase text-ink focus:border-ink focus:outline-none"
                  />
                </div>
                <Button type="submit" variant="dark" size="sm" className="h-10" loading={couponBusy}>
                  Apply
                </Button>
              </form>
              {cart.coupon && (
                <div className={`mt-2 flex items-center justify-between gap-2 text-xs ${cart.coupon.valid ? 'text-success font-medium' : 'text-danger'}`}>
                  <span>{cart.coupon.message}</span>
                  <button type="button" onClick={removeCoupon} aria-label="Remove coupon" className="text-text-secondary hover:text-ink">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
              {couponFeedback && !cart.coupon && (
                <p className={`mt-2 text-xs ${couponFeedback.type === 'ok' ? 'text-success' : 'text-danger'}`}>
                  {couponFeedback.text}
                </p>
              )}

              {/* Live Available Coupons Picker */}
              {activeCoupons.length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-text-secondary">
                    Available Offers
                  </p>
                  {activeCoupons.map((c) => {
                    const eligible = cart.subtotalSellingPaise >= c.minOrderPaise;
                    const applied = cart.coupon?.code === c.code;
                    return (
                      <div
                        key={c.code}
                        className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-border bg-bg-page px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-bold text-ink">{c.code}</div>
                          <div className="truncate text-[11px] text-text-secondary">{c.title}</div>
                          {!eligible && (
                            <div className="text-[10px] font-medium text-warning tabular-nums">
                              Add {formatINR(c.minOrderPaise - cart.subtotalSellingPaise)} more to unlock
                            </div>
                          )}
                        </div>
                        {applied ? (
                          <span className="shrink-0 text-[11px] font-bold text-success">Applied</span>
                        ) : (
                          <button
                            type="button"
                            disabled={couponBusy || (Boolean(user) && !eligible)}
                            onClick={() => void applyCode(c.code)}
                            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-lg bg-ink px-2.5 text-[11px] font-bold text-brand hover:bg-ink-soft disabled:opacity-40"
                          >
                            {!user ? (
                              <>
                                {copiedCode === c.code ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                                Copy
                              </>
                            ) : (
                              'Apply'
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <DriverTipSelector compact />

            <div className="space-y-2.5 border-t border-border pt-4 text-sm">
              <div className="flex justify-between text-text-secondary">
                <span>MRP Total</span>
                <span className="tabular-nums">{formatINR(cart.subtotalMrpPaise)}</span>
              </div>
              {cart.productDiscountPaise > 0 && (
                <div className="flex justify-between text-success">
                  <span>Product Discount</span>
                  <span className="tabular-nums">-{formatINR(cart.productDiscountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between text-ink">
                <span>Subtotal</span>
                <span className="tabular-nums font-semibold">{formatINR(cart.subtotalSellingPaise)}</span>
              </div>
              {cart.couponDiscountPaise > 0 && (
                <div className="flex justify-between text-success">
                  <span>Coupon Savings</span>
                  <span className="tabular-nums">-{formatINR(cart.couponDiscountPaise)}</span>
                </div>
              )}
              <div className="flex justify-between text-text-secondary">
                <span>Delivery Fee</span>
                <span className="tabular-nums">
                  {cart.deliveryFeePaise === 0 ? 'Free' : formatINR(cart.deliveryFeePaise)}
                </span>
              </div>
              <div className="flex justify-between border-t border-border pt-3 text-lg font-extrabold text-ink">
                <span>Grand Total</span>
                <span className="tabular-nums">{formatINR(cart.grandTotalPaise)}</span>
              </div>
              {driverTipRupees > 0 && (
                <>
                  <div className="flex justify-between text-xs font-medium text-text-secondary">
                    <span>Driver Tip (paid on delivery)</span>
                    <span className="tabular-nums">+{formatINR(driverTipRupees * 100)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-extrabold text-ink">
                    <span>Est. Total incl. tip</span>
                    <span className="tabular-nums">{formatINR(cart.grandTotalPaise + driverTipRupees * 100)}</span>
                  </div>
                </>
              )}
            </div>

            <Button
              size="lg"
              className="w-full"
              disabled={cart.hasIssues}
              onClick={() => navigate(user ? '/checkout' : '/login?next=/checkout')}
            >
              <span>{user ? 'Proceed to Checkout' : 'Sign In & Checkout'}</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
            {isGuestCart && (
              <p className="text-center text-[11px] text-text-secondary">
                Your basket items will automatically transfer when you sign in.
              </p>
            )}
            {cart.hasIssues && (
              <p className="text-center text-xs text-danger">
                Please resolve stock issues above before checking out.
              </p>
            )}
            <Link
              to="/support"
              className="flex items-center justify-center gap-1.5 pt-1 text-xs font-semibold text-text-secondary hover:text-ink"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              <span>Questions or refund help?</span>
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
