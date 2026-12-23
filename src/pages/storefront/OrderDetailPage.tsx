import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Clock, Download, HelpCircle, MapPin, Package, Printer, Truck, XCircle } from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '../../lib/api.ts';
import { formatDateTime, formatINR } from '../../lib/format.ts';
import {
  canCustomerCancel,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  TRACKING_STEPS,
} from '../../../shared/constants.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AnimatedOrderTracker } from '../../components/storefront/AnimatedOrderTracker.tsx';
import { Button, ConfirmDialog, SafeImage, StatusText } from '../../components/ui/Primitives.tsx';
import type { OrderRecord } from '../../types.ts';

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useApp();
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const loadOrder = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const data = await apiFetch<OrderRecord>(`/api/v1/orders/${id}`, { requireAuth: true });
      setOrder(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load order.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrder();
  }, [id]);

  const handleCancel = async () => {
    if (!order) return;
    setCancelling(true);
    try {
      await apiFetch(`/api/v1/orders/${order.id}/cancel`, {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ reason: 'Cancelled by customer from tracking page' }),
      });
      showToast('Order cancelled and items restocked.', 'info');
      setCancelOpen(false);
      await loadOrder();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cancel order.', 'error');
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="h-64 animate-pulse rounded-2xl bg-bg-muted" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-ink">Order not found</h1>
        <p className="mt-2 text-sm text-text-secondary">{error ?? 'This order does not belong to your account.'}</p>
        <Link to="/account" className="mt-6 inline-block">
          <Button>Back to My Orders</Button>
        </Link>
      </div>
    );
  }

  const currentIdx = TRACKING_STEPS.indexOf(order.orderStatus);
  const icons = [Clock, CheckCircle2, Package, Truck, CheckCircle2];

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <Link to="/account" className="print-hide inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-ink">
        <ArrowLeft className="h-4 w-4" />
        <span>Back to My Account</span>
      </Link>

      <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-mono text-2xl font-extrabold text-ink sm:text-3xl">{order.orderNumber}</h1>
          <p className="mt-1 text-sm text-text-secondary">
            Placed {formatDateTime(order.createdAt)} · {order.paymentMethod} ({PAYMENT_STATUS_LABELS[order.paymentStatus]})
          </p>
        </div>

        <div className="print-hide flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            <span>Print Summary</span>
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              downloadAuthenticatedFile(`/api/v1/orders/${order.id}/invoice`, `invoice-${order.orderNumber}.pdf`).catch(
                (e) => showToast(e.message, 'error'),
              )
            }
          >
            <Download className="h-4 w-4" />
            <span>Download Invoice</span>
          </Button>
          <Link to={`/support?order=${encodeURIComponent(order.orderNumber)}&topic=refund`}>
            <Button variant="outline">
              <HelpCircle className="h-4 w-4" />
              <span>Need Help / Refund</span>
            </Button>
          </Link>
          {canCustomerCancel(order.orderStatus) && (
            <Button variant="danger" onClick={() => setCancelOpen(true)}>
              Cancel Order
            </Button>
          )}
        </div>
      </div>

      {/* Animated Route Tracking Card */}
      <div className="mt-6">
        <AnimatedOrderTracker
          status={order.orderStatus}
          cancelledReason={order.cancelledReason}
          history={order.history}
          slotDate={order.deliverySlotSnapshot?.date}
          slotLabel={order.deliverySlotSnapshot?.label}
          destinationLabel={order.shippingAddressSnapshot.label}
        />
      </div>

      {/* Detailed Fulfillment Timeline */}
      <div className="mt-8 rounded-2xl border border-border bg-bg-surface p-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-ink">Order Tracking</h2>
          <StatusText
            tone={order.orderStatus === 'DELIVERED' ? 'success' : order.orderStatus === 'CANCELLED' ? 'danger' : 'warning'}
            label={ORDER_STATUS_LABELS[order.orderStatus]}
          />
        </div>

        {order.orderStatus === 'CANCELLED' ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-danger-soft p-4 text-sm text-danger">
            <XCircle className="h-5 w-5 shrink-0" />
            <span>Order cancelled{order.cancelledReason ? ` — ${order.cancelledReason}` : ''}.</span>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-5">
            {TRACKING_STEPS.map((st, idx) => {
              const Icon = icons[idx] ?? CheckCircle2;
              const completed = currentIdx >= idx;
              const hist = order.history?.find((h) => h.toStatus === st);
              return (
                <div key={st} className="flex items-start gap-3 sm:flex-col sm:items-center sm:text-center">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors ${
                      completed ? 'bg-ink text-brand' : 'bg-bg-muted text-text-secondary'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <div className={`text-xs font-semibold ${completed ? 'text-ink' : 'text-text-secondary'}`}>
                      {ORDER_STATUS_LABELS[st]}
                    </div>
                    {hist && (
                      <div className="mt-0.5 text-[11px] text-text-secondary">{formatDateTime(hist.createdAt)}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Items & Breakdown */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-border bg-bg-surface p-6 lg:col-span-8">
          <h2 className="text-base font-bold text-ink">Ordered Items</h2>
          <ul className="mt-4 divide-y divide-border">
            {(order.items ?? []).map((item) => (
              <li key={item.id} className="flex items-center gap-4 py-3.5">
                <SafeImage src={item.imageUrlSnapshot} alt={item.productNameSnapshot} className="h-16 w-16 shrink-0 rounded-xl bg-bg-muted" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-ink">{item.productNameSnapshot}</div>
                  <div className="text-xs text-text-secondary">
                    {item.variantLabelSnapshot} · Qty {item.quantity} · {formatINR(item.unitPricePaiseSnapshot)} each
                  </div>
                </div>
                <div className="text-sm font-bold tabular-nums text-ink">{formatINR(item.lineTotalPaise)}</div>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-border bg-bg-surface p-5 text-sm">
            <h3 className="flex items-center gap-2 font-bold text-ink">
              <MapPin className="h-4 w-4" />
              Delivery Address
            </h3>
            <p className="mt-2 font-medium text-ink">{order.shippingAddressSnapshot.recipientName}</p>
            <p className="text-text-secondary">
              {order.shippingAddressSnapshot.line1}
              {order.shippingAddressSnapshot.line2 ? `, ${order.shippingAddressSnapshot.line2}` : ''},{' '}
              {order.shippingAddressSnapshot.city}, {order.shippingAddressSnapshot.state} – {order.shippingAddressSnapshot.postalCode}
            </p>
            <p className="mt-1 text-xs text-text-secondary">{order.shippingAddressSnapshot.phone}</p>
            {order.deliverySlotSnapshot && (
              <p className="mt-2 border-t border-border pt-2 text-xs text-text-secondary">
                Slot: {order.deliverySlotSnapshot.date} · {order.deliverySlotSnapshot.label}
              </p>
            )}
            {order.customerNote && (
              <p className="mt-2 border-t border-border pt-2 text-xs text-text-secondary">
                <span className="font-semibold text-ink">Instructions: </span>
                {order.customerNote}
              </p>
            )}
          </div>

          <div className="space-y-2 rounded-2xl border border-border bg-bg-surface p-5 text-sm">
            <h3 className="font-bold text-ink">Payment Summary</h3>
            <div className="flex justify-between text-text-secondary">
              <span>Subtotal</span>
              <span className="tabular-nums">{formatINR(order.subtotalSellingPaise)}</span>
            </div>
            {order.couponDiscountPaise > 0 && (
              <div className="flex justify-between text-success">
                <span>Coupon ({order.couponCodeSnapshot})</span>
                <span className="tabular-nums">-{formatINR(order.couponDiscountPaise)}</span>
              </div>
            )}
            <div className="flex justify-between text-text-secondary">
              <span>Delivery</span>
              <span className="tabular-nums">{order.deliveryFeePaise === 0 ? 'Free' : formatINR(order.deliveryFeePaise)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-2.5 text-base font-extrabold text-ink">
              <span>Grand Total</span>
              <span className="tabular-nums">{formatINR(order.grandTotalPaise)}</span>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this order?"
        description="Your order will be cancelled and inventory will be restored immediately."
        confirmLabel="Cancel Order"
        destructive
        loading={cancelling}
        onCancel={() => setCancelOpen(false)}
        onConfirm={handleCancel}
      />
    </div>
  );
}
