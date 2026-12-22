import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, IndianRupee, Package, ShoppingCart, Users } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch } from '../../lib/api.ts';
import { formatDate, formatINR, paiseToRupees } from '../../lib/format.ts';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../../../shared/constants.ts';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { StatusText } from '../../components/ui/Primitives.tsx';
import type { OrderRecord } from '../../types.ts';

interface OverviewData {
  totals: { totalOrders: number; totalRevenuePaise: number; avgOrderPaise: number };
  customerCount: number;
  lowStockCount: number;
  timeSeries: Array<{ period: string; orderCount: number; revenuePaise: number }>;
  bestSellers: Array<{ productId: string; productName: string; categoryName: string; unitsSold: number; revenuePaise: number }>;
  lowStock: Array<{ variantId: string; sku: string; productName: string; variantLabel: string; stockQty: number; lowStockThreshold: number }>;
  recentOrders: OrderRecord[];
  integrations: { razorpayConfigured: boolean; whatsappMode: string; whatsappLiveConfigured: boolean };
}

export function AdminOverviewPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<OverviewData>('/api/v1/admin/overview', { requireAuth: true })
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard.'))
      .finally(() => setLoading(false));
  }, []);

  const chartData = (data?.timeSeries ?? []).map((t) => ({
    period: t.period.slice(5),
    revenue: Math.round(t.revenuePaise / 100),
    orders: t.orderCount,
  }));

  return (
    <AdminLayout title="Dashboard Overview">
      {error && (
        <div className="mb-5 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          {
            label: 'Revenue (14d)',
            value: data ? formatINR(data.totals.totalRevenuePaise) : '—',
            icon: IndianRupee,
          },
          {
            label: 'Orders (14d)',
            value: data ? String(data.totals.totalOrders) : '—',
            icon: ShoppingCart,
          },
          {
            label: 'Customers',
            value: data ? String(data.customerCount) : '—',
            icon: Users,
          },
          {
            label: 'Low-Stock SKUs',
            value: data ? String(data.lowStockCount) : '—',
            icon: AlertTriangle,
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="flex items-center justify-between text-xs font-medium text-text-secondary">
                <span>{kpi.label}</span>
                <Icon className="h-4 w-4" />
              </div>
              <div className="mt-2 text-2xl font-extrabold tabular-nums text-ink">{kpi.value}</div>
            </div>
          );
        })}
      </div>

      {/* Integration Status Notice */}
      {data && (
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 rounded-xl border border-border bg-bg-surface px-5 py-3 text-xs text-text-secondary">
          <span>
            Razorpay:{' '}
            <strong className={data.integrations.razorpayConfigured ? 'text-success' : 'text-warning'}>
              {data.integrations.razorpayConfigured ? 'Configured' : 'Not configured (COD active)'}
            </strong>
          </span>
          <span>
            WhatsApp:{' '}
            <strong className={data.integrations.whatsappLiveConfigured ? 'text-success' : 'text-warning'}>
              {data.integrations.whatsappLiveConfigured ? 'Live Cloud API' : 'Mock adapter (logs only)'}
            </strong>
          </span>
        </div>
      )}

      {/* Sales Chart & Low Stock */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-border bg-bg-surface p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">Sales Revenue (Last 14 Days)</h2>
            <Link to="/admin/reports" className="text-xs font-semibold text-ink hover:underline">
              Full Reports →
            </Link>
          </div>
          <div className="mt-4 h-64">
            {loading ? (
              <div className="h-full animate-pulse rounded-xl bg-bg-muted" />
            ) : chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-text-secondary">
                No completed sales yet. Orders placed in the storefront will chart here automatically.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 12, fill: '#737373' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#737373' }} />
                  <Tooltip formatter={(v: unknown) => [`₹${Number(v)}`, 'Revenue']} />
                  <Bar dataKey="revenue" fill="#facc15" stroke="#171717" strokeWidth={1} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-bg-surface p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-ink">Low-Stock Alerts</h2>
            <Link to="/admin/products?lowStock=true" className="text-xs font-semibold text-ink hover:underline">
              Quick Restock →
            </Link>
          </div>
          <div className="mt-4 space-y-2.5">
            {!data || data.lowStock.length === 0 ? (
              <p className="py-6 text-center text-sm text-text-secondary">All active variants are above their threshold.</p>
            ) : (
              data.lowStock.slice(0, 6).map((s) => (
                <div key={s.variantId} className="flex items-center justify-between rounded-xl bg-bg-page px-3.5 py-2.5 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-ink">{s.productName}</div>
                    <div className="font-mono text-xs text-text-secondary">
                      {s.sku} · {s.variantLabel}
                    </div>
                  </div>
                  <StatusText tone={s.stockQty === 0 ? 'danger' : 'warning'} label={`${s.stockQty} left`} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Orders */}
      <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-bg-surface">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-base font-bold text-ink">Recent Orders</h2>
          <Link to="/admin/orders" className="text-xs font-semibold text-ink hover:underline">
            View all →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
              <tr>
                <th className="px-5 py-3">Order</th>
                <th className="px-5 py-3">Customer</th>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3">Payment</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {!data || data.recentOrders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-text-secondary">
                    <Package className="mx-auto mb-2 h-6 w-6 opacity-40" />
                    <div className="font-semibold text-ink">No orders placed yet</div>
                    <p className="mt-1 text-xs">
                      Place a test COD order from the <Link to="/" className="font-semibold text-ink underline">storefront</Link> to see live revenue charts, tracking, and WhatsApp outbox events populate here.
                    </p>
                  </td>
                </tr>
              ) : (
                data.recentOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-bg-page">
                    <td className="px-5 py-3 font-mono font-semibold text-ink">
                      <Link to={`/admin/orders/${o.id}`} className="hover:underline">
                        {o.orderNumber}
                      </Link>
                    </td>
                    <td className="px-5 py-3">{o.customerSnapshot.name}</td>
                    <td className="px-5 py-3 text-text-secondary">{formatDate(o.createdAt)}</td>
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
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Best Sellers */}
      {data && data.bestSellers.length > 0 && (
        <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-bg-surface">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-base font-bold text-ink">Best-Selling Products</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
                <tr>
                  <th className="px-5 py-3">Product</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3 text-right">Units Sold</th>
                  <th className="px-5 py-3 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.bestSellers.map((b) => (
                  <tr key={b.productId}>
                    <td className="px-5 py-3 font-medium text-ink">{b.productName}</td>
                    <td className="px-5 py-3 text-text-secondary">{b.categoryName}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{b.unitsSold}</td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums">
                      ₹{paiseToRupees(b.revenuePaise).toLocaleString('en-IN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
