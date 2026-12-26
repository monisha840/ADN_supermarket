import React, { useEffect, useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch, downloadAuthenticatedFile } from '../../lib/api.ts';
import { formatINR, paiseToRupees } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button } from '../../components/ui/Primitives.tsx';

interface ReportPayload {
  range: string;
  from: string;
  to: string;
  totals: { totalOrders: number; totalRevenuePaise: number; avgOrderPaise: number };
  timeSeries: Array<{ period: string; orderCount: number; revenuePaise: number }>;
  bestSellers: Array<{ productId: string; productName: string; categoryName: string; unitsSold: number; revenuePaise: number }>;
  byCategory: Array<{ categoryName: string; unitsSold: number; revenuePaise: number }>;
  lowStock: Array<{ variantId: string; sku: string; productName: string; variantLabel: string; stockQty: number; lowStockThreshold: number }>;
}

export function AdminReportsPage() {
  const { showToast } = useApp();
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState<ReportPayload | null>(null);
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);

  const query = new URLSearchParams({ range, ...(from ? { from } : {}), ...(to ? { to } : {}) }).toString();

  useEffect(() => {
    apiFetch<ReportPayload>(`/api/v1/admin/reports/sales?${query}`, { requireAuth: true })
      .then(setData)
      .catch((err) => showToast(err instanceof Error ? err.message : 'Report load failed.', 'error'));
  }, [query]);

  const handleExport = async (type: 'xlsx' | 'pdf') => {
    setExporting(type);
    try {
      await downloadAuthenticatedFile(
        `/api/v1/admin/reports/export/${type}?${query}`,
        `yellomart-sales-${range}.${type}`,
      );
      showToast(`Exported ${type.toUpperCase()} report`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    } finally {
      setExporting(null);
    }
  };

  return (
    <AdminLayout
      title="Sales Reports & Exports"
      actions={
        <>
          <Button size="sm" variant="outline" loading={exporting === 'xlsx'} onClick={() => handleExport('xlsx')}>
            <FileSpreadsheet className="h-4 w-4" />
            Export Excel
          </Button>
          <Button size="sm" variant="dark" loading={exporting === 'pdf'} onClick={() => handleExport('pdf')}>
            <FileText className="h-4 w-4" />
            Export PDF
          </Button>
        </>
      }
    >
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-bg-surface p-4">
        <div className="flex gap-1 rounded-xl bg-bg-muted p-1">
          {(['daily', 'weekly', 'monthly'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`h-8 rounded-lg px-3.5 text-xs font-semibold capitalize ${
                range === r ? 'bg-ink text-white' : 'text-text-secondary hover:text-ink'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-9 rounded-xl border border-border px-3 text-xs" aria-label="From date" />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-9 rounded-xl border border-border px-3 text-xs" aria-label="To date" />
      </div>

      {data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="text-xs text-text-secondary">Total Orders</div>
              <div className="mt-1 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{data.totals.totalOrders}</div>
            </div>
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="text-xs text-text-secondary">Total Revenue</div>
              <div className="mt-1 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{formatINR(data.totals.totalRevenuePaise)}</div>
            </div>
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="text-xs text-text-secondary">Average Order Value</div>
              <div className="mt-1 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{formatINR(data.totals.avgOrderPaise)}</div>
            </div>
          </div>

          <div className="mt-6 rounded-2xl border border-border bg-bg-surface p-5">
            <h2 className="text-base font-bold text-ink">Revenue Trend ({range})</h2>
            <div className="mt-4 h-64">
              {data.timeSeries.length === 0 ? (
                <div className="flex h-full items-center justify-center text-sm text-text-secondary">
                  No sales recorded in the selected window.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.timeSeries.map((t) => ({ period: t.period, revenue: paiseToRupees(t.revenuePaise) }))}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
                    <XAxis dataKey="period" tick={{ fontSize: 12, fill: '#737373' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#737373' }} />
                    <Tooltip formatter={(v: unknown) => [`₹${Number(v)}`, 'Revenue']} />
                    <Bar dataKey="revenue" fill="#facc15" stroke="#171717" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
              <div className="border-b border-border px-5 py-4 text-base font-bold text-ink">Sales by Category</div>
              <table className="w-full text-left text-sm">
                <thead className="bg-bg-muted text-xs text-text-secondary">
                  <tr><th className="px-5 py-2.5">Category</th><th className="px-5 py-2.5 text-right">Units</th><th className="px-5 py-2.5 text-right">Revenue</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.byCategory.length === 0 ? (
                    <tr><td colSpan={3} className="px-5 py-6 text-center text-text-secondary">No category sales yet.</td></tr>
                  ) : data.byCategory.map((c) => (
                    <tr key={c.categoryName}>
                      <td className="px-5 py-2.5 font-medium">{c.categoryName}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{c.unitsSold}</td>
                      <td className="px-5 py-2.5 text-right font-semibold tabular-nums">{formatINR(c.revenuePaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
              <div className="border-b border-border px-5 py-4 text-base font-bold text-ink">Low-Stock Report</div>
              <table className="w-full text-left text-sm">
                <thead className="bg-bg-muted text-xs text-text-secondary">
                  <tr><th className="px-5 py-2.5">SKU</th><th className="px-5 py-2.5">Item</th><th className="px-5 py-2.5 text-right">Stock</th></tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.lowStock.length === 0 ? (
                    <tr><td colSpan={3} className="px-5 py-6 text-center text-text-secondary">No low-stock alerts.</td></tr>
                  ) : data.lowStock.map((s) => (
                    <tr key={s.variantId}>
                      <td className="px-5 py-2.5 font-mono text-xs">{s.sku}</td>
                      <td className="px-5 py-2.5">{s.productName} ({s.variantLabel})</td>
                      <td className="px-5 py-2.5 text-right font-bold tabular-nums text-warning">{s.stockQty}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </AdminLayout>
  );
}
