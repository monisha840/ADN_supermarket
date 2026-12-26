import React, { useEffect, useState } from 'react';
import {
  Check,
  ImagePlus,
  Plus,
  Shield,
  ShoppingBag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatDateTime, formatINR } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, Field, inputClass, StatusText } from '../../components/ui/Primitives.tsx';

interface RfmCustomer {
  id: string;
  fullName: string;
  email: string;
  orderCount: number;
  totalSpentPaise: number;
  recencyDays: number;
  segment: 'VIP' | 'LOYAL' | 'AT_RISK' | 'NEW';
}

interface AbandonedCart {
  cartId: string;
  customerName: string;
  customerEmail: string;
  couponCode: string | null;
  itemCount: number;
  valuePaise: number;
  idleHours: number;
  items: Array<{ productName: string; variantLabel: string; quantity: number; unitPricePaise: number }>;
}

interface BannerRow {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  ctaHref: string;
  couponCode: string | null;
  theme: 'amber' | 'ink' | 'emerald' | 'crimson';
  sortOrder: number;
  isActive: boolean;
}

interface RbacData {
  staffUsers: Array<{ id: string; fullName: string; email: string; roleCode: string; lastLoginAt: string | null }>;
  matrix: Array<{
    role: string;
    label: string;
    catalog: boolean;
    orders: boolean;
    fulfillment: boolean;
    suppliers: boolean;
    finance: boolean;
    support: boolean;
    growth: boolean;
    settings: boolean;
  }>;
}

export function AdminGrowthPage() {
  const { showToast } = useApp();
  const [tab, setTab] = useState<'rfm' | 'carts' | 'banners' | 'rbac'>('rfm');
  const [rfm, setRfm] = useState<{ customers: RfmCustomer[]; summary: { vip: number; loyal: number; atRisk: number; new: number } } | null>(null);
  const [abandoned, setAbandoned] = useState<{ carts: AbandonedCart[]; totalAbandonedValuePaise: number } | null>(null);
  const [banners, setBanners] = useState<BannerRow[]>([]);
  const [rbac, setRbac] = useState<RbacData | null>(null);

  const [bannerModal, setBannerModal] = useState(false);
  const [bannerForm, setBannerForm] = useState({
    badge: 'Weekend Flash',
    title: '',
    subtitle: '',
    ctaLabel: 'Shop Offers',
    ctaHref: '/catalog',
    couponCode: '',
    theme: 'amber' as BannerRow['theme'],
    sortOrder: 5,
    isActive: true,
  });

  const loadAll = async () => {
    try {
      const [r, c, b, m] = await Promise.all([
        apiFetch<NonNullable<typeof rfm>>('/api/v1/admin/growth/rfm', { requireAuth: true }),
        apiFetch<NonNullable<typeof abandoned>>('/api/v1/admin/growth/abandoned-carts', { requireAuth: true }),
        apiFetch<BannerRow[]>('/api/v1/admin/banners', { requireAuth: true }),
        apiFetch<RbacData>('/api/v1/admin/rbac/matrix', { requireAuth: true }),
      ]);
      setRfm(r);
      setAbandoned(c);
      setBanners(b);
      setRbac(m);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load growth tools.', 'error');
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const createBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/v1/admin/banners', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({
          ...bannerForm,
          couponCode: bannerForm.couponCode.trim() || null,
          sortOrder: Number(bannerForm.sortOrder),
        }),
      });
      showToast('Homepage banner published');
      setBannerModal(false);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save banner.', 'error');
    }
  };

  const toggleBanner = async (b: BannerRow) => {
    try {
      await apiFetch(`/api/v1/admin/banners/${b.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ isActive: !b.isActive }),
      });
      showToast(b.isActive ? 'Banner hidden from homepage' : 'Banner live on homepage', 'info');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const deleteBanner = async (id: string) => {
    try {
      await apiFetch(`/api/v1/admin/banners/${id}`, { method: 'DELETE', requireAuth: true });
      showToast('Banner deleted', 'info');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const themeBadge: Record<BannerRow['theme'], string> = {
    amber: 'bg-brand text-ink',
    ink: 'bg-ink text-white',
    emerald: 'bg-success text-white',
    crimson: 'bg-danger text-white',
  };

  return (
    <AdminLayout
      title="Growth, Merchandising & Staff RBAC"
      actions={
        tab === 'banners' ? (
          <Button size="sm" onClick={() => setBannerModal(true)}>
            <Plus className="h-4 w-4" />
            <span>Add Banner</span>
          </Button>
        ) : undefined
      }
    >
      <div className="mb-5 flex flex-wrap gap-2">
        {([
          ['rfm', 'RFM Segments', Users],
          ['carts', `Abandoned Carts (${abandoned?.carts.length ?? 0})`, ShoppingBag],
          ['banners', `Homepage Banners (${banners.length})`, ImagePlus],
          ['rbac', 'Roles & Permissions', Shield],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-bold transition-colors ${
              tab === key ? 'border-ink bg-ink text-white' : 'border-border bg-bg-surface text-ink hover:bg-bg-muted'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: RFM Customer Segments */}
      {tab === 'rfm' && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="text-xs text-text-secondary">VIP Customers</div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{rfm?.summary.vip ?? 0}</div>
              <div className="mt-1 text-xs text-text-secondary">4+ orders &amp; ₹2,500+ spend</div>
            </div>
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="text-xs text-text-secondary">Loyal Repeat</div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-success">{rfm?.summary.loyal ?? 0}</div>
              <div className="mt-1 text-xs text-text-secondary">Active multi-order shoppers</div>
            </div>
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="text-xs text-text-secondary">At-Risk (&gt;14d idle)</div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-warning">{rfm?.summary.atRisk ?? 0}</div>
              <div className="mt-1 text-xs text-text-secondary">Send win-back coupon</div>
            </div>
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="text-xs text-text-secondary">New Shoppers</div>
              <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{rfm?.summary.new ?? 0}</div>
              <div className="mt-1 text-xs text-text-secondary">First-time buyers</div>
            </div>
          </div>

          <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-bg-surface">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
                  <tr>
                    <th className="px-5 py-3">Customer</th>
                    <th className="px-5 py-3">Segment</th>
                    <th className="px-5 py-3 text-right">Orders</th>
                    <th className="px-5 py-3 text-right">Last Order</th>
                    <th className="px-5 py-3 text-right">Total Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {(rfm?.customers ?? []).map((c) => (
                    <tr key={c.id} className="hover:bg-bg-page">
                      <td className="px-5 py-3">
                        <div className="font-semibold text-ink">{c.fullName}</div>
                        <div className="text-xs text-text-secondary">{c.email}</div>
                      </td>
                      <td className="px-5 py-3">
                        <StatusText
                          tone={c.segment === 'VIP' ? 'success' : c.segment === 'AT_RISK' ? 'warning' : 'neutral'}
                          label={c.segment.replace('_', ' ')}
                        />
                      </td>
                      <td className="px-5 py-3 text-right">{c.orderCount}</td>
                      <td className="px-5 py-3 text-right text-xs text-text-secondary">
                        {c.recencyDays >= 999 ? 'Never' : `${c.recencyDays}d ago`}
                      </td>
                      <td className="px-5 py-3 text-right font-bold text-ink">{formatINR(c.totalSpentPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Tab 2: Abandoned Carts */}
      {tab === 'carts' && (
        <>
          <div className="mb-4 rounded-2xl border border-border bg-bg-surface p-5">
            <div className="text-xs text-text-secondary">Total Recoverable Cart Value</div>
            <div className="mt-1 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">
              {formatINR(abandoned?.totalAbandonedValuePaise ?? 0)}
            </div>
          </div>
          <div className="space-y-3">
            {(abandoned?.carts ?? []).length === 0 ? (
              <div className="rounded-2xl border border-border bg-bg-surface p-10 text-center text-sm text-text-secondary">
                No active abandoned carts right now.
              </div>
            ) : (
              (abandoned?.carts ?? []).map((c) => (
                <div key={c.cartId} className="rounded-2xl border border-border bg-bg-surface p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                    <div>
                      <div className="font-bold text-ink">{c.customerName}</div>
                      <div className="text-xs text-text-secondary">{c.customerEmail} · Idle {c.idleHours}h</div>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="text-base font-extrabold text-ink">{formatINR(c.valuePaise)}</div>
                      <div className="text-xs text-text-secondary">{c.itemCount} items{c.couponCode ? ` · Coupon ${c.couponCode}` : ''}</div>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    {c.items.map((it, idx) => (
                      <span key={idx} className="rounded-lg bg-bg-page px-3 py-1.5 font-medium text-ink">
                        {it.productName} ({it.variantLabel}) ×{it.quantity}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}

      {/* Tab 3: Homepage Promo Banners */}
      {tab === 'banners' && (
        <div className="space-y-3">
          {banners.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-bg-surface p-5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${themeBadge[b.theme]}`}>
                    {b.badge}
                  </span>
                  <StatusText tone={b.isActive ? 'success' : 'neutral'} label={b.isActive ? 'Live' : 'Hidden'} />
                  {b.couponCode && <span className="font-mono text-xs font-bold text-ink">Code: {b.couponCode}</span>}
                </div>
                <div className="mt-1.5 text-base font-extrabold text-ink">{b.title}</div>
                <div className="text-xs text-text-secondary">{b.subtitle}</div>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => void toggleBanner(b)}>
                  {b.isActive ? 'Hide' : 'Publish'}
                </Button>
                <button
                  type="button"
                  onClick={() => void deleteBanner(b.id)}
                  className="rounded-lg p-2 text-text-secondary hover:bg-danger-soft hover:text-danger"
                  aria-label="Delete banner"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 4: Multi-Role RBAC Matrix */}
      {tab === 'rbac' && (
        <div className="space-y-6">
          <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-ink">Permission Matrix</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead className="bg-bg-muted font-semibold text-text-secondary">
                  <tr>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-3 py-3 text-center">Catalog</th>
                    <th className="px-3 py-3 text-center">Orders</th>
                    <th className="px-3 py-3 text-center">Fulfillment</th>
                    <th className="px-3 py-3 text-center">Suppliers</th>
                    <th className="px-3 py-3 text-center">Finance/GST</th>
                    <th className="px-3 py-3 text-center">Support</th>
                    <th className="px-3 py-3 text-center">Growth</th>
                    <th className="px-3 py-3 text-center">Settings</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(rbac?.matrix ?? []).map((row) => (
                    <tr key={row.role}>
                      <td className="px-5 py-3 font-bold text-ink">{row.label}</td>
                      {([row.catalog, row.orders, row.fulfillment, row.suppliers, row.finance, row.support, row.growth, row.settings]).map((ok, i) => (
                        <td key={i} className="px-3 py-3 text-center">
                          {ok ? <Check className="mx-auto h-4 w-4 text-success" /> : <span className="text-neutral-300">—</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
            <div className="border-b border-border px-5 py-4">
              <h2 className="text-base font-bold text-ink">Active Admin Staff Roster</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
                  <tr>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Email</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3 text-right">Last Login</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {(rbac?.staffUsers ?? []).map((u) => (
                    <tr key={`${u.id}-${u.roleCode}`}>
                      <td className="px-5 py-3 font-semibold text-ink">{u.fullName}</td>
                      <td className="px-5 py-3 text-xs text-text-secondary">{u.email}</td>
                      <td className="px-5 py-3 font-mono text-xs font-bold text-ink">{u.roleCode}</td>
                      <td className="px-5 py-3 text-right text-xs text-text-secondary">
                        {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Banner Modal */}
      {bannerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-lg font-bold text-ink">Add Homepage Banner</h2>
              <button type="button" onClick={() => setBannerModal(false)} className="rounded-lg p-1 hover:bg-bg-muted"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={createBanner} className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Badge"><input required value={bannerForm.badge} onChange={(e) => setBannerForm({ ...bannerForm, badge: e.target.value })} className={inputClass} /></Field>
                <Field label="Theme">
                  <select value={bannerForm.theme} onChange={(e) => setBannerForm({ ...bannerForm, theme: e.target.value as BannerRow['theme'] })} className={inputClass}>
                    <option value="amber">Yellow / Brand</option>
                    <option value="ink">Obsidian / Dark</option>
                    <option value="emerald">Fresh Green</option>
                    <option value="crimson">Festive Crimson</option>
                  </select>
                </Field>
              </div>
              <Field label="Headline"><input required value={bannerForm.title} onChange={(e) => setBannerForm({ ...bannerForm, title: e.target.value })} className={inputClass} /></Field>
              <Field label="Subtitle"><input required value={bannerForm.subtitle} onChange={(e) => setBannerForm({ ...bannerForm, subtitle: e.target.value })} className={inputClass} /></Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="CTA Button"><input required value={bannerForm.ctaLabel} onChange={(e) => setBannerForm({ ...bannerForm, ctaLabel: e.target.value })} className={inputClass} /></Field>
                <Field label="Coupon Code (optional)"><input value={bannerForm.couponCode} onChange={(e) => setBannerForm({ ...bannerForm, couponCode: e.target.value.toUpperCase() })} className={`${inputClass} font-mono uppercase`} /></Field>
              </div>
              <Field label="Target Route"><input required value={bannerForm.ctaHref} onChange={(e) => setBannerForm({ ...bannerForm, ctaHref: e.target.value })} className={inputClass} /></Field>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setBannerModal(false)}>Cancel</Button>
                <Button type="submit">Publish Banner</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
