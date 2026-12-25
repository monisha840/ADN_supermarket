import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckSquare,
  Clock,
  PackageCheck,
  RefreshCw,
  Square,
  Truck,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatINR } from '../../lib/format.ts';
import { ORDER_STATUS_LABELS, type OrderStatus } from '../../../shared/constants.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, StatusText } from '../../components/ui/Primitives.tsx';

interface QueueItem {
  id: string;
  orderNumber: string;
  orderStatus: OrderStatus;
  paymentMethod: string;
  grandTotalPaise: number;
  customerName: string;
  customerPhone: string;
  city: string;
  deliverySlot: string;
  customerNote: string | null;
  createdAt: string;
  ageMinutes: number;
  slaState: 'ON_TIME' | 'AT_RISK' | 'BREACHED' | 'SCHEDULED';
  slotDate?: string | null;
  assignedDriverId: string | null;
  assignedDriver: { id: string; fullName: string; vehicleNumber: string } | null;
  items: Array<{
    id: string;
    variantId: string;
    productName: string;
    variantLabel: string;
    sku: string;
    quantity: number;
    binLocation: string | null;
    stockQty: number | null;
  }>;
}

interface FulfillmentData {
  queue: QueueItem[];
  drivers: Array<{ id: string; fullName: string; status: string; vehicleNumber: string }>;
  counts: {
    placed: number;
    confirmed: number;
    packed: number;
    outForDelivery: number;
    atRiskOrBreached: number;
  };
}

const NEXT_STEP: Partial<Record<OrderStatus, { status: OrderStatus; label: string }>> = {
  PLACED: { status: 'CONFIRMED', label: 'Start Picking' },
  CONFIRMED: { status: 'PACKED', label: 'Mark Packed' },
  PACKED: { status: 'OUT_FOR_DELIVERY', label: 'Dispatch Rider' },
  OUT_FOR_DELIVERY: { status: 'DELIVERED', label: 'Mark Delivered' },
};

export function AdminFulfillmentPage() {
  const { showToast } = useApp();
  const [data, setData] = useState<FulfillmentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pickedMap, setPickedMap] = useState<Record<string, boolean>>({});

  const load = async () => {
    setLoading(true);
    try {
      setData(await apiFetch<FulfillmentData>('/api/v1/admin/fulfillment', { requireAuth: true }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load fulfillment queue.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const advanceOrder = async (orderId: string, nextStatus: OrderStatus) => {
    setBusyId(orderId);
    try {
      await apiFetch(`/api/v1/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ status: nextStatus, note: `Updated via Dark-Store Fulfillment Board` }),
      });
      showToast(`Order moved to ${ORDER_STATUS_LABELS[nextStatus]}`);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not advance order.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const assignDriver = async (orderId: string, driverId: string) => {
    setBusyId(orderId);
    try {
      await apiFetch(`/api/v1/admin/orders/${orderId}/assign-driver`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ driverId: driverId || null }),
      });
      showToast(driverId ? 'Rider assigned' : 'Rider unassigned');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Assignment failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const togglePicked = (itemId: string) => {
    setPickedMap((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const counts = data?.counts ?? { placed: 0, confirmed: 0, packed: 0, outForDelivery: 0, atRiskOrBreached: 0 };

  return (
    <AdminLayout
      title="Fulfillment Queue & Live SLA"
      actions={
        <Button size="sm" variant="outline" onClick={() => void load()}>
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh</span>
        </Button>
      }
    >
      {/* KPI Bar */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[
          { label: 'New / Placed', value: counts.placed, tone: 'text-ink' },
          { label: 'Picking Now', value: counts.confirmed, tone: 'text-warning' },
          { label: 'Packed & Ready', value: counts.packed, tone: 'text-ink' },
          { label: 'Out for Delivery', value: counts.outForDelivery, tone: 'text-success' },
          { label: 'SLA Watch / Late', value: counts.atRiskOrBreached, tone: counts.atRiskOrBreached > 0 ? 'text-danger' : 'text-success' },
        ].map((k) => (
          <div key={k.label} className="rounded-2xl border border-border bg-bg-surface p-4">
            <div className="text-xs font-medium text-text-secondary">{k.label}</div>
            <div className={`mt-1.5 text-2xl font-extrabold tabular-nums ${k.tone}`}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Queue Cards */}
      <div className="mt-6 space-y-4">
        {loading ? (
          <div className="h-44 animate-pulse rounded-2xl bg-bg-surface" />
        ) : !data || data.queue.length === 0 ? (
          <div className="rounded-2xl border border-border bg-bg-surface p-12 text-center">
            <PackageCheck className="mx-auto h-8 w-8 text-success" />
            <div className="mt-3 text-base font-bold text-ink">All active orders fulfilled</div>
            <p className="mt-1 text-xs text-text-secondary">New storefront orders appear here automatically sorted by SLA priority.</p>
          </div>
        ) : (
          data.queue.map((o) => {
            const next = NEXT_STEP[o.orderStatus];
            const pickedCount = o.items.filter((it) => pickedMap[it.id]).length;
            const slaTone =
              o.slaState === 'BREACHED' ? 'danger' : o.slaState === 'AT_RISK' ? 'warning' : o.slaState === 'SCHEDULED' ? 'neutral' : 'success';
            const slaLabel =
              o.slaState === 'SCHEDULED'
                ? `Scheduled · ${o.slotDate ? new Date(`${o.slotDate}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'later'}`
                : o.slaState === 'BREACHED'
                ? `SLA Breached · ${o.ageMinutes}m`
                : o.slaState === 'AT_RISK'
                  ? `At Risk · ${o.ageMinutes}m`
                  : `On Time · ${o.ageMinutes}m`;

            return (
              <div key={o.id} className="rounded-2xl border border-border bg-bg-surface p-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Link to={`/admin/orders/${o.id}`} className="font-mono text-base font-extrabold text-ink hover:underline">
                        {o.orderNumber}
                      </Link>
                      <StatusText tone={slaTone} label={slaLabel} />
                      <StatusText
                        tone={o.orderStatus === 'OUT_FOR_DELIVERY' ? 'success' : 'warning'}
                        label={ORDER_STATUS_LABELS[o.orderStatus]}
                      />
                    </div>
                    <div className="mt-1 text-xs text-text-secondary">
                      <strong className="text-ink">{o.customerName}</strong> · {o.city} · {o.deliverySlot} · {o.paymentMethod} ({formatINR(o.grandTotalPaise)})
                    </div>
                    {o.customerNote && (
                      <div className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg bg-warning-soft px-2.5 py-1 text-[11px] font-medium text-ink">
                        <AlertTriangle className="h-3 w-3 text-warning" />
                        Note: {o.customerNote}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5 text-text-secondary" />
                      <select
                        disabled={busyId === o.id}
                        value={o.assignedDriverId ?? ''}
                        onChange={(e) => void assignDriver(o.id, e.target.value)}
                        className="h-9 rounded-xl border border-border bg-bg-surface px-2.5 text-xs font-semibold focus:border-ink focus:outline-none"
                      >
                        <option value="">Assign rider…</option>
                        {data.drivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.fullName} ({d.status.replace('_', ' ')})
                          </option>
                        ))}
                      </select>
                    </div>
                    {next && (
                      <Button size="sm" variant="dark" loading={busyId === o.id} onClick={() => void advanceOrder(o.id, next.status)}>
                        {next.label}
                      </Button>
                    )}
                  </div>
                </div>

                {/* Picker Bin Checklist */}
                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between text-xs text-text-secondary">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                      <Clock className="h-3.5 w-3.5" />
                      Picker Checklist (Sorted by Aisle / Bin Location)
                    </span>
                    <span className="tabular-nums font-semibold">
                      {pickedCount} / {o.items.length} picked
                    </span>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {o.items.map((it) => {
                      const checked = Boolean(pickedMap[it.id]);
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => togglePicked(it.id)}
                          className={`flex items-start gap-2.5 rounded-xl border p-3 text-left text-xs transition-colors ${
                            checked
                              ? 'border-success/40 bg-success-soft/60'
                              : 'border-border bg-bg-page hover:border-ink/40'
                          }`}
                        >
                          {checked ? (
                            <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                          ) : (
                            <Square className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`truncate font-bold ${checked ? 'line-through text-text-secondary' : 'text-ink'}`}>
                                {it.productName}
                              </span>
                              <span className="shrink-0 font-mono font-extrabold text-ink">×{it.quantity}</span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-text-secondary">
                              <span>{it.variantLabel}</span>
                              <span className="rounded bg-ink px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand">
                                {it.binLocation || 'A1-01'}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </AdminLayout>
  );
}
