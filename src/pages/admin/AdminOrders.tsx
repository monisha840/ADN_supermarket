import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Search } from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '../../lib/api.ts';
import { formatDateTime, formatINR } from '../../lib/format.ts';
import {
  ALLOWED_ORDER_TRANSITIONS,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  type OrderStatus,
} from '../../../shared/constants.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, StatusText } from '../../components/ui/Primitives.tsx';
import type { OrderRecord } from '../../types.ts';

export function AdminOrdersPage() {
  const { showToast } = useApp();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [paymentFilter, setPaymentFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (paymentFilter !== 'ALL') params.set('paymentStatus', paymentFilter);
      const data = await apiFetch<OrderRecord[]>(`/api/v1/admin/orders?${params.toString()}`, { requireAuth: true });
      setOrders(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load orders.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
  }, [statusFilter, paymentFilter]);

  return (
    <AdminLayout title="Orders Management">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadOrders();
          }}
          className="flex flex-1 min-w-[220px] max-w-md gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Order ID, customer name or email…"
              className="h-10 w-full rounded-xl border border-border bg-bg-surface pl-9 pr-3 text-sm focus:border-ink focus:outline-none"
            />
          </div>
          <Button type="submit" variant="dark" size="sm" className="h-10">Filter</Button>
        </form>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 rounded-xl border border-border bg-bg-surface px-3 text-xs font-semibold"
        >
          <option value="ALL">All Statuses</option>
          {Object.entries(ORDER_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>

        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
          className="h-10 rounded-xl border border-border bg-bg-surface px-3 text-xs font-semibold"
        >
          <option value="ALL">All Payments</option>
          {Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
              <tr>
                <th className="px-5 py-3">Order</th>
                <th className="px-5 py-3">Customer</th>
                <th className="px-5 py-3">Placed</th>
                <th className="px-5 py-3">Payment</th>
                <th className="px-5 py-3">Order Status</th>
                <th className="px-5 py-3 text-right">Total</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-text-secondary">Loading orders…</td></tr>
              ) : orders.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-text-secondary">No matching orders found.</td></tr>
              ) : (
                orders.map((o) => (
                  <tr key={o.id} className="hover:bg-bg-page">
                    <td className="px-5 py-3 font-mono font-semibold text-ink">{o.orderNumber}</td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-ink">{o.customerSnapshot.name}</div>
                      <div className="text-xs text-text-secondary">{o.customerSnapshot.email}</div>
                    </td>
                    <td className="px-5 py-3 text-xs text-text-secondary">{formatDateTime(o.createdAt)}</td>
                    <td className="px-5 py-3 text-xs">
                      {o.paymentMethod} · {PAYMENT_STATUS_LABELS[o.paymentStatus]}
                    </td>
                    <td className="px-5 py-3">
                      <StatusText
                        tone={o.orderStatus === 'DELIVERED' ? 'success' : o.orderStatus === 'CANCELLED' ? 'danger' : 'warning'}
                        label={ORDER_STATUS_LABELS[o.orderStatus]}
                      />
                    </td>
                    <td className="px-5 py-3 text-right font-bold tabular-nums">{formatINR(o.grandTotalPaise)}</td>
                    <td className="px-5 py-3 text-right">
                      <Link to={`/admin/orders/${o.id}`}>
                        <Button size="sm" variant="outline">Manage</Button>
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}

export function AdminOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useApp();
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!id) return;
    try {
      setOrder(await apiFetch<OrderRecord>(`/api/v1/admin/orders/${id}`, { requireAuth: true }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Order not found.', 'error');
    }
  };

  useEffect(() => {
    void load();
  }, [id]);

  if (!order) {
    return (
      <AdminLayout title="Order Detail">
        <div className="h-48 animate-pulse rounded-2xl bg-bg-surface" />
      </AdminLayout>
    );
  }

  const nextStatuses = ALLOWED_ORDER_TRANSITIONS[order.orderStatus] ?? [];

  const updateStatus = async (status: OrderStatus) => {
    setBusy(true);
    try {
      await apiFetch(`/api/v1/admin/orders/${order.id}/status`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ status, note: note.trim() || undefined }),
      });
      setNote('');
      showToast(`Order moved to ${ORDER_STATUS_LABELS[status]}`);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const markCodCollected = async () => {
    setBusy(true);
    try {
      await apiFetch(`/api/v1/admin/orders/${order.id}/cod-collected`, { method: 'POST', requireAuth: true });
      showToast('COD payment marked collected');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to update payment.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminLayout
      title={`Order ${order.orderNumber}`}
      actions={
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            downloadAuthenticatedFile(`/api/v1/orders/${order.id}/invoice`, `invoice-${order.orderNumber}.pdf`).catch(
              (e) => showToast(e.message, 'error'),
            )
          }
        >
          <Download className="h-4 w-4" />
          Invoice PDF
        </Button>
      }
    >
      <Link to="/admin/orders" className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-ink">
        <ArrowLeft className="h-4 w-4" />
        Back to Orders
      </Link>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <div className="rounded-2xl border border-border bg-bg-surface p-6">
            <h2 className="text-base font-bold text-ink">Ordered Items (Immutable Snapshot)</h2>
            <ul className="mt-4 divide-y divide-border text-sm">
              {(order.items ?? []).map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <div className="font-semibold text-ink">{item.productNameSnapshot}</div>
                    <div className="text-xs text-text-secondary">
                      {item.variantLabelSnapshot} · <span className="font-mono">{item.skuSnapshot}</span> · Qty {item.quantity} × {formatINR(item.unitPricePaiseSnapshot)}
                    </div>
                  </div>
                  <div className="font-bold tabular-nums">{formatINR(item.lineTotalPaise)}</div>
                </li>
              ))}
            </ul>
            <div className="mt-4 space-y-1.5 border-t border-border pt-4 text-sm">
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
              <div className="flex justify-between border-t border-border pt-2 text-base font-extrabold text-ink">
                <span>Total</span>
                <span className="tabular-nums">{formatINR(order.grandTotalPaise)}</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-bg-surface p-6">
            <h2 className="text-base font-bold text-ink">Status History</h2>
            <ul className="mt-4 space-y-3 text-sm">
              {(order.history ?? []).map((h) => (
                <li key={h.id} className="flex items-start justify-between gap-4 border-b border-border pb-2.5 last:border-0">
                  <div>
                    <span className="font-semibold text-ink">{ORDER_STATUS_LABELS[h.toStatus]}</span>
                    {h.note && <div className="text-xs text-text-secondary">{h.note}</div>}
                  </div>
                  <span className="text-xs text-text-secondary whitespace-nowrap">{formatDateTime(h.createdAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="space-y-4 lg:col-span-4">
          <div className="space-y-3 rounded-2xl border border-border bg-bg-surface p-5">
            <h3 className="text-sm font-bold text-ink">Update Order Status</h3>
            <StatusText
              tone={order.orderStatus === 'DELIVERED' ? 'success' : order.orderStatus === 'CANCELLED' ? 'danger' : 'warning'}
              label={`Current: ${ORDER_STATUS_LABELS[order.orderStatus]}`}
            />
            {nextStatuses.length > 0 ? (
              <>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional internal / customer note"
                  className="h-10 w-full rounded-xl border border-border px-3 text-xs focus:border-ink focus:outline-none"
                />
                <div className="flex flex-col gap-2">
                  {nextStatuses.map((st) => (
                    <Button
                      key={st}
                      variant={st === 'CANCELLED' ? 'danger' : 'dark'}
                      loading={busy}
                      onClick={() => updateStatus(st)}
                    >
                      Mark as {ORDER_STATUS_LABELS[st]}
                    </Button>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-xs text-text-secondary">This order is in a terminal state.</p>
            )}
          </div>

          <div className="space-y-2 rounded-2xl border border-border bg-bg-surface p-5 text-sm">
            <h3 className="font-bold text-ink">Payment</h3>
            <div>{order.paymentMethod} · <strong>{PAYMENT_STATUS_LABELS[order.paymentStatus]}</strong></div>
            {order.paymentMethod === 'COD' && order.paymentStatus === 'COD_PENDING' && order.orderStatus !== 'CANCELLED' && (
              <Button size="sm" variant="primary" loading={busy} onClick={markCodCollected} className="mt-2 w-full">
                Mark COD Collected
              </Button>
            )}
          </div>

          <div className="space-y-1 rounded-2xl border border-border bg-bg-surface p-5 text-sm">
            <h3 className="font-bold text-ink">Customer &amp; Delivery</h3>
            <p className="font-medium text-ink">{order.customerSnapshot.name}</p>
            <p className="text-xs text-text-secondary">{order.customerSnapshot.email}</p>
            <p className="text-xs text-text-secondary">{order.shippingAddressSnapshot.phone}</p>
            <p className="pt-2 text-xs text-text-secondary">
              {order.shippingAddressSnapshot.line1}
              {order.shippingAddressSnapshot.line2 ? `, ${order.shippingAddressSnapshot.line2}` : ''},{' '}
              {order.shippingAddressSnapshot.city}, {order.shippingAddressSnapshot.state} – {order.shippingAddressSnapshot.postalCode}
            </p>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
