import React, { useEffect, useState } from 'react';
import { Building2, CheckCircle2, ClipboardCheck, Plus, Star, Truck, X } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatDate, formatINR } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, Field, inputClass, StatusText } from '../../components/ui/Primitives.tsx';

interface SupplierRow {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  email: string | null;
  gstin: string | null;
  categoriesSupplied: string;
  leadTimeDays: number;
  ratingTenths: number;
  isActive: boolean;
  poCount: number;
}

interface PoRow {
  id: string;
  poNumber: string;
  supplierId: string;
  supplierName: string;
  status: string;
  expectedDate: string | null;
  receivedAt: string | null;
  totalPaise: number;
  notes: string | null;
  itemsJson: Array<{
    variantId: string;
    sku: string;
    productName: string;
    variantLabel: string;
    qtyOrdered: number;
    qtyReceived: number;
    unitCostPaise: number;
  }>;
  createdAt: string;
}

interface VariantOption {
  variantId: string;
  sku: string;
  productName: string;
  variantLabel: string;
  sellingPricePaise: number;
}

export function AdminSuppliersPage() {
  const { showToast } = useApp();
  const [tab, setTab] = useState<'pos' | 'suppliers'>('pos');
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [pos, setPos] = useState<PoRow[]>([]);
  const [variants, setVariants] = useState<VariantOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [supModal, setSupModal] = useState(false);
  const [supForm, setSupForm] = useState({
    name: '',
    contactName: '',
    phone: '',
    email: '',
    gstin: '',
    categoriesSupplied: 'Groceries',
    leadTimeDays: 2,
  });

  const [poModal, setPoModal] = useState(false);
  const [poForm, setPoForm] = useState({
    supplierId: '',
    expectedDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10),
    notes: '',
    variantId: '',
    qtyOrdered: 25,
    unitCostRupees: 60,
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [s, p, d] = await Promise.all([
        apiFetch<SupplierRow[]>('/api/v1/admin/suppliers', { requireAuth: true }),
        apiFetch<PoRow[]>('/api/v1/admin/purchase-orders', { requireAuth: true }),
        apiFetch<{ items: VariantOption[] }>('/api/v1/admin/inventory/demand', { requireAuth: true }),
      ]);
      setSuppliers(s);
      setPos(p);
      setVariants(d.items);
      if (s[0] && !poForm.supplierId) setPoForm((prev) => ({ ...prev, supplierId: s[0].id }));
      if (d.items[0] && !poForm.variantId) {
        setPoForm((prev) => ({
          ...prev,
          variantId: d.items[0].variantId,
          unitCostRupees: Math.max(10, Math.round((d.items[0].sellingPricePaise * 0.7) / 100)),
        }));
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load procurement data.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const receiveGrn = async (po: PoRow) => {
    setBusyId(po.id);
    try {
      await apiFetch(`/api/v1/admin/purchase-orders/${po.id}/receive`, {
        method: 'POST',
        requireAuth: true,
      });
      showToast(`GRN received for ${po.poNumber} — stock incremented!`);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to receive PO.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const createSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/suppliers', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ ...supForm, leadTimeDays: Number(supForm.leadTimeDays) }),
      });
      showToast('Supplier added');
      setSupModal(false);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add supplier.', 'error');
    }
  };

  const createPo = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/purchase-orders', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          supplierId: poForm.supplierId,
          expectedDate: poForm.expectedDate,
          notes: poForm.notes,
          status: 'ORDERED',
          items: [
            {
              variantId: poForm.variantId,
              qtyOrdered: Number(poForm.qtyOrdered),
              unitCostRupees: Number(poForm.unitCostRupees),
            },
          ],
        }),
      });
      showToast('Purchase order created');
      setPoModal(false);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create PO.', 'error');
    }
  };

  return (
    <AdminLayout
      title="Suppliers & Purchase Orders"
      actions={
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setSupModal(true)}>
            <Building2 className="h-4 w-4" />
            <span>Add Supplier</span>
          </Button>
          <Button size="sm" onClick={() => setPoModal(true)}>
            <Plus className="h-4 w-4" />
            <span>New PO</span>
          </Button>
        </div>
      }
    >
      <div className="mb-5 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('pos')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
            tab === 'pos' ? 'border-ink bg-ink text-white' : 'border-border bg-bg-surface text-ink hover:bg-bg-muted'
          }`}
        >
          <ClipboardCheck className="h-4 w-4" />
          Purchase Orders ({pos.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('suppliers')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
            tab === 'suppliers' ? 'border-ink bg-ink text-white' : 'border-border bg-bg-surface text-ink hover:bg-bg-muted'
          }`}
        >
          <Truck className="h-4 w-4" />
          Suppliers Directory ({suppliers.length})
        </button>
      </div>

      {tab === 'pos' && (
        <div className="space-y-4">
          {loading ? (
            <div className="h-40 animate-pulse rounded-2xl bg-bg-surface" />
          ) : pos.map((po) => (
            <div key={po.id} className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-base font-extrabold text-ink">{po.poNumber}</span>
                    <StatusText
                      tone={po.status === 'RECEIVED' ? 'success' : po.status === 'ORDERED' ? 'warning' : 'neutral'}
                      label={po.status}
                    />
                  </div>
                  <div className="mt-1 text-xs text-text-secondary">
                    Supplier: <strong className="text-ink">{po.supplierName}</strong>
                    {po.expectedDate ? ` · Expected ${formatDate(po.expectedDate)}` : ''}
                    {po.receivedAt ? ` · Received ${formatDate(po.receivedAt)}` : ''}
                  </div>
                  {po.notes && <div className="mt-1 text-xs text-text-secondary">{po.notes}</div>}
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <div className="text-[11px] text-text-secondary">PO Total</div>
                    <div className="text-base font-extrabold tabular-nums text-ink">{formatINR(po.totalPaise)}</div>
                  </div>
                  {po.status !== 'RECEIVED' && po.status !== 'CANCELLED' && (
                    <Button size="sm" loading={busyId === po.id} onClick={() => void receiveGrn(po)}>
                      <CheckCircle2 className="h-4 w-4" />
                      Receive GRN
                    </Button>
                  )}
                </div>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {po.itemsJson.map((it, idx) => (
                  <div key={idx} className="flex items-center justify-between rounded-xl bg-bg-page px-3.5 py-2.5 text-xs">
                    <div>
                      <div className="font-semibold text-ink">{it.productName} ({it.variantLabel})</div>
                      <div className="font-mono text-text-secondary">{it.sku}</div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="font-bold text-ink">
                        {it.qtyReceived}/{it.qtyOrdered} units
                      </div>
                      <div className="text-text-secondary">@ {formatINR(it.unitCostPaise)}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
                <tr>
                  <th className="px-5 py-3">Supplier</th>
                  <th className="px-5 py-3">Contact</th>
                  <th className="px-5 py-3">Categories</th>
                  <th className="px-5 py-3">GSTIN</th>
                  <th className="px-5 py-3 text-right">Lead Time</th>
                  <th className="px-5 py-3 text-right">POs</th>
                  <th className="px-5 py-3 text-right">Rating</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-bg-page">
                    <td className="px-5 py-3 font-semibold text-ink">{s.name}</td>
                    <td className="px-5 py-3 text-xs">
                      <div className="font-medium text-ink">{s.contactName}</div>
                      <div className="text-text-secondary">{s.phone}</div>
                    </td>
                    <td className="px-5 py-3 text-xs text-text-secondary">{s.categoriesSupplied}</td>
                    <td className="px-5 py-3 font-mono text-xs text-text-secondary">{s.gstin || '—'}</td>
                    <td className="px-5 py-3 text-right text-xs tabular-nums">{s.leadTimeDays}d</td>
                    <td className="px-5 py-3 text-right font-bold tabular-nums">{s.poCount}</td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-ink">
                        <Star className="h-3.5 w-3.5 fill-brand text-brand" />
                        {(s.ratingTenths / 10).toFixed(1)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Supplier Modal */}
      {supModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-lg font-bold text-ink">Add Supplier</h2>
              <button type="button" onClick={() => setSupModal(false)} className="rounded-lg p-1 hover:bg-bg-muted"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={createSupplier} className="mt-4 space-y-3">
              <Field label="Company Name"><input required value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className={inputClass} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Contact Person"><input required value={supForm.contactName} onChange={(e) => setSupForm({ ...supForm, contactName: e.target.value })} className={inputClass} /></Field>
                <Field label="Phone"><input required value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className={inputClass} /></Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Categories Supplied"><input required value={supForm.categoriesSupplied} onChange={(e) => setSupForm({ ...supForm, categoriesSupplied: e.target.value })} className={inputClass} /></Field>
                <Field label="Lead Time (Days)"><input required type="number" min={0} value={supForm.leadTimeDays} onChange={(e) => setSupForm({ ...supForm, leadTimeDays: Number(e.target.value) })} className={inputClass} /></Field>
              </div>
              <Field label="GSTIN (optional)"><input value={supForm.gstin} onChange={(e) => setSupForm({ ...supForm, gstin: e.target.value.toUpperCase() })} className={`${inputClass} font-mono uppercase`} /></Field>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setSupModal(false)}>Cancel</Button>
                <Button type="submit">Save Supplier</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New PO Modal */}
      {poModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-lg font-bold text-ink">Create Purchase Order</h2>
              <button type="button" onClick={() => setPoModal(false)} className="rounded-lg p-1 hover:bg-bg-muted"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={createPo} className="mt-4 space-y-3">
              <Field label="Supplier">
                <select value={poForm.supplierId} onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })} className={inputClass}>
                  {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Field label="SKU / Variant">
                <select value={poForm.variantId} onChange={(e) => setPoForm({ ...poForm, variantId: e.target.value })} className={inputClass}>
                  {variants.map((v) => <option key={v.variantId} value={v.variantId}>{v.productName} ({v.variantLabel}) — {v.sku}</option>)}
                </select>
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Qty Ordered"><input required type="number" min={1} value={poForm.qtyOrdered} onChange={(e) => setPoForm({ ...poForm, qtyOrdered: Number(e.target.value) })} className={inputClass} /></Field>
                <Field label="Unit Cost (₹)"><input required type="number" min={1} step="0.01" value={poForm.unitCostRupees} onChange={(e) => setPoForm({ ...poForm, unitCostRupees: Number(e.target.value) })} className={inputClass} /></Field>
              </div>
              <Field label="Expected Delivery Date"><input type="date" value={poForm.expectedDate} onChange={(e) => setPoForm({ ...poForm, expectedDate: e.target.value })} className={inputClass} /></Field>
              <Field label="Notes"><input value={poForm.notes} onChange={(e) => setPoForm({ ...poForm, notes: e.target.value })} placeholder="Morning delivery gate #2" className={inputClass} /></Field>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setPoModal(false)}>Cancel</Button>
                <Button type="submit">Issue PO</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
