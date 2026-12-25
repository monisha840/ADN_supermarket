import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banknote, CheckCircle2, CreditCard, MapPin, Plus, ShieldCheck, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { apiFetch } from '../../lib/api.ts';
import { formatINR, pickBestCoupon } from '../../lib/format.ts';
import { DeliverySlotCalendar } from '../../components/storefront/DeliverySlotCalendar.tsx';
import { DriverTipSelector } from '../../components/storefront/DriverTipSelector.tsx';
import { Button, Field, inputClass } from '../../components/ui/Primitives.tsx';
import type { Address, CartSummary, OrderRecord } from '../../types.ts';

const DELIVERY_INSTRUCTION_OPTIONS = [
  'Leave at door',
  "Don't ring doorbell",
  'Call on arrival',
  'No plastic bag (eco)',
];

const SUBSTITUTION_OPTIONS = [
  'Call me to replace',
  'Replace with similar item',
  'Refund unavailable item',
];

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CheckoutPage() {
  const {
    user,
    authLoading,
    cart,
    activeCoupons,
    storeConfig,
    driverTipRupees,
    setDriverTipRupees,
    preferredDeliveryDate,
    setPreferredDeliveryDate,
    preferredSlotId,
    setPreferredSlotId,
    refreshCart,
    showToast,
  } = useApp();
  const navigate = useNavigate();

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [showNewAddress, setShowNewAddress] = useState(false);
  const [newAddr, setNewAddr] = useState({
    label: 'Home',
    recipientName: '',
    phone: '',
    line1: '',
    line2: '',
    landmark: '',
    city: '',
    state: '',
    postalCode: '',
    isDefault: true,
  });

  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'RAZORPAY'>('COD');
  const [customerNote, setCustomerNote] = useState('');
  const [selectedInstructions, setSelectedInstructions] = useState<string[]>([]);
  const [substitutionPref, setSubstitutionPref] = useState<string>(SUBSTITUTION_OPTIONS[0]);
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Stable idempotency key per checkout attempt
  const idempotencyKeyRef = useRef<string>(`${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);

  useEffect(() => {
    // Wait for the session check on a fresh page load before deciding the shopper is signed out.
    if (authLoading) return;
    if (!user) {
      navigate('/login');
      return;
    }
    apiFetch<Address[]>('/api/v1/account/addresses', { requireAuth: true })
      .then((rows) => {
        setAddresses(rows);
        if (rows.length > 0) {
          setSelectedAddressId(rows.find((a) => a.isDefault)?.id ?? rows[0].id);
        } else {
          setShowNewAddress(true);
        }
      })
      .catch(() => {});
  }, [authLoading, user, navigate]);

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-ink">Your cart is empty</h1>
        <p className="mt-2 text-sm text-text-secondary">Add products before starting checkout.</p>
        <Button className="mt-6" onClick={() => navigate('/catalog')}>Browse Catalogue</Button>
      </div>
    );
  }

  const saveNewAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const created = await apiFetch<Address>('/api/v1/account/addresses', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify(newAddr),
      });
      setAddresses((prev) => [created, ...prev]);
      setSelectedAddressId(created.id);
      setShowNewAddress(false);
      showToast('Address saved');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save address.');
    }
  };

  const handlePlaceOrder = async () => {
    if (!selectedAddressId) {
      setError('Please select or save a delivery address.');
      setStep(1);
      return;
    }

    setSubmitting(true);
    setError(null);
    const noteParts: string[] = [];
    if (selectedInstructions.length > 0) {
      noteParts.push(`Delivery: ${selectedInstructions.join(', ')}`);
    }
    if (substitutionPref) {
      noteParts.push(`If OOS: ${substitutionPref}`);
    }
    if (driverTipRupees > 0) {
      noteParts.push(`Rider tip: Rs.${driverTipRupees} (on delivery)`);
    }
    if (customerNote.trim()) {
      noteParts.push(customerNote.trim());
    }
    const combinedNote = noteParts.join(' | ').slice(0, 300);

    try {
      const res = await apiFetch<{
        order: OrderRecord;
        payment: { providerOrderId: string | null; amountPaise: number } | null;
        razorpayKeyId: string | null;
      }>('/api/v1/orders', {
        method: 'POST',
        requireAuth: true,
        headers: { 'Idempotency-Key': idempotencyKeyRef.current },
        body: JSON.stringify({
          addressId: selectedAddressId,
          paymentMethod,
          deliverySlotId: preferredSlotId || null,
          deliveryDate: preferredDeliveryDate,
          customerNote: combinedNote || undefined,
        }),
      });

      if (paymentMethod === 'RAZORPAY' && res.order.orderStatus !== 'PENDING_PAYMENT') {
        // Replayed request for an order that is already paid or cancelled: never reopen the payment popup.
        await refreshCart();
        navigate(`/orders/${res.order.id}`);
        return;
      }

      if (paymentMethod === 'RAZORPAY' && res.payment?.providerOrderId && res.razorpayKeyId) {
        const orderId = res.order.id;
        // Releases stock + puts the items back in the cart when the shopper does not pay.
        const abandonPayment = async (message: string) => {
          try {
            const out = await apiFetch<{ cancelled: boolean }>('/api/v1/payments/razorpay/abandon', {
              method: 'POST',
              requireAuth: true,
              body: JSON.stringify({ orderId }),
            });
            if (out.cancelled) {
              await apiFetch(`/api/v1/orders/${orderId}/buy-again`, { method: 'POST', requireAuth: true }).catch(() => undefined);
              showToast(message, 'info');
              await refreshCart();
              navigate('/cart');
              return;
            }
          } catch {
            // fall through to the order page; the server also expires unpaid orders after 30 minutes
          }
          await refreshCart();
          navigate(`/orders/${orderId}`);
        };

        const loaded = await loadRazorpayScript();
        if (!loaded || !window.Razorpay) {
          await abandonPayment('Could not load the Razorpay payment window. Your items are back in your cart; please try again.');
          return;
        }

        let settled = false;
        const rzp = new window.Razorpay({
          key: res.razorpayKeyId,
          // Amount/currency come from the server-created Razorpay order; Checkout uses the order's amount.
          amount: res.payment.amountPaise,
          currency: 'INR',
          name: storeConfig?.storeName ?? 'YelloMart',
          description: `Order ${res.order.orderNumber}`,
          order_id: res.payment.providerOrderId,
          prefill: {
            name: user?.fullName ?? '',
            email: user?.email ?? '',
            contact: addresses.find((a) => a.id === selectedAddressId)?.phone || user?.phone || '',
          },
          notes: { orderNumber: res.order.orderNumber },
          theme: { color: '#171717' },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            settled = true;
            try {
              await apiFetch('/api/v1/payments/razorpay/verify', {
                method: 'POST',
                requireAuth: true,
                body: JSON.stringify({
                  orderId,
                  razorpayOrderId: response.razorpay_order_id,
                  razorpayPaymentId: response.razorpay_payment_id,
                  razorpaySignature: response.razorpay_signature,
                }),
              });
              setDriverTipRupees(0);
              showToast('Payment verified and order placed.');
            } catch (err) {
              showToast(
                err instanceof Error ? err.message : 'Payment received; confirmation is pending. Check the order page shortly.',
                'info',
              );
            } finally {
              await refreshCart();
              navigate(`/orders/${orderId}`);
            }
          },
          modal: {
            confirm_close: true,
            ondismiss: async () => {
              if (settled) return;
              settled = true;
              await abandonPayment('Payment was not completed. The order was cancelled and your items are back in your cart.');
            },
          },
        });
        rzp.open();
      } else {
        showToast(`Order ${res.order.orderNumber} placed.`);
        setDriverTipRupees(0);
        await refreshCart();
        navigate(`/orders/${res.order.id}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place order.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedAddress = addresses.find((a) => a.id === selectedAddressId);
  const selectedSlot = storeConfig?.deliverySlots.find((s) => s.id === preferredSlotId);
  const steps = ['Address', 'Delivery Slot', 'Payment', 'Review'];

  const bestCoupon = pickBestCoupon(activeCoupons, cart.subtotalSellingPaise);
  const showBestBanner =
    bestCoupon && (!cart.coupon?.valid || bestCoupon.savingsPaise > cart.couponDiscountPaise);

  const toggleInstruction = (label: string) => {
    setSelectedInstructions((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label],
    );
  };

  const applyBestCoupon = async () => {
    if (!bestCoupon) return;
    setApplyingCoupon(true);
    try {
      await apiFetch<CartSummary>('/api/v1/cart/coupon', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ code: bestCoupon.coupon.code }),
      });
      await refreshCart();
      showToast(`Applied ${bestCoupon.coupon.code} — saved ${formatINR(bestCoupon.savingsPaise)}!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to apply coupon.', 'error');
    } finally {
      setApplyingCoupon(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold tracking-tight text-ink">Checkout</h1>

      {/* Guided Stepper */}
      <div className="mt-6 grid grid-cols-4 gap-2">
        {steps.map((label, idx) => {
          const n = (idx + 1) as 1 | 2 | 3 | 4;
          const active = step === n;
          const done = step > n;
          return (
            <button
              key={label}
              type="button"
              onClick={() => (done || n < step ? setStep(n) : undefined)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                active
                  ? 'border-ink bg-ink text-white'
                  : done
                    ? 'border-success/40 bg-success-soft text-success'
                    : 'border-border bg-bg-surface text-text-secondary'
              }`}
            >
              <span className="tabular-nums">{done ? '✓' : n}.</span>
              <span className="truncate">{label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mt-5 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          {error}
        </div>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-8">
          {/* Step 1: Address */}
          {step === 1 && (
            <div className="space-y-4 rounded-2xl border border-border bg-bg-surface p-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-ink">Select Delivery Address</h2>
                <button
                  type="button"
                  onClick={() => setShowNewAddress((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:underline"
                >
                  <Plus className="h-4 w-4" />
                  <span>{showNewAddress ? 'Cancel' : 'Add new'}</span>
                </button>
              </div>

              {showNewAddress ? (
                <form onSubmit={saveNewAddress} className="grid gap-4 sm:grid-cols-2">
                  <Field label="Label">
                    <input required value={newAddr.label} onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })} className={inputClass} placeholder="Home / Work" />
                  </Field>
                  <Field label="Recipient Name">
                    <input required value={newAddr.recipientName} onChange={(e) => setNewAddr({ ...newAddr, recipientName: e.target.value })} className={inputClass} />
                  </Field>
                  <Field label="Mobile Number">
                    <input required value={newAddr.phone} onChange={(e) => setNewAddr({ ...newAddr, phone: e.target.value })} className={inputClass} placeholder="+91 9876543210" />
                  </Field>
                  <Field label="Postal Code">
                    <input required value={newAddr.postalCode} onChange={(e) => setNewAddr({ ...newAddr, postalCode: e.target.value })} className={inputClass} placeholder="600001" />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label="House / Street Address">
                      <input required value={newAddr.line1} onChange={(e) => setNewAddr({ ...newAddr, line1: e.target.value })} className={inputClass} />
                    </Field>
                  </div>
                  <Field label="Area / Landmark (optional)">
                    <input value={newAddr.landmark} onChange={(e) => setNewAddr({ ...newAddr, landmark: e.target.value })} className={inputClass} />
                  </Field>
                  <Field label="City">
                    <input required value={newAddr.city} onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })} className={inputClass} />
                  </Field>
                  <Field label="State">
                    <input required value={newAddr.state} onChange={(e) => setNewAddr({ ...newAddr, state: e.target.value })} className={inputClass} />
                  </Field>
                  <div className="flex items-end">
                    <Button type="submit" variant="dark" className="w-full">Save Address</Button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3">
                  {addresses.map((addr) => (
                    <label
                      key={addr.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                        selectedAddressId === addr.id ? 'border-ink bg-bg-page' : 'border-border hover:bg-bg-page/60'
                      }`}
                    >
                      <input
                        type="radio"
                        name="address"
                        checked={selectedAddressId === addr.id}
                        onChange={() => setSelectedAddressId(addr.id)}
                        className="mt-1 accent-ink"
                      />
                      <div className="text-sm">
                        <div className="font-semibold text-ink">
                          {addr.label} · {addr.recipientName}
                        </div>
                        <div className="text-text-secondary">
                          {addr.line1}
                          {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} – {addr.postalCode}
                        </div>
                        <div className="text-xs text-text-secondary">{addr.phone}</div>
                      </div>
                    </label>
                  ))}
                  <div className="pt-2">
                    <Button disabled={!selectedAddressId} onClick={() => setStep(2)}>
                      Continue to Delivery Slot
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Step 2: Delivery Slot */}
          {step === 2 && (
            <div className="space-y-5 rounded-2xl border border-border bg-bg-surface p-6">
              <DeliverySlotCalendar
                slots={storeConfig?.deliverySlots ?? []}
                selectedDate={preferredDeliveryDate}
                onSelectDate={setPreferredDeliveryDate}
                selectedSlotId={preferredSlotId}
                onSelectSlot={setPreferredSlotId}
              />
              <DriverTipSelector compact />
              {/* Delivery Instructions & Eco / No-Contact Toggles */}
              <div>
                <div className="text-xs font-bold text-ink">Delivery Instructions &amp; Eco Preferences</div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DELIVERY_INSTRUCTION_OPTIONS.map((opt) => {
                    const active = selectedInstructions.includes(opt);
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => toggleInstruction(opt)}
                        className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-ink bg-ink text-white'
                            : 'border-border bg-bg-page text-ink hover:border-ink/40'
                        }`}
                      >
                        {active ? '✓ ' : ''}{opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Out-of-Stock Substitution Preference */}
              <div>
                <div className="text-xs font-bold text-ink">If an item runs out of stock while packing</div>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {SUBSTITUTION_OPTIONS.map((opt) => {
                    const active = substitutionPref === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setSubstitutionPref(opt)}
                        className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                          active
                            ? 'border-ink bg-brand-soft text-ink'
                            : 'border-border bg-bg-page text-text-secondary hover:border-ink/40 hover:text-ink'
                        }`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <Field label="Additional Note (optional)">
                <input
                  value={customerNote}
                  onChange={(e) => setCustomerNote(e.target.value)}
                  placeholder="Gate code, landmark hint, preferred floor…"
                  className={inputClass}
                />
              </Field>
              <div className="flex gap-3">
                <Button variant="outline" onClick={() => setStep(1)}>Back</Button>
                <Button
                  disabled={(storeConfig?.deliverySlots?.length ?? 0) > 0 && !preferredSlotId}
                  onClick={() => setStep(3)}
                >
                  Continue to Payment
                </Button>
              </div>
            </div>
          )}

          {/* Step 3: Payment */}
          {step === 3 && (
            <div className="space-y-4 rounded-2xl border border-border bg-bg-surface p-6">
              <h2 className="text-lg font-bold text-ink">Select Payment Method</h2>
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                  paymentMethod === 'COD' ? 'border-ink bg-bg-page' : 'border-border'
                }`}
              >
                <input
                  type="radio"
                  name="payment"
                  disabled={!storeConfig?.codEnabled}
                  checked={paymentMethod === 'COD'}
                  onChange={() => setPaymentMethod('COD')}
                  className="mt-1 accent-ink"
                />
                <Banknote className="mt-0.5 h-5 w-5 text-ink" />
                <div className="text-sm">
                  <div className="font-semibold text-ink">Cash on Delivery (COD)</div>
                  <div className="text-xs text-text-secondary">
                    {storeConfig?.codEnabled
                      ? 'Pay with cash or UPI directly to the delivery staff upon arrival.'
                      : 'Currently disabled by store settings.'}
                  </div>
                </div>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${
                  paymentMethod === 'RAZORPAY' ? 'border-ink bg-bg-page' : 'border-border'
                } ${!storeConfig?.razorpayConfigured ? 'opacity-65' : ''}`}
              >
                <input
                  type="radio"
                  name="payment"
                  disabled={!storeConfig?.razorpayConfigured}
                  checked={paymentMethod === 'RAZORPAY'}
                  onChange={() => setPaymentMethod('RAZORPAY')}
                  className="mt-1 accent-ink"
                />
                <CreditCard className="mt-0.5 h-5 w-5 text-ink" />
                <div className="text-sm">
                  <div className="font-semibold text-ink">Razorpay Online Checkout (UPI, Cards, Net Banking)</div>
                  <div className="text-xs text-text-secondary">
                    {storeConfig?.razorpayConfigured
                      ? 'Payment signature and webhook are verified securely on our server.'
                      : 'Online payment is not available yet. Please choose Cash on Delivery.'}
                  </div>
                </div>
              </label>

              <div className="flex gap-3 pt-2">
                <Button variant="outline" onClick={() => setStep(2)}>Back</Button>
                <Button onClick={() => setStep(4)}>Review Order</Button>
              </div>
            </div>
          )}

          {/* Step 4: Review & Place */}
          {step === 4 && (
            <div className="space-y-5 rounded-2xl border border-border bg-bg-surface p-6">
              <h2 className="text-lg font-bold text-ink">Review &amp; Confirm Order</h2>

              {selectedAddress && (
                <div className="flex items-start gap-3 rounded-xl bg-bg-page p-4 text-sm">
                  <MapPin className="mt-0.5 h-4 w-4 text-ink" />
                  <div>
                    <div className="font-semibold text-ink">
                      Delivering to {selectedAddress.label} ({selectedAddress.recipientName})
                    </div>
                    <div className="text-text-secondary">
                      {selectedAddress.line1}, {selectedAddress.city}, {selectedAddress.state} – {selectedAddress.postalCode} · {selectedAddress.phone}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-xl bg-bg-page p-4">
                  <div className="text-xs text-text-secondary">Delivery Slot</div>
                  <div className="mt-0.5 font-semibold text-ink">
                    {preferredDeliveryDate}{selectedSlot ? ` · ${selectedSlot.label}` : ''}
                  </div>
                </div>
                <div className="rounded-xl bg-bg-page p-4">
                  <div className="text-xs text-text-secondary">Payment Method</div>
                  <div className="mt-0.5 font-semibold text-ink">
                    {paymentMethod === 'COD' ? 'Cash on Delivery' : 'Razorpay Online'}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-bg-page p-4 text-xs text-text-secondary space-y-1">
                <div>
                  <span className="font-semibold text-ink">Instructions: </span>
                  {selectedInstructions.length > 0 ? selectedInstructions.join(', ') : 'Standard doorstep delivery'}
                </div>
                <div>
                  <span className="font-semibold text-ink">If out of stock: </span>
                  {substitutionPref}
                </div>
                {driverTipRupees > 0 && (
                  <div>
                    <span className="font-semibold text-ink">Delivery Partner Tip: </span>
                    ₹{driverTipRupees} (paid on delivery)
                  </div>
                )}
                {customerNote.trim() && (
                  <div>
                    <span className="font-semibold text-ink">Note: </span>
                    {customerNote.trim()}
                  </div>
                )}
              </div>

              <ul className="divide-y divide-border border-t border-border">
                {cart.items.map((item) => (
                  <li key={item.variantId} className="flex items-center justify-between py-3 text-sm">
                    <span>
                      {item.productName} <span className="text-text-secondary">({item.variantLabel} × {item.quantity})</span>
                    </span>
                    <span className="font-semibold tabular-nums">{formatINR(item.lineTotalPaise)}</span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button variant="outline" onClick={() => setStep(3)}>Back</Button>
                <Button size="lg" loading={submitting} onClick={handlePlaceOrder} className="flex-1 sm:flex-none">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Place Order · {formatINR(cart.grandTotalPaise)}</span>
                </Button>
              </div>
              <p className="flex items-center gap-1.5 text-xs text-text-secondary">
                <ShieldCheck className="h-3.5 w-3.5 text-success" />
                Totals, stock, and coupons are verified on the server inside a database transaction.
              </p>
            </div>
          )}
        </div>

        {/* Sticky Order Breakdown */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 space-y-2.5 rounded-2xl border border-border bg-bg-surface p-6 text-sm">
            <h3 className="text-base font-bold text-ink">Price Details</h3>
            {showBestBanner && bestCoupon && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-success/30 bg-success-soft px-3 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-extrabold text-success">
                    <Sparkles className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{bestCoupon.coupon.code}</span>
                  </div>
                  <div className="text-[11px] font-medium text-ink tabular-nums">
                    Save {formatINR(bestCoupon.savingsPaise)} extra
                  </div>
                </div>
                <button
                  type="button"
                  disabled={applyingCoupon}
                  onClick={() => void applyBestCoupon()}
                  className="shrink-0 rounded-lg bg-ink px-2.5 py-1 text-[11px] font-bold text-brand hover:bg-ink-soft disabled:opacity-50"
                >
                  Apply
                </button>
              </div>
            )}
            <div className="flex justify-between text-text-secondary pt-2">
              <span>Items ({cart.itemCount})</span>
              <span className="tabular-nums">{formatINR(cart.subtotalSellingPaise)}</span>
            </div>
            {cart.productDiscountPaise > 0 && (
              <div className="flex justify-between text-success">
                <span>MRP Savings</span>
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
            <div className="flex justify-between border-t border-border pt-3 text-lg font-extrabold text-ink">
              <span>Payable</span>
              <span className="tabular-nums">{formatINR(cart.grandTotalPaise)}</span>
            </div>
            {driverTipRupees > 0 && (
              <>
                <div className="flex justify-between text-xs font-medium text-text-secondary">
                  <span>Driver Tip (paid on delivery)</span>
                  <span className="tabular-nums">+{formatINR(driverTipRupees * 100)}</span>
                </div>
                <div className="flex justify-between text-xs font-extrabold text-ink">
                  <span>Est. Total incl. tip</span>
                  <span className="tabular-nums">{formatINR(cart.grandTotalPaise + driverTipRupees * 100)}</span>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
