import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Headphones,
  History,
  IndianRupee,
  Package,
  PackageCheck,
  Receipt,
  Sparkles,
  Tag,
  TrendingUp,
  Truck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../../lib/api.ts';
import { formatDate, formatDateTime, formatINR, paiseToRupees } from '../../lib/format.ts';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type OrderStatus } from '../../../shared/constants.ts';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { StatusText } from '../../components/ui/Primitives.tsx';
import type { OrderRecord } from '../../types.ts';

interface OverviewData {
  totals: { totalOrders: number; totalRevenuePaise: number; avgOrderPaise: number };
  customerCount: number;
  lowStockCount: number;
  totalProductsCount: number;
  totalVariantsCount: number;
  activeCouponsCount: number;
  timeSeries: Array<{ period: string; orderCount: number; revenuePaise: number }>;
  bestSellers: Array<{ productId: string; productName: string; categoryName: string; unitsSold: number; revenuePaise: number }>;
  byCategory: Array<{ categoryName: string; unitsSold: number; revenuePaise: number }>;
  lowStock: Array<{ variantId: string; sku: string; productName: string; variantLabel: string; stockQty: number; lowStockThreshold: number }>;
  orderStatusCounts: Array<{ status: string; count: number }>;
  paymentBreakdown: Array<{ method: string; count: number; revenuePaise: number }>;
  recentOrders: OrderRecord[];
  recentActivity: Array<{ id: string; action: string; entityType: string; entityId: string | null; createdAt: string; actorName: string }>;
  driverStats: { total: number; available: number; onDelivery: number; offDuty: number };
  supportStats: {
    total: number;
    open: number;
    resolved: number;
    refunds: number;
    complaints: number;
    queries: number;
    totalRefundedPaise: number;
  };
  integrations: { razorpayConfigured: boolean; whatsappMode: string; whatsappLiveConfigured: boolean };
}

const PIE_COLORS = ['#16a34a', '#facc15', '#171717', '#ea580c', '#dc2626', '#737373'];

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

  const revenueChartData = (data?.timeSeries ?? []).map((t) => ({
    period: t.period.slice(5),
    revenue: Math.round(t.revenuePaise / 100),
    orders: t.orderCount,
  }));

  const categoryChartData = (data?.byCategory ?? []).slice(0, 7).map((c) => ({
    name: c.categoryName.length > 14 ? `${c.categoryName.slice(0, 14)}…` : c.categoryName,
    revenue: Math.round(c.revenuePaise / 100),
    units: c.unitsSold,
  }));

  const statusChartData = (data?.orderStatusCounts ?? []).map((s) => ({
    name: ORDER_STATUS_LABELS[s.status as OrderStatus] ?? s.status,
    value: s.count,
  }));

  const totalPaymentRevenue = (data?.paymentBreakdown ?? []).reduce((a, b) => a + b.revenuePaise, 0);

  return (
    <AdminLayout title="Dashboard Overview">
      {error && (
        <div className="mb-5 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</div>
      )}

      {/* Primary KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          {
            label: 'Revenue (14d)',
            value: data ? formatINR(data.totals.totalRevenuePaise) : '—',
            sub: data ? `${data.totals.totalOrders} completed orders` : 'Loading…',
            icon: IndianRupee,
          },
          {
            label: 'Average Order Value',
            value: data ? formatINR(data.totals.avgOrderPaise) : '—',
            sub: data ? `${data.activeCouponsCount} active coupons` : 'Loading…',
            icon: TrendingUp,
          },
          {
            label: 'Customers',
            value: data ? String(data.customerCount) : '—',
            sub: 'Excludes owner & staff',
            icon: Users,
          },
          {
            label: 'Low-Stock SKUs',
            value: data ? String(data.lowStockCount) : '—',
            sub: data ? `${data.totalProductsCount} products · ${data.totalVariantsCount} SKUs` : 'Loading…',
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
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{kpi.value}</div>
              <div className="mt-1 text-xs text-text-secondary">{kpi.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Operations Snapshot Row */}
      {data && (
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <Link
            to="/admin/drivers"
            className="flex items-center justify-between rounded-2xl border border-border bg-bg-surface p-4 transition-colors hover:border-ink"
          >
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                <Truck className="h-3.5 w-3.5" />
                Delivery Fleet
              </div>
              <div className="mt-1 text-lg font-extrabold tabular-nums text-ink">
                {data.driverStats.available} <span className="text-xs font-medium text-text-secondary">available / {data.driverStats.total} riders</span>
              </div>
              <div className="mt-0.5 text-xs text-text-secondary">
                {data.driverStats.onDelivery} on delivery · {data.driverStats.offDuty} off duty
              </div>
            </div>
            <span className="text-xs font-bold text-ink">→</span>
          </Link>

          <Link
            to="/admin/support"
            className="flex items-center justify-between rounded-2xl border border-border bg-bg-surface p-4 transition-colors hover:border-ink"
          >
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
                <Headphones className="h-3.5 w-3.5" />
                Support &amp; Refunds
              </div>
              <div className="mt-1 text-lg font-extrabold tabular-nums text-ink">
                {data.supportStats.open} <span className="text-xs font-medium text-text-secondary">open tickets</span>
              </div>
              <div className="mt-0.5 text-xs text-text-secondary">
                {data.supportStats.refunds} refunds ({formatINR(data.supportStats.totalRefundedPaise)} settled) · {data.supportStats.complaints} complaints
              </div>
            </div>
            <span className="text-xs font-bold text-ink">→</span>
          </Link>

          <div className="rounded-2xl border border-border bg-bg-surface p-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-text-secondary">
              <Tag className="h-3.5 w-3.5" />
              Payment Split (All Time)
            </div>
            <div className="mt-2 space-y-1.5">
              {data.paymentBreakdown.map((p) => {
                const pct = totalPaymentRevenue > 0 ? Math.round((p.revenuePaise / totalPaymentRevenue) * 100) : 0;
                return (
                  <div key={p.method} className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-semibold text-ink">{p.method === 'RAZORPAY' ? 'Online / UPI' : 'Cash on Delivery'}</span>
                    <span className="text-text-secondary">{p.count} orders · <strong className="text-ink">{pct}%</strong></span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Command Center Quick Links */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          { to: '/admin/fulfillment', label: 'Fulfillment & SLA', sub: 'Pick lists & timers', icon: PackageCheck },
          { to: '/admin/inventory', label: 'Batches & Demand', sub: 'FEFO expiry & bins', icon: CalendarClock },
          { to: '/admin/suppliers', label: 'Suppliers & POs', sub: 'Vendors & GRN stock', icon: Building2 },
          { to: '/admin/finance', label: 'Finance & GST', sub: 'Tax slabs & COD cash', icon: Receipt },
          { to: '/admin/growth', label: 'Growth & Merch', sub: 'RFM, banners & RBAC', icon: Sparkles },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className="group rounded-2xl border border-border bg-bg-surface p-3.5 transition-colors hover:border-ink"
            >
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <Icon className="h-4 w-4 text-ink" />
                <span className="text-xs font-bold text-text-secondary transition-transform group-hover:translate-x-0.5 group-hover:text-ink">
                  →
                </span>
              </div>
              <div className="mt-2 text-xs font-bold text-ink">{item.label}</div>
              <div className="text-[11px] text-text-secondary">{item.sub}</div>
            </Link>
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

      {/* Charts Row 1: Revenue Bar + Order Status Donut */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-border bg-bg-surface p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 className="text-base font-bold text-ink">Sales Revenue (Last 14 Days)</h2>
            <Link to="/admin/reports" className="inline-flex min-h-[32px] items-center text-xs font-semibold text-ink hover:underline">
              Full Reports →
            </Link>
          </div>
          <div className="mt-4 h-64">
            {loading ? (
              <div className="h-full animate-pulse rounded-xl bg-bg-muted" />
            ) : revenueChartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-text-secondary">
                No completed sales yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={revenueChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 12, fill: '#737373' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#737373' }} />
                  <Tooltip formatter={(v: unknown) => [`₹${Number(v).toLocaleString('en-IN')}`, 'Revenue']} />
                  <Bar dataKey="revenue" fill="#facc15" stroke="#171717" strokeWidth={1} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-bg-surface p-5 lg:col-span-4">
          <h2 className="text-base font-bold text-ink">Orders by Status</h2>
          <div className="mt-4 h-52">
            {loading || statusChartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-text-secondary">
                {loading ? 'Loading…' : 'No orders yet.'}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={statusChartData} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78} paddingAngle={3}>
                    {statusChartData.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-text-secondary">
            {statusChartData.map((s, idx) => (
              <span key={s.name} className="inline-flex items-center gap-1.5 tabular-nums">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }} />
                {s.name}: <strong className="text-ink">{s.value}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Charts Row 2: Revenue by Category + Recent Activity Feed */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-border bg-bg-surface p-5 lg:col-span-7">
          <h2 className="text-base font-bold text-ink">Top Categories by Revenue (14d)</h2>
          <div className="mt-4 h-64">
            {loading || categoryChartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-text-secondary">
                {loading ? 'Loading…' : 'No category data yet.'}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryChartData} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: '#737373' }} />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11, fill: '#171717' }} />
                  <Tooltip formatter={(v: unknown) => [`₹${Number(v).toLocaleString('en-IN')}`, 'Revenue']} />
                  <Bar dataKey="revenue" fill="#171717" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-bg-surface p-5 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 className="flex items-center gap-1.5 text-base font-bold text-ink">
              <History className="h-4 w-4 text-text-secondary" />
              Recent Admin Activity
            </h2>
            <Link to="/admin/activity" className="inline-flex min-h-[32px] items-center text-xs font-semibold text-ink hover:underline">
              All Logs →
            </Link>
          </div>
          <div className="mt-4 space-y-2.5">
            {!data || data.recentActivity.length === 0 ? (
              <p className="py-6 text-center text-sm text-text-secondary">No admin actions recorded yet.</p>
            ) : (
              data.recentActivity.slice(0, 6).map((a) => (
                <div key={a.id} className="flex items-start justify-between gap-3 rounded-xl bg-bg-page px-3.5 py-2.5 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-ink">{a.action}</div>
                    <div className="text-text-secondary">
                      {a.actorName} · {a.entityType}
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] text-text-secondary">{formatDateTime(a.createdAt)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Low Stock + Best Sellers */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-border bg-bg-surface p-5 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h2 className="text-base font-bold text-ink">Low-Stock Alerts</h2>
            <Link to="/admin/products?lowStock=true" className="inline-flex min-h-[32px] items-center text-xs font-semibold text-ink hover:underline">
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

        <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface lg:col-span-7">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-base font-bold text-ink">Best-Selling Products</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-sm">
              <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
                <tr>
                  <th className="px-5 py-3">Product</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3 text-right">Units</th>
                  <th className="px-5 py-3 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {!data || data.bestSellers.length === 0 ? (
                  <tr><td colSpan={4} className="px-5 py-8 text-center text-text-secondary">No sales recorded yet.</td></tr>
                ) : (
                  data.bestSellers.slice(0, 6).map((b) => (
                    <tr key={b.productId}>
                      <td className="px-5 py-2.5 font-medium text-ink">{b.productName}</td>
                      <td className="px-5 py-2.5 text-text-secondary">{b.categoryName}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{b.unitsSold}</td>
                      <td className="px-5 py-2.5 text-right font-semibold tabular-nums">
                        ₹{paiseToRupees(b.revenuePaise).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Orders */}
      <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-bg-surface">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-base font-bold text-ink">Recent Orders</h2>
          <Link to="/admin/orders" className="inline-flex min-h-[32px] items-center text-xs font-semibold text-ink hover:underline">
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
    </AdminLayout>
  );
}
