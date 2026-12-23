import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Minus, PackagePlus, Plus, Search, Upload, X } from 'lucide-react';
import { apiFetch, downloadAuthenticatedFile } from '../../lib/api.ts';
import { computeDiscountPercent, formatINR, paiseToRupees } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, ConfirmDialog, Field, inputClass, SafeImage, StatusText } from '../../components/ui/Primitives.tsx';
import type { Category } from '../../types.ts';

interface AdminVariant {
  id?: string;
  sku: string;
  label: string;
  mrpRupees: number;
  sellingPriceRupees: number;
  stockQty: number;
  lowStockThreshold: number;
  isActive: boolean;
}

interface AdminProductRow {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  shortDescription: string | null;
  description: string;
  benefits: string[];
  searchKeywords: string | null;
  isFeatured: boolean;
  isActive: boolean;
  soldCount: number;
  imageUrl: string | null;
  variants: Array<{
    id: string;
    sku: string;
    label: string;
    mrpPaise: number;
    sellingPricePaise: number;
    discountPercent: number;
    stockQty: number;
    lowStockThreshold: number;
    isActive: boolean;
  }>;
}

export function AdminProductsPage() {
  const { showToast } = useApp();
  const [searchParams] = useSearchParams();
  const [products, setProducts] = useState<AdminProductRow[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [q, setQ] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(searchParams.get('lowStock') === 'true');
  const [stockBusyId, setStockBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [toggleTarget, setToggleTarget] = useState<AdminProductRow | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    totalRows: number;
    created: number;
    updated: number;
    skipped: number;
    errors: Array<{ row: number; sku: string; reason: string }>;
  } | null>(null);

  const [form, setForm] = useState({
    categoryId: '',
    name: '',
    shortDescription: '',
    description: '',
    benefitsText: '',
    searchKeywords: '',
    isFeatured: false,
    isActive: true,
    imageUrl: '',
    variants: [
      { sku: '', label: '500 g', mrpRupees: 100, sellingPriceRupees: 85, stockQty: 20, lowStockThreshold: 10, isActive: true },
    ] as AdminVariant[],
  });

  const loadAll = async (search = q) => {
    setLoading(true);
    try {
      const [prods, cats] = await Promise.all([
        apiFetch<AdminProductRow[]>(`/api/v1/admin/products${search ? `?q=${encodeURIComponent(search)}` : ''}`, { requireAuth: true }),
        apiFetch<Category[]>('/api/v1/admin/categories', { requireAuth: true }),
      ]);
      setProducts(prods);
      setCategories(cats);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load products.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll('');
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      categoryId: categories[0]?.id ?? '',
      name: '',
      shortDescription: '',
      description: '',
      benefitsText: '',
      searchKeywords: '',
      isFeatured: false,
      isActive: true,
      imageUrl: '',
      variants: [
        { sku: `SKU-${Math.floor(1000 + Math.random() * 9000)}`, label: '500 g', mrpRupees: 100, sellingPriceRupees: 89, stockQty: 25, lowStockThreshold: 10, isActive: true },
      ],
    });
    setModalOpen(true);
  };

  const openEdit = (p: AdminProductRow) => {
    setEditingId(p.id);
    setForm({
      categoryId: p.categoryId,
      name: p.name,
      shortDescription: p.shortDescription ?? '',
      description: p.description,
      benefitsText: (p.benefits ?? []).join('\n'),
      searchKeywords: p.searchKeywords ?? '',
      isFeatured: p.isFeatured,
      isActive: p.isActive,
      imageUrl: p.imageUrl ?? '',
      variants: p.variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        label: v.label,
        mrpRupees: paiseToRupees(v.mrpPaise),
        sellingPriceRupees: paiseToRupees(v.sellingPricePaise),
        stockQty: v.stockQty,
        lowStockThreshold: v.lowStockThreshold,
        isActive: v.isActive,
      })),
    });
    setModalOpen(true);
  };

  const handleImageUpload = async (file: File) => {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const data = await apiFetch<{ url: string }>('/api/v1/admin/upload', {
        method: 'POST',
        requireAuth: true,
        body: fd,
      });
      setForm((prev) => ({ ...prev, imageUrl: data.url }));
      showToast('Image uploaded');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        categoryId: form.categoryId,
        name: form.name,
        shortDescription: form.shortDescription,
        description: form.description,
        benefits: form.benefitsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        searchKeywords: form.searchKeywords,
        isFeatured: form.isFeatured,
        isActive: form.isActive,
        imageUrl: form.imageUrl,
        variants: form.variants.map((v) => ({
          ...(v.id ? { id: v.id } : {}),
          sku: v.sku,
          label: v.label,
          mrpRupees: Number(v.mrpRupees),
          sellingPriceRupees: Number(v.sellingPriceRupees),
          stockQty: Number(v.stockQty),
          lowStockThreshold: Number(v.lowStockThreshold),
          isActive: v.isActive,
        })),
      };

      if (editingId) {
        await apiFetch(`/api/v1/admin/products/${editingId}`, {
          method: 'PATCH',
          requireAuth: true,
          body: JSON.stringify(payload),
        });
        showToast('Product updated');
      } else {
        await apiFetch('/api/v1/admin/products', {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify(payload),
        });
        showToast('Product created');
      }
      setModalOpen(false);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmToggle = async () => {
    if (!toggleTarget) return;
    try {
      await apiFetch(`/api/v1/admin/products/${toggleTarget.id}/toggle`, {
        method: 'PATCH',
        requireAuth: true,
      });
      showToast(toggleTarget.isActive ? 'Product deactivated' : 'Product enabled', 'info');
      setToggleTarget(null);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const adjustStock = async (
    variantId: string,
    qtyDelta: number,
    movementType: 'RESTOCK' | 'ADMIN_ADJUSTMENT',
    reason: string,
  ) => {
    setStockBusyId(variantId);
    try {
      const updated = await apiFetch<{ id: string; stockQty: number }>(
        `/api/v1/admin/variants/${variantId}/stock`,
        {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify({ qtyDelta, movementType, reason }),
        },
      );
      setProducts((prev) =>
        prev.map((p) => ({
          ...p,
          variants: p.variants.map((v) =>
            v.id === variantId ? { ...v, stockQty: updated.stockQty } : v,
          ),
        })),
      );
      showToast(
        qtyDelta > 0 ? `Added ${qtyDelta} units (stock: ${updated.stockQty})` : `Stock updated to ${updated.stockQty}`,
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Stock adjustment failed.', 'error');
    } finally {
      setStockBusyId(null);
    }
  };

  const lowStockSkuCount = useMemo(
    () =>
      products.reduce(
        (acc, p) => acc + p.variants.filter((v) => v.stockQty <= v.lowStockThreshold).length,
        0,
      ),
    [products],
  );

  const visibleProducts = useMemo(() => {
    if (!lowStockOnly) return products;
    return products.filter((p) => p.variants.some((v) => v.stockQty <= v.lowStockThreshold));
  }, [products, lowStockOnly]);

  const handleBulkExport = async (format: 'xlsx' | 'csv') => {
    try {
      await downloadAuthenticatedFile(
        `/api/v1/admin/products/export?format=${format}`,
        `yellomart-products-stock-${new Date().toISOString().slice(0, 10)}.${format}`,
      );
      showToast(`Exported products & stock as ${format.toUpperCase()}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Export failed.', 'error');
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFile) {
      showToast('Please select a .xlsx or .csv file first.', 'error');
      return;
    }
    setImporting(true);
    setImportResult(null);
    try {
      const fd = new FormData();
      fd.append('file', importFile);
      const res = await apiFetch<{
        totalRows: number;
        created: number;
        updated: number;
        skipped: number;
        errors: Array<{ row: number; sku: string; reason: string }>;
      }>('/api/v1/admin/products/import', {
        method: 'POST',
        requireAuth: true,
        body: fd,
      });
      setImportResult(res);
      showToast(`Import complete: ${res.created} created, ${res.updated} updated`);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <AdminLayout
      title="Products & Inventory"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => void handleBulkExport('xlsx')}>
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export XLSX</span>
          </Button>
          <Button size="sm" variant="outline" onClick={() => void handleBulkExport('csv')}>
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">CSV</span>
          </Button>
          <Button
            size="sm"
            variant="dark"
            onClick={() => {
              setImportFile(null);
              setImportResult(null);
              setImportModalOpen(true);
            }}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Bulk Import</span>
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            <span>Add Product</span>
          </Button>
        </div>
      }
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadAll(q);
          }}
          className="flex w-full max-w-md gap-2"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search products or category…"
              className="h-10 w-full rounded-xl border border-border bg-bg-surface pl-9 pr-3 text-sm focus:border-ink focus:outline-none"
            />
          </div>
          <Button type="submit" variant="dark" size="sm" className="h-10">
            Search
          </Button>
        </form>

        <button
          type="button"
          onClick={() => setLowStockOnly((v) => !v)}
          className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
            lowStockOnly
              ? 'border-warning bg-warning-soft text-ink'
              : 'border-border bg-bg-surface text-ink hover:bg-bg-muted'
          }`}
        >
          <AlertTriangle className={`h-3.5 w-3.5 ${lowStockSkuCount > 0 ? 'text-warning' : 'text-text-secondary'}`} />
          <span>Low Stock Only</span>
          <span className="rounded bg-ink/10 px-1.5 py-0.5 text-[11px] tabular-nums">{lowStockSkuCount}</span>
        </button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
              <tr>
                <th className="px-5 py-3">Product</th>
                <th className="px-5 py-3">Category</th>
                <th className="px-5 py-3">Variants &amp; Stock</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-text-secondary">Loading catalogue…</td></tr>
              ) : visibleProducts.length === 0 ? (
                <tr><td colSpan={5} className="px-5 py-10 text-center text-text-secondary">{lowStockOnly ? 'No low-stock SKUs right now.' : 'No products found.'}</td></tr>
              ) : (
                visibleProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-bg-page">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <SafeImage src={p.imageUrl} alt={p.name} className="h-11 w-11 shrink-0 rounded-lg bg-bg-muted" />
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-ink">{p.name}</div>
                          <div className="text-xs text-text-secondary">{p.isFeatured ? 'Featured · ' : ''}{p.soldCount} sold</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 text-text-secondary">{p.categoryName}</td>
                    <td className="px-5 py-3">
                      <div className="space-y-1.5 text-xs tabular-nums">
                        {p.variants.map((v) => {
                          const isLow = v.stockQty <= v.lowStockThreshold;
                          const busy = stockBusyId === v.id;
                          return (
                            <div key={v.id} className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-ink">{v.label}</span>
                              <span className="text-text-secondary">{formatINR(v.sellingPricePaise)}</span>
                              <div className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-bg-surface p-0.5">
                                <button
                                  type="button"
                                  disabled={busy || v.stockQty === 0}
                                  aria-label={`Decrease stock for ${p.name} ${v.label}`}
                                  onClick={() =>
                                    void adjustStock(v.id, -1, 'ADMIN_ADJUSTMENT', 'Inline stock decrease')
                                  }
                                  className="flex h-6 w-6 items-center justify-center rounded hover:bg-bg-muted disabled:opacity-40"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span
                                  className={`min-w-[28px] text-center font-bold ${
                                    v.stockQty === 0
                                      ? 'text-danger'
                                      : isLow
                                        ? 'text-warning'
                                        : 'text-success'
                                  }`}
                                >
                                  {v.stockQty}
                                </span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  aria-label={`Increase stock for ${p.name} ${v.label}`}
                                  onClick={() =>
                                    void adjustStock(v.id, 1, 'RESTOCK', 'Inline stock increase')
                                  }
                                  className="flex h-6 w-6 items-center justify-center rounded hover:bg-bg-muted disabled:opacity-40"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                              {isLow && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void adjustStock(v.id, 20, 'RESTOCK', 'Quick low-stock restock (+20)')
                                  }
                                  className="inline-flex h-6 items-center gap-1 rounded-md bg-brand px-2 text-[10px] font-bold text-ink hover:bg-brand-hover disabled:opacity-40"
                                >
                                  <PackagePlus className="h-3 w-3" />
                                  +20
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <StatusText tone={p.isActive ? 'success' : 'neutral'} label={p.isActive ? 'Active' : 'Inactive'} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => openEdit(p)}>Edit</Button>
                        <Button size="sm" variant="ghost" onClick={() => setToggleTarget(p)}>
                          {p.isActive ? 'Disable' : 'Enable'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <h2 className="text-lg font-bold text-ink">{editingId ? 'Edit Product' : 'Add New Product'}</h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close modal" className="rounded-lg p-1 hover:bg-bg-muted">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Product Name">
                  <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
                </Field>
                <Field label="Category">
                  <select required value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className={inputClass}>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </Field>
              </div>

              <Field label="Short Description">
                <input value={form.shortDescription} onChange={(e) => setForm({ ...form, shortDescription: e.target.value })} className={inputClass} />
              </Field>

              <Field label="Full Description">
                <textarea
                  required
                  minLength={10}
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full rounded-xl border border-border bg-bg-surface p-3 text-sm focus:border-ink focus:outline-none"
                />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Benefits (one per line)">
                  <textarea
                    rows={3}
                    value={form.benefitsText}
                    onChange={(e) => setForm({ ...form, benefitsText: e.target.value })}
                    className="w-full rounded-xl border border-border bg-bg-surface p-3 text-sm focus:border-ink focus:outline-none"
                    placeholder="No artificial color&#10;Direct farm sourced"
                  />
                </Field>
                <Field label="Product Image" hint="Upload JPG/PNG/WebP (max 5MB) or paste a URL.">
                  <div className="flex items-start gap-3">
                    <SafeImage src={form.imageUrl} alt="Preview" className="h-20 w-24 shrink-0 rounded-xl bg-bg-muted" />
                    <div className="flex-1 space-y-2">
                      <input
                        value={form.imageUrl}
                        onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                        placeholder="/uploads/..."
                        className="h-9 w-full rounded-lg border border-border px-3 text-xs"
                      />
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-bg-page px-3 py-1.5 text-xs font-semibold text-ink hover:bg-bg-muted">
                        <Upload className="h-3.5 w-3.5" />
                        <span>{uploading ? 'Uploading…' : 'Upload Image'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleImageUpload(f);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </Field>
              </div>

              <div className="flex flex-wrap gap-6 text-sm">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.isFeatured} onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })} className="accent-ink" />
                  Featured on homepage
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="accent-ink" />
                  Active in storefront
                </label>
              </div>

              {/* Variants Editor */}
              <div className="border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">Size / Weight Variants</h3>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        variants: [
                          ...prev.variants,
                          {
                            sku: `SKU-${Math.floor(1000 + Math.random() * 9000)}`,
                            label: '1 kg',
                            mrpRupees: 200,
                            sellingPriceRupees: 175,
                            stockQty: 15,
                            lowStockThreshold: 10,
                            isActive: true,
                          },
                        ],
                      }))
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Variant
                  </Button>
                </div>

                <div className="mt-3 space-y-3">
                  {form.variants.map((v, idx) => {
                    const disc = computeDiscountPercent(v.mrpRupees * 100, v.sellingPriceRupees * 100);
                    return (
                      <div key={idx} className="grid gap-2.5 rounded-xl bg-bg-page p-3 sm:grid-cols-6">
                        <input
                          required
                          placeholder="SKU"
                          value={v.sku}
                          onChange={(e) => {
                            const next = [...form.variants];
                            next[idx] = { ...v, sku: e.target.value };
                            setForm({ ...form, variants: next });
                          }}
                          className="h-9 rounded-lg border border-border bg-bg-surface px-2.5 font-mono text-xs"
                        />
                        <input
                          required
                          placeholder="Size (e.g. 1 kg)"
                          value={v.label}
                          onChange={(e) => {
                            const next = [...form.variants];
                            next[idx] = { ...v, label: e.target.value };
                            setForm({ ...form, variants: next });
                          }}
                          className="h-9 rounded-lg border border-border bg-bg-surface px-2.5 text-xs"
                        />
                        <input
                          required
                          type="number"
                          min={0}
                          step="0.01"
                          placeholder="MRP ₹"
                          value={v.mrpRupees}
                          onChange={(e) => {
                            const next = [...form.variants];
                            next[idx] = { ...v, mrpRupees: Number(e.target.value) };
                            setForm({ ...form, variants: next });
                          }}
                          className="h-9 rounded-lg border border-border bg-bg-surface px-2.5 text-xs tabular-nums"
                        />
                        <input
                          required
                          type="number"
                          min={0}
                          step="0.01"
                          placeholder="Sell ₹"
                          value={v.sellingPriceRupees}
                          onChange={(e) => {
                            const next = [...form.variants];
                            next[idx] = { ...v, sellingPriceRupees: Number(e.target.value) };
                            setForm({ ...form, variants: next });
                          }}
                          className="h-9 rounded-lg border border-border bg-bg-surface px-2.5 text-xs tabular-nums"
                        />
                        <input
                          required
                          type="number"
                          min={0}
                          placeholder="Stock"
                          value={v.stockQty}
                          onChange={(e) => {
                            const next = [...form.variants];
                            next[idx] = { ...v, stockQty: Number(e.target.value) };
                            setForm({ ...form, variants: next });
                          }}
                          className="h-9 rounded-lg border border-border bg-bg-surface px-2.5 text-xs tabular-nums"
                        />
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-success tabular-nums">{disc}% off</span>
                          {form.variants.length > 1 && !v.id && (
                            <button
                              type="button"
                              onClick={() => setForm((prev) => ({ ...prev, variants: prev.variants.filter((_, i) => i !== idx) }))}
                              className="text-danger hover:underline"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
                <Button type="submit" loading={saving}>{editingId ? 'Save Changes' : 'Create Product'}</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Import Modal */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-lg font-bold text-ink">Bulk Import Products &amp; Stock</h2>
                <p className="text-xs text-text-secondary">Upload .xlsx or .csv to update existing SKUs or add new ones.</p>
              </div>
              <button type="button" onClick={() => setImportModalOpen(false)} aria-label="Close import modal" className="rounded-lg p-1 hover:bg-bg-muted">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-bg-page p-3.5 text-xs">
              <div className="text-text-secondary">
                Required columns: <span className="font-mono text-ink">sku, mrp_rupees, selling_price_rupees, stock_qty</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  downloadAuthenticatedFile('/api/v1/admin/products/import-template', 'yellomart-import-template.xlsx').catch(
                    (err) => showToast(err instanceof Error ? err.message : 'Template download failed.', 'error'),
                  )
                }
              >
                <Download className="h-3.5 w-3.5" />
                Template
              </Button>
            </div>

            <form onSubmit={handleBulkImport} className="mt-4 space-y-4">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-bg-page px-6 py-8 text-center transition-colors hover:border-ink">
                <FileSpreadsheet className="h-8 w-8 text-text-secondary" />
                <div className="mt-2 text-sm font-bold text-ink">
                  {importFile ? importFile.name : 'Choose Excel (.xlsx) or CSV (.csv) file'}
                </div>
                <div className="mt-1 text-xs text-text-secondary">Max 5 MB · up to 1,000 rows per batch</div>
                <input
                  type="file"
                  accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="hidden"
                  onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
                />
              </label>

              {importResult && (
                <div className="rounded-xl border border-success/30 bg-success-soft p-4 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-success">
                    <CheckCircle2 className="h-4 w-4" />
                    Import processed ({importResult.totalRows} rows)
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 tabular-nums">
                    <div className="rounded-lg bg-bg-surface p-2 text-center">
                      <div className="text-lg font-extrabold text-ink">{importResult.created}</div>
                      <div className="text-[11px] text-text-secondary">Created</div>
                    </div>
                    <div className="rounded-lg bg-bg-surface p-2 text-center">
                      <div className="text-lg font-extrabold text-success">{importResult.updated}</div>
                      <div className="text-[11px] text-text-secondary">Updated</div>
                    </div>
                    <div className="rounded-lg bg-bg-surface p-2 text-center">
                      <div className="text-lg font-extrabold text-danger">{importResult.skipped}</div>
                      <div className="text-[11px] text-text-secondary">Skipped</div>
                    </div>
                  </div>
                  {importResult.errors.length > 0 && (
                    <ul className="mt-3 max-h-32 space-y-1 overflow-y-auto rounded-lg bg-bg-surface p-2.5 text-[11px] text-danger">
                      {importResult.errors.map((err, idx) => (
                        <li key={idx}>Row {err.row} ({err.sku}): {err.reason}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setImportModalOpen(false)}>Close</Button>
                <Button type="submit" loading={importing} disabled={!importFile}>
                  <Upload className="h-4 w-4" />
                  Run Import
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.isActive ? 'Deactivate product?' : 'Enable product?'}
        description={
          toggleTarget?.isActive
            ? 'This hides the product from customers without deleting historical order snapshots.'
            : 'This makes the product visible in the storefront again.'
        }
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Enable'}
        destructive={Boolean(toggleTarget?.isActive)}
        onCancel={() => setToggleTarget(null)}
        onConfirm={confirmToggle}
      />
    </AdminLayout>
  );
}
