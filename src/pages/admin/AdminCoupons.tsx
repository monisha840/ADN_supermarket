import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatDate, formatINR } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, Field, inputClass, StatusText } from '../../components/ui/Primitives.tsx';

interface CouponRow {
  id: string;
  code: string;
  title: string;
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  usageLimitTotal: number | null;
  usedCount: number;
  expiresAt: string | null;
  isActive: boolean;
}

export function AdminCouponsPage() {
  const { showToast } = useApp();
  const [rows, setRows] = useState<CouponRow[]>([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    code: '',
    title: '',
    discountType: 'PERCENTAGE' as 'PERCENTAGE' | 'FIXED',
    discountValue: 10,
    maxDiscountRupees: 150,
    minOrderRupees: 399,
    usageLimitTotal: 100,
    usageLimitPerUser: 2,
    expiresAt: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
  });

  const load = async () => {
    setRows(await apiFetch<CouponRow[]>('/api/v1/admin/coupons', { requireAuth: true }));
  };

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiFetch('/api/v1/admin/coupons', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          ...form,
          discountValue: Number(form.discountValue),
          maxDiscountRupees: form.discountType === 'PERCENTAGE' ? Number(form.maxDiscountRupees) : null,
          minOrderRupees: Number(form.minOrderRupees),
          usageLimitTotal: Number(form.usageLimitTotal) || null,
          usageLimitPerUser: Number(form.usageLimitPerUser) || null,
          startsAt: new Date().toISOString(),
          expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59Z`).toISOString() : null,
        }),
      });
      setForm({ ...form, code: '', title: '' });
      showToast('Coupon created');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create coupon.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const toggle = async (c: CouponRow) => {
    await apiFetch(`/api/v1/admin/coupons/${c.id}/toggle`, { method: 'PATCH', requireAuth: true });
    showToast(c.isActive ? 'Coupon disabled' : 'Coupon enabled', 'info');
    await load();
  };

  return (
    <AdminLayout title="Coupons & Promotions">
      <form onSubmit={handleCreate} className="mb-6 grid gap-4 rounded-2xl border border-border bg-bg-surface p-5 sm:grid-cols-3 lg:grid-cols-4">
        <Field label="Coupon Code">
          <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} className={`${inputClass} font-mono uppercase`} placeholder="WELCOME15" />
        </Field>
        <Field label="Title">
          <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inputClass} placeholder="15% off first order" />
        </Field>
        <Field label="Discount Type">
          <select value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value as 'PERCENTAGE' | 'FIXED' })} className={inputClass}>
            <option value="PERCENTAGE">Percentage (%)</option>
            <option value="FIXED">Fixed Amount (₹)</option>
          </select>
        </Field>
        <Field label={form.discountType === 'PERCENTAGE' ? 'Percent (%)' : 'Amount (₹)'}>
          <input required type="number" min={1} value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: Number(e.target.value) })} className={inputClass} />
        </Field>
        <Field label="Min Order (₹)">
          <input type="number" min={0} value={form.minOrderRupees} onChange={(e) => setForm({ ...form, minOrderRupees: Number(e.target.value) })} className={inputClass} />
        </Field>
        {form.discountType === 'PERCENTAGE' && (
          <Field label="Max Discount Cap (₹)">
            <input type="number" min={1} value={form.maxDiscountRupees} onChange={(e) => setForm({ ...form, maxDiscountRupees: Number(e.target.value) })} className={inputClass} />
          </Field>
        )}
        <Field label="Expiry Date">
          <input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className={inputClass} />
        </Field>
        <div className="flex items-end">
          <Button type="submit" loading={creating} className="w-full">
            <Plus className="h-4 w-4" />
            Create Coupon
          </Button>
        </div>
      </form>

      <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
              <tr>
                <th className="px-5 py-3">Code</th>
                <th className="px-5 py-3">Offer</th>
                <th className="px-5 py-3">Min Order</th>
                <th className="px-5 py-3">Usage</th>
                <th className="px-5 py-3">Expires</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((c) => (
                <tr key={c.id}>
                  <td className="px-5 py-3 font-mono font-bold text-ink">{c.code}</td>
                  <td className="px-5 py-3">
                    {c.discountType === 'PERCENTAGE' ? `${c.discountValue}% off` : `${formatINR(c.discountValue)} off`}
                  </td>
                  <td className="px-5 py-3 tabular-nums">{formatINR(c.minOrderPaise)}</td>
                  <td className="px-5 py-3 tabular-nums">{c.usedCount}{c.usageLimitTotal ? ` / ${c.usageLimitTotal}` : ''}</td>
                  <td className="px-5 py-3 text-xs text-text-secondary">{c.expiresAt ? formatDate(c.expiresAt) : 'No expiry'}</td>
                  <td className="px-5 py-3"><StatusText tone={c.isActive ? 'success' : 'neutral'} label={c.isActive ? 'Active' : 'Disabled'} /></td>
                  <td className="px-5 py-3 text-right">
                    <Button size="sm" variant="outline" onClick={() => toggle(c)}>
                      {c.isActive ? 'Disable' : 'Enable'}
                    </Button>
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
