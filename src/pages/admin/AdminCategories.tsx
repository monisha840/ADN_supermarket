import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, Field, inputClass, StatusText } from '../../components/ui/Primitives.tsx';
import type { Category } from '../../types.ts';

export function AdminCategoriesPage() {
  const { showToast } = useApp();
  const [rows, setRows] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [sortOrder, setSortOrder] = useState(11);
  const [creating, setCreating] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      setRows(await apiFetch<Category[]>('/api/v1/admin/categories', { requireAuth: true }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load categories.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      await apiFetch('/api/v1/admin/categories', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ name: name.trim(), sortOrder: Number(sortOrder) }),
      });
      setName('');
      showToast('Category added');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add category.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const toggleActive = async (cat: Category) => {
    try {
      await apiFetch(`/api/v1/admin/categories/${cat.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ isActive: !cat.isActive }),
      });
      showToast(cat.isActive ? 'Category disabled' : 'Category enabled', 'info');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update category.', 'error');
    }
  };

  return (
    <AdminLayout title="Categories">
      <form onSubmit={handleCreate} className="mb-6 flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-bg-surface p-5">
        <div className="min-w-[220px] flex-1">
          <Field label="New Category Name">
            <input required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Bakery & Breads" />
          </Field>
        </div>
        <div className="w-28">
          <Field label="Sort Order">
            <input type="number" min={0} value={sortOrder} onChange={(e) => setSortOrder(Number(e.target.value))} className={inputClass} />
          </Field>
        </div>
        <Button type="submit" loading={creating}>
          <Plus className="h-4 w-4" />
          <span>Add Category</span>
        </Button>
      </form>

      <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[540px] text-left text-sm">
            <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
              <tr>
                <th className="px-5 py-3">Order</th>
                <th className="px-5 py-3">Category</th>
                <th className="px-5 py-3">Slug</th>
                <th className="px-5 py-3 text-right">Products</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr><td colSpan={6} className="px-5 py-8 text-center text-text-secondary">Loading…</td></tr>
              ) : (
                rows.map((cat) => (
                  <tr key={cat.id} className="hover:bg-bg-page">
                    <td className="px-5 py-3 tabular-nums text-text-secondary">{cat.sortOrder}</td>
                    <td className="px-5 py-3 font-semibold text-ink">{cat.name}</td>
                    <td className="px-5 py-3 font-mono text-xs text-text-secondary">{cat.slug}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{cat.productCount}</td>
                    <td className="px-5 py-3">
                      <StatusText tone={cat.isActive ? 'success' : 'neutral'} label={cat.isActive ? 'Active' : 'Disabled'} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button size="sm" variant="outline" onClick={() => toggleActive(cat)}>
                        {cat.isActive ? 'Disable' : 'Enable'}
                      </Button>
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
