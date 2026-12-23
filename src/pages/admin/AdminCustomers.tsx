import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../lib/api.ts';
import { formatDate, formatINR } from '../../lib/format.ts';
import { ORDER_STATUS_LABELS } from '../../../shared/constants.ts';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button } from '../../components/ui/Primitives.tsx';
import type { OrderRecord } from '../../types.ts';

interface CustomerRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  createdAt: string;
  orderCount: number;
  totalSpentPaise: number;
}

export function AdminCustomersPage() {
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [selected, setSelected] = useState<CustomerRow | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<CustomerRow[]>('/api/v1/admin/customers', { requireAuth: true })
      .then(setCustomers)
      .finally(() => setLoading(false));
  }, []);

  const viewOrders = async (c: CustomerRow) => {
    setSelected(c);
    setOrders(await apiFetch<OrderRecord[]>(`/api/v1/admin/customers/${c.id}/orders`, { requireAuth: true }));
  };

  return (
    <AdminLayout title="Customers">
      <div className="mb-4 rounded-xl border border-border bg-bg-surface px-4 py-2.5 text-xs text-text-secondary">
        Showing <strong className="text-ink">customer accounts only</strong> — owner &amp; staff admin accounts are automatically excluded from this list and spend totals.
      </div>
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface lg:col-span-8">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
                <tr>
                  <th className="px-5 py-3">Customer</th>
                  <th className="px-5 py-3">Joined</th>
                  <th className="px-5 py-3 text-right">Orders</th>
                  <th className="px-5 py-3 text-right">Total Spend</th>
                  <th className="px-5 py-3 text-right">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr><td colSpan={5} className="px-5 py-8 text-center text-text-secondary">Loading customers…</td></tr>
                ) : (
                  customers.map((c) => (
                    <tr key={c.id} className="hover:bg-bg-page">
                      <td className="px-5 py-3">
                        <div className="font-semibold text-ink">{c.fullName}</div>
                        <div className="text-xs text-text-secondary">{c.email}{c.phone ? ` · ${c.phone}` : ''}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-text-secondary">{formatDate(c.createdAt)}</td>
                      <td className="px-5 py-3 text-right tabular-nums">{c.orderCount}</td>
                      <td className="px-5 py-3 text-right font-bold tabular-nums">{formatINR(c.totalSpentPaise)}</td>
                      <td className="px-5 py-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => viewOrders(c)}>View</Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <aside className="rounded-2xl border border-border bg-bg-surface p-5 lg:col-span-4">
          <h2 className="text-base font-bold text-ink">
            {selected ? `${selected.fullName}'s Orders` : 'Order History'}
          </h2>
          {!selected ? (
            <p className="mt-3 text-sm text-text-secondary">Select a customer to view their past orders and spend.</p>
          ) : orders.length === 0 ? (
            <p className="mt-3 text-sm text-text-secondary">No orders placed yet.</p>
          ) : (
            <ul className="mt-4 divide-y divide-border text-sm">
              {orders.map((o) => (
                <li key={o.id} className="py-3">
                  <div className="flex justify-between">
                    <Link to={`/admin/orders/${o.id}`} className="font-mono font-semibold text-ink hover:underline">
                      {o.orderNumber}
                    </Link>
                    <span className="font-bold tabular-nums">{formatINR(o.grandTotalPaise)}</span>
                  </div>
                  <div className="mt-0.5 text-xs text-text-secondary">
                    {formatDate(o.createdAt)} · {ORDER_STATUS_LABELS[o.orderStatus]}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </AdminLayout>
  );
}
