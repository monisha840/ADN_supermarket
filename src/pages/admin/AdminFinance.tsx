import React, { useEffect, useState } from 'react';
import { Banknote, Download, IndianRupee, Receipt, RefreshCcw, ShieldCheck } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch, downloadAuthenticatedFile } from '../../lib/api.ts';
import { formatINR } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button } from '../../components/ui/Primitives.tsx';

interface FinanceData {
  gstSlabs: Array<{
    gstRatePercent: number;
    unitsSold: number;
    grossPaise: number;
    taxablePaise: number;
    cgstPaise: number;
    sgstPaise: number;
    totalGstPaise: number;
  }>;
  totals: {
    grossPaise: number;
    taxablePaise: number;
    totalGstPaise: number;
    razorpayGrossPaise: number;
    razorpayOrderCount: number;
    estGatewayFeePaise: number;
    refundsCount: number;
    refundsPaise: number;
    codPendingPaise: number;
    codCollectedPaise: number;
  };
  codByDriver: Array<{
    driverId: string;
    driverName: string;
    vehicleNumber: string;
    zone: string;
    codPendingPaise: number;
    codCollectedPaise: number;
    codOrderCount: number;
  }>;
}

export function AdminFinancePage() {
  const { showToast } = useApp();
  const [data, setData] = useState<FinanceData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<FinanceData>('/api/v1/admin/finance', { requireAuth: true })
      .then(setData)
      .catch((err) => showToast(err instanceof Error ? err.message : 'Unable to load finance data.', 'error'))
      .finally(() => setLoading(false));
  }, []);

  const exportGst = async () => {
    try {
      await downloadAuthenticatedFile(
        '/api/v1/admin/finance/export-gst',
        `yellomart-gst-ledger-${new Date().toISOString().slice(0, 10)}.xlsx`,
      );
      showToast('GST sales ledger exported');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const chartData = (data?.gstSlabs ?? []).map((s) => ({
    slab: `${s.gstRatePercent}% GST`,
    taxable: Math.round(s.taxablePaise / 100),
    tax: Math.round(s.totalGstPaise / 100),
  }));

  return (
    <AdminLayout
      title="Finance, GST Ledger & Reconciliation"
      actions={
        <Button size="sm" onClick={() => void exportGst()}>
          <Download className="h-4 w-4" />
          <span>Export GST XLSX</span>
        </Button>
      }
    >
      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs text-text-secondary">
            <span>Gross Taxable Sales</span>
            <IndianRupee className="h-4 w-4" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">
            {data ? formatINR(data.totals.grossPaise) : '—'}
          </div>
          <div className="mt-1 text-xs text-text-secondary tabular-nums">
            GST included: {data ? formatINR(data.totals.totalGstPaise) : '—'}
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs text-text-secondary">
            <span>Online / Razorpay</span>
            <ShieldCheck className="h-4 w-4 text-success" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">
            {data ? formatINR(data.totals.razorpayGrossPaise) : '—'}
          </div>
          <div className="mt-1 text-xs text-text-secondary tabular-nums">
            Est. 2% fee: {data ? formatINR(data.totals.estGatewayFeePaise) : '—'}
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs text-text-secondary">
            <span>COD Cash Collected</span>
            <Banknote className="h-4 w-4 text-success" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-success">
            {data ? formatINR(data.totals.codCollectedPaise) : '—'}
          </div>
          <div className="mt-1 text-xs text-text-secondary tabular-nums">
            Pending handover: {data ? formatINR(data.totals.codPendingPaise) : '—'}
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs text-text-secondary">
            <span>Refunds Settled</span>
            <RefreshCcw className="h-4 w-4 text-warning" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">
            {data ? formatINR(data.totals.refundsPaise) : '—'}
          </div>
          <div className="mt-1 text-xs text-text-secondary tabular-nums">
            {data?.totals.refundsCount ?? 0} settled tickets
          </div>
        </div>
      </div>

      {/* GST Chart + Slab Table */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-border bg-bg-surface p-5 lg:col-span-5">
          <h2 className="flex items-center gap-2 text-base font-bold text-ink">
            <Receipt className="h-4 w-4" />
            GST Breakdown by Slab
          </h2>
          <div className="mt-4 h-64">
            {loading || chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-text-secondary">
                {loading ? 'Loading…' : 'No tax data yet.'}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e5e5" vertical={false} />
                  <XAxis dataKey="slab" tick={{ fontSize: 12, fill: '#737373' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#737373' }} />
                  <Tooltip formatter={(v: unknown) => [`₹${Number(v).toLocaleString('en-IN')}`]} />
                  <Bar dataKey="taxable" name="Taxable Value" fill="#171717" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="tax" name="GST Tax" fill="#facc15" stroke="#171717" strokeWidth={1} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface lg:col-span-7">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-base font-bold text-ink">Tax Slab Ledger (CGST + SGST)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
                <tr>
                  <th className="px-5 py-3">GST Slab</th>
                  <th className="px-5 py-3 text-right">Units</th>
                  <th className="px-5 py-3 text-right">Taxable</th>
                  <th className="px-5 py-3 text-right">CGST</th>
                  <th className="px-5 py-3 text-right">SGST</th>
                  <th className="px-5 py-3 text-right">Gross</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {(data?.gstSlabs ?? []).map((s) => (
                  <tr key={s.gstRatePercent}>
                    <td className="px-5 py-3 font-bold text-ink">{s.gstRatePercent}%</td>
                    <td className="px-5 py-3 text-right">{s.unitsSold}</td>
                    <td className="px-5 py-3 text-right">{formatINR(s.taxablePaise)}</td>
                    <td className="px-5 py-3 text-right text-text-secondary">{formatINR(s.cgstPaise)}</td>
                    <td className="px-5 py-3 text-right text-text-secondary">{formatINR(s.sgstPaise)}</td>
                    <td className="px-5 py-3 text-right font-bold text-ink">{formatINR(s.grossPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Driver COD Cash-in-Hand Reconciliation */}
      <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-bg-surface">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-base font-bold text-ink">Driver COD Cash-in-Hand Reconciliation</h2>
          <p className="text-xs text-text-secondary">Verify pending cash collected by riders against settled store deposits.</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
              <tr>
                <th className="px-5 py-3">Driver</th>
                <th className="px-5 py-3">Zone</th>
                <th className="px-5 py-3 text-right">COD Orders</th>
                <th className="px-5 py-3 text-right">Settled / Collected</th>
                <th className="px-5 py-3 text-right">Pending Handover</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {(data?.codByDriver ?? []).map((d) => (
                <tr key={d.driverId} className="hover:bg-bg-page">
                  <td className="px-5 py-3">
                    <div className="font-semibold text-ink">{d.driverName}</div>
                    <div className="font-mono text-xs text-text-secondary">{d.vehicleNumber}</div>
                  </td>
                  <td className="px-5 py-3 text-xs text-text-secondary">{d.zone}</td>
                  <td className="px-5 py-3 text-right">{d.codOrderCount}</td>
                  <td className="px-5 py-3 text-right font-semibold text-success">{formatINR(d.codCollectedPaise)}</td>
                  <td className="px-5 py-3 text-right font-bold text-warning">
                    {d.codPendingPaise > 0 ? formatINR(d.codPendingPaise) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
