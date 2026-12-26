import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Flame,
  Package,
  Plus,
  Sparkles,
  TrendingDown,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatDate, formatINR } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, Field, inputClass, StatusText } from '../../components/ui/Primitives.tsx';

interface BatchRow {
  id: string;
  batchCode: string;
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  categoryName: string;
  sellingPricePaise: number;
  binLocation: string | null;
  supplierName: string | null;
  qtyReceived: number;
  qtyRemaining: number;
  expiryDate: string;
  daysLeft: number;
  clearanceDiscountPercent: number;
  status: string;
}

interface DemandItem {
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  categoryName: string;
  stockQty: number;
  lowStockThreshold: number;
  binLocation: string | null;
  gstRatePercent: number;
  unitsSold14d: number;
  revenue14dPaise: number;
  dailyVelocity: number;
  daysOfCover: number;
  suggestedReorderQty: number;
  riskLevel: 'STOCKOUT' | 'REORDER_NOW' | 'WATCH' | 'HEALTHY';
}

export function AdminInventoryOpsPage() {
  const { showToast } = useApp();
  const [tab, setTab] = useState<'batches' | 'demand'>('batches');
  const [batchesData, setBatchesData] = useState<{
    batches: BatchRow[];
    counts: { total: number; expired: number; expiringSoon48h: number; expiring7d: number; cleared: number };
  } | null>(null);
  const [demandData, setDemandData] = useState<{
    items: DemandItem[];
    summary: { stockouts: number; reorderNow: number; watch: number; healthy: number };
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const [batchModal, setBatchModal] = useState(false);
  const [suppliers, setSuppliers] = useState<Array<{ id: string; name: string }>>([]);
  const [batchForm, setBatchForm] = useState({
    variantId: '',
    supplierId: '',
    batchCode: '',
    qtyReceived: 30,
    expiryDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    incrementStock: true,
  });

  const [opsEdit, setOpsEdit] = useState<DemandItem | null>(null);
  const [opsForm, setOpsForm] = useState({ binLocation: '', gstRatePercent: 5 });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [b, d, s] = await Promise.all([
        apiFetch<typeof batchesData>('/api/v1/admin/batches', { requireAuth: true }),
        apiFetch<typeof demandData>('/api/v1/admin/inventory/demand', { requireAuth: true }),
        apiFetch<Array<{ id: string; name: string }>>('/api/v1/admin/suppliers', { requireAuth: true }),
      ]);
      setBatchesData(b);
      setDemandData(d);
      setSuppliers(s);
      if (d?.items[0] && !batchForm.variantId) {
        setBatchForm((prev) => ({ ...prev, variantId: d.items[0].variantId }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load inventory ops.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const applyClearance = async (batch: BatchRow, discount: number) => {
    try {
      await apiFetch(`/api/v1/admin/batches/${batch.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ clearanceDiscountPercent: discount, status: discount > 0 ? 'NEAR_EXPIRY' : batch.status }),
      });
      showToast(`Applied ${discount}% clearance markdown to ${batch.batchCode}`);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const markCleared = async (batch: BatchRow) => {
    try {
      await apiFetch(`/api/v1/admin/batches/${batch.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ status: 'CLEARED', qtyRemaining: 0 }),
      });
      showToast(`Batch ${batch.batchCode} marked cleared`, 'info');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const createBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/batches', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          ...batchForm,
          supplierId: batchForm.supplierId || null,
          qtyReceived: Number(batchForm.qtyReceived),
        }),
      });
      showToast('Batch added');
      setBatchModal(false);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add batch.', 'error');
    }
  };

  const saveVariantOps = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opsEdit) return;
    try {
      await apiFetch(`/api/v1/admin/variants/${opsEdit.variantId}/ops`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify(opsForm),
      });
      showToast(`Updated bin & GST slab for ${opsEdit.sku}`);
      setOpsEdit(null);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  return (
    <AdminLayout
      title="Batches, Expiry (FEFO) & Demand"
      actions={
        <Button
          size="sm"
          onClick={() => {
            setBatchForm((prev) => ({
              ...prev,
              batchCode: `YM-B26-${Math.floor(200 + Math.random() * 799)}`,
            }));
            setBatchModal(true);
          }}
        >
          <Plus className="h-4 w-4" />
          <span>Add Batch</span>
        </Button>
      }
    >
      {/* Tabs */}
      <div className="mb-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('batches')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
            tab === 'batches' ? 'border-ink bg-ink text-white' : 'border-border bg-bg-surface text-ink hover:bg-bg-muted'
          }`}
        >
          <CalendarClock className="h-4 w-4" />
          Expiry &amp; FEFO Batches ({batchesData?.counts.total ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setTab('demand')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
            tab === 'demand' ? 'border-ink bg-ink text-white' : 'border-border bg-bg-surface text-ink hover:bg-bg-muted'
          }`}
        >
          <TrendingDown className="h-4 w-4" />
          Demand &amp; Reorder Forecast ({demandData?.items.length ?? 0})
        </button>
      </div>

      {tab === 'batches' && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="flex items-center justify-between text-xs text-text-secondary">
                <span>Expired</span>
                <AlertTriangle className="h-4 w-4 text-danger" />
              </div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-danger">{batchesData?.counts.expired ?? 0}</div>
              <div className="mt-1 text-xs text-text-secondary">Remove from shelf immediately</div>
            </div>
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="flex items-center justify-between text-xs text-text-secondary">
                <span>Expiring in 48h</span>
                <Flame className="h-4 w-4 text-warning" />
              </div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-warning">{batchesData?.counts.expiringSoon48h ?? 0}</div>
              <div className="mt-1 text-xs text-text-secondary">Apply clearance markdown</div>
            </div>
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="flex items-center justify-between text-xs text-text-secondary">
                <span>Expiring in 3–7d</span>
                <CalendarClock className="h-4 w-4 text-ink" />
              </div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{batchesData?.counts.expiring7d ?? 0}</div>
              <div className="mt-1 text-xs text-text-secondary">Prioritize FEFO picking</div>
            </div>
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="flex items-center justify-between text-xs text-text-secondary">
                <span>Cleared / Written Off</span>
                <CheckCircle2 className="h-4 w-4 text-success" />
              </div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-success">{batchesData?.counts.cleared ?? 0}</div>
              <div className="mt-1 text-xs text-text-secondary">Closed batches</div>
            </div>
          </div>

          <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
                  <tr>
                    <th className="px-5 py-3">Batch &amp; Bin</th>
                    <th className="px-5 py-3">Product / SKU</th>
                    <th className="px-5 py-3">Supplier</th>
                    <th className="px-5 py-3">Expiry (FEFO)</th>
                    <th className="px-5 py-3 text-right">Qty Left</th>
                    <th className="px-5 py-3">Clearance</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {loading ? (
                    <tr><td colSpan={7} className="px-5 py-10 text-center text-text-secondary">Loading batches…</td></tr>
                  ) : (batchesData?.batches ?? []).map((b) => (
                    <tr key={b.id} className="hover:bg-bg-page">
                      <td className="px-5 py-3">
                        <div className="font-mono text-xs font-bold text-ink">{b.batchCode}</div>
                        <span className="mt-0.5 inline-block rounded bg-ink px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand">
                          {b.binLocation || 'A1-01'}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="font-semibold text-ink">{b.productName}</div>
                        <div className="font-mono text-xs text-text-secondary">{b.sku} · {b.variantLabel}</div>
                      </td>
                      <td className="px-5 py-3 text-xs text-text-secondary">{b.supplierName || 'Direct'}</td>
                      <td className="px-5 py-3">
                        <div className="text-xs font-semibold text-ink">{formatDate(b.expiryDate)}</div>
                        <StatusText
                          tone={b.status === 'CLEARED' ? 'neutral' : b.daysLeft < 0 ? 'danger' : b.daysLeft <= 3 ? 'warning' : 'success'}
                          label={b.status === 'CLEARED' ? 'Cleared' : b.daysLeft < 0 ? `Expired ${Math.abs(b.daysLeft)}d ago` : `${b.daysLeft}d left`}
                        />
                      </td>
                      <td className="px-5 py-3 text-right font-bold tabular-nums">{b.qtyRemaining}</td>
                      <td className="px-5 py-3 text-xs tabular-nums">
                        {b.clearanceDiscountPercent > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-warning-soft px-2 py-1 font-bold text-ink">
                            <Sparkles className="h-3 w-3 text-warning" />
                            -{b.clearanceDiscountPercent}%
                          </span>
                        ) : (
                          <span className="text-text-secondary">None</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {b.status !== 'CLEARED' && (
                          <div className="inline-flex gap-1.5">
                            <Button size="sm" variant="outline" onClick={() => void applyClearance(b, 25)}>
                              -25%
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => void markCleared(b)}>
                              Clear
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {tab === 'demand' && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="text-xs text-text-secondary">Out of Stock</div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-danger">{demandData?.summary.stockouts ?? 0}</div>
            </div>
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="text-xs text-text-secondary">Reorder Now (&le;5d cover)</div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-warning">{demandData?.summary.reorderNow ?? 0}</div>
            </div>
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="text-xs text-text-secondary">Watch List (6–12d cover)</div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{demandData?.summary.watch ?? 0}</div>
            </div>
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="text-xs text-text-secondary">Healthy Cover</div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-success">{demandData?.summary.healthy ?? 0}</div>
            </div>
          </div>

          <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
                  <tr>
                    <th className="px-5 py-3">SKU / Product</th>
                    <th className="px-5 py-3">Bin &amp; GST</th>
                    <th className="px-5 py-3 text-right">Stock</th>
                    <th className="px-5 py-3 text-right">Sold (14d)</th>
                    <th className="px-5 py-3 text-right">Days Cover</th>
                    <th className="px-5 py-3 text-right">Reorder Suggestion</th>
                    <th className="px-5 py-3 text-right">Meta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(demandData?.items ?? []).slice(0, 40).map((it) => (
                    <tr key={it.variantId} className="hover:bg-bg-page">
                      <td className="px-5 py-3">
                        <div className="font-semibold text-ink">{it.productName}</div>
                        <div className="font-mono text-xs text-text-secondary">{it.sku} · {it.variantLabel}</div>
                      </td>
                      <td className="px-5 py-3 text-xs">
                        <span className="rounded bg-ink px-1.5 py-0.5 font-mono text-[10px] font-bold text-brand">
                          {it.binLocation || 'A1-01'}
                        </span>
                        <span className="ml-2 font-semibold text-text-secondary">{it.gstRatePercent}% GST</span>
                      </td>
                      <td className="px-5 py-3 text-right font-bold tabular-nums">{it.stockQty}</td>
                      <td className="px-5 py-3 text-right text-xs tabular-nums">
                        <div className="font-bold text-ink">{it.unitsSold14d}</div>
                        <div className="text-text-secondary">{formatINR(it.revenue14dPaise)}</div>
                      </td>
                      <td className="px-5 py-3 text-right tabular-nums">
                        <StatusText
                          tone={
                            it.riskLevel === 'STOCKOUT'
                              ? 'danger'
                              : it.riskLevel === 'REORDER_NOW'
                                ? 'warning'
                                : 'success'
                          }
                          label={it.daysOfCover >= 999 ? '∞' : `${it.daysOfCover}d`}
                        />
                      </td>
                      <td className="px-5 py-3 text-right font-bold tabular-nums text-ink">
                        {it.suggestedReorderQty > 0 ? `+${it.suggestedReorderQty} units` : '—'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setOpsEdit(it);
                            setOpsForm({ binLocation: it.binLocation || 'A1-01', gstRatePercent: it.gstRatePercent });
                          }}
                        >
                          Edit Bin/GST
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Add Batch Modal */}
      {batchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-lg font-bold text-ink">Register Product Batch</h2>
              <button type="button" onClick={() => setBatchModal(false)} className="rounded-lg p-1 hover:bg-bg-muted">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={createBatch} className="mt-4 space-y-4">
              <Field label="Product Variant / SKU">
                <select value={batchForm.variantId} onChange={(e) => setBatchForm({ ...batchForm, variantId: e.target.value })} className={inputClass}>
                  {(demandData?.items ?? []).map((it) => (
                    <option key={it.variantId} value={it.variantId}>
                      {it.productName} ({it.variantLabel}) — {it.sku}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Batch Code">
                  <input required value={batchForm.batchCode} onChange={(e) => setBatchForm({ ...batchForm, batchCode: e.target.value.toUpperCase() })} className={`${inputClass} font-mono uppercase`} />
                </Field>
                <Field label="Quantity Received">
                  <input required type="number" min={1} value={batchForm.qtyReceived} onChange={(e) => setBatchForm({ ...batchForm, qtyReceived: Number(e.target.value) })} className={inputClass} />
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Expiry Date">
                  <input required type="date" value={batchForm.expiryDate} onChange={(e) => setBatchForm({ ...batchForm, expiryDate: e.target.value })} className={inputClass} />
                </Field>
                <Field label="Supplier">
                  <select value={batchForm.supplierId} onChange={(e) => setBatchForm({ ...batchForm, supplierId: e.target.value })} className={inputClass}>
                    <option value="">Direct / Unassigned</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-ink">
                <input type="checkbox" checked={batchForm.incrementStock} onChange={(e) => setBatchForm({ ...batchForm, incrementStock: e.target.checked })} className="accent-ink" />
                Also add this quantity to live storefront stock
              </label>
              <div className="flex justify-end gap-2 border-t border-border pt-3">
                <Button type="button" variant="outline" onClick={() => setBatchModal(false)}>Cancel</Button>
                <Button type="submit">Save Batch</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bin Location & GST Modal */}
      {opsEdit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2 font-bold text-ink">
                <Package className="h-4 w-4" />
                {opsEdit.sku}
              </div>
              <button type="button" onClick={() => setOpsEdit(null)} className="rounded-lg p-1 hover:bg-bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={saveVariantOps} className="mt-4 space-y-4">
              <Field label="Aisle / Rack Bin Location" hint="e.g. B1-03-S2">
                <input required value={opsForm.binLocation} onChange={(e) => setOpsForm({ ...opsForm, binLocation: e.target.value.toUpperCase() })} className={`${inputClass} font-mono uppercase`} />
              </Field>
              <Field label="GST Tax Slab (%)">
                <select value={opsForm.gstRatePercent} onChange={(e) => setOpsForm({ ...opsForm, gstRatePercent: Number(e.target.value) })} className={inputClass}>
                  <option value={0}>0% (Exempt / Fresh)</option>
                  <option value={5}>5% (Essentials / Dairy / Spices)</option>
                  <option value={12}>12% (Snacks / Processed)</option>
                  <option value={18}>18% (Personal Care / Cleaning)</option>
                  <option value={28}>28% (Luxury)</option>
                </select>
              </Field>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setOpsEdit(null)}>Cancel</Button>
                <Button type="submit">Save</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
