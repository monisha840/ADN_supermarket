import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, Heart, HelpCircle, LogOut, MapPin, Package, Plus, RotateCcw, Trash2, User } from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { apiFetch, downloadAuthenticatedFile } from '../../lib/api.ts';
import { formatDate, formatINR } from '../../lib/format.ts';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../../../shared/constants.ts';
import { ProductCard } from '../../components/storefront/ProductCard.tsx';
import { Button, ConfirmDialog, EmptyState, Field, inputClass, StatusText } from '../../components/ui/Primitives.tsx';
import { AndroidAppCard } from '../../components/storefront/AndroidAppPromo.tsx';
import type { Address, OrderRecord, ProductSummary } from '../../types.ts';

export function AccountPage() {
  const { user, authLoading, logout, refreshUser, refreshCart, showToast } = useApp();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'orders' | 'addresses' | 'wishlist' | 'profile'>('orders');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [wishlist, setWishlist] = useState<ProductSummary[]>([]);
  const [loading, setLoading] = useState(true);

  // Profile form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // New Address form
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrForm, setAddrForm] = useState({
    label: 'Home',
    recipientName: '',
    phone: '',
    line1: '',
    line2: '',
    landmark: '',
    city: '',
    state: '',
    postalCode: '',
    isDefault: false,
  });
  const [deleteAddrId, setDeleteAddrId] = useState<string | null>(null);

  useEffect(() => {
    // Wait for the session check on a fresh page load before deciding the user is signed out.
    if (authLoading) return;
    if (!user) {
      navigate('/login');
      return;
    }
    setFullName(user.fullName);
    setPhone(user.phone ?? '');
    setLoading(true);
    Promise.all([
      apiFetch<OrderRecord[]>('/api/v1/orders', { requireAuth: true }),
      apiFetch<Address[]>('/api/v1/account/addresses', { requireAuth: true }),
      apiFetch<ProductSummary[]>('/api/v1/account/wishlist', { requireAuth: true }),
    ])
      .then(([o, a, w]) => {
        setOrders(o);
        setAddresses(a);
        setWishlist(w);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [authLoading, user, navigate]);

  if (!user) return null;

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiFetch('/api/v1/account/profile', {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ fullName, phone }),
      });
      await refreshUser();
      showToast('Profile updated');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const saveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await apiFetch<Address>('/api/v1/account/addresses', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify(addrForm),
      });
      setAddresses((prev) => [created, ...prev.map((a) => (addrForm.isDefault ? { ...a, isDefault: false } : a))]);
      setShowAddrForm(false);
      setAddrForm({ label: 'Home', recipientName: '', phone: '', line1: '', line2: '', landmark: '', city: '', state: '', postalCode: '', isDefault: false });
      showToast('Address saved');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save address.', 'error');
    }
  };

  const confirmDeleteAddr = async () => {
    if (!deleteAddrId) return;
    try {
      await apiFetch(`/api/v1/account/addresses/${deleteAddrId}`, { method: 'DELETE', requireAuth: true });
      setAddresses((prev) => prev.filter((a) => a.id !== deleteAddrId));
      showToast('Address deleted', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete address.', 'error');
    } finally {
      setDeleteAddrId(null);
    }
  };

  const handleBuyAgain = async (orderId: string) => {
    try {
      const res = await apiFetch<{ added: number; skipped: string[] }>(`/api/v1/orders/${orderId}/buy-again`, {
        method: 'POST',
        requireAuth: true,
      });
      await refreshCart();
      showToast(
        res.skipped.length
          ? `Added ${res.added} items (${res.skipped.length} out of stock).`
          : `Added ${res.added} items to your cart.`,
      );
      navigate('/cart');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to re-add items.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <AndroidAppCard className="mb-6" />
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">My Account</h1>
          <p className="mt-1 text-sm text-text-secondary">
            {user.fullName} · {user.email}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/support">
            <Button variant="outline">
              <HelpCircle className="h-4 w-4" />
              <span>Help &amp; Refunds</span>
            </Button>
          </Link>
          <Button
            variant="outline"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="no-scrollbar mt-5 flex gap-1 overflow-x-auto rounded-xl bg-bg-muted p-1">
        {[
          { id: 'orders', label: 'Orders', icon: Package },
          { id: 'addresses', label: 'Addresses', icon: MapPin },
          { id: 'wishlist', label: 'Wishlist', icon: Heart },
          { id: 'profile', label: 'Profile', icon: User },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors whitespace-nowrap ${
                tab === t.id ? 'bg-bg-surface text-ink shadow-xs' : 'text-text-secondary hover:text-ink'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-6">
        {tab === 'orders' && (
          loading ? (
            <div className="space-y-3">
              <div className="h-28 animate-pulse rounded-2xl bg-bg-muted" />
              <div className="h-28 animate-pulse rounded-2xl bg-bg-muted" />
            </div>
          ) : orders.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No orders yet"
              description="Once you place an order, you can track its delivery timeline and download invoices here."
              action={<Button onClick={() => navigate('/catalog')}>Start Shopping</Button>}
            />
          ) : (
            <div className="space-y-4">
              {orders.map((order) => (
                <div key={order.id} className="rounded-2xl border border-border bg-bg-surface p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                    <div>
                      <Link to={`/orders/${order.id}`} className="font-mono text-sm font-bold text-ink hover:underline">
                        {order.orderNumber}
                      </Link>
                      <span className="mx-2 text-border">·</span>
                      <span className="text-xs text-text-secondary">{formatDate(order.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <StatusText
                        tone={
                          order.orderStatus === 'DELIVERED'
                            ? 'success'
                            : order.orderStatus === 'CANCELLED'
                              ? 'danger'
                              : 'warning'
                        }
                        label={ORDER_STATUS_LABELS[order.orderStatus]}
                      />
                      <span className="text-base font-extrabold tabular-nums text-ink">
                        {formatINR(order.grandTotalPaise)}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-text-secondary">
                      {order.items?.length ?? 0} item(s) · {order.paymentMethod} ({PAYMENT_STATUS_LABELS[order.paymentStatus]})
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => handleBuyAgain(order.id)}>
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Buy Again</span>
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          downloadAuthenticatedFile(`/api/v1/orders/${order.id}/invoice`, `invoice-${order.orderNumber}.pdf`).catch(
                            (e) => showToast(e.message, 'error'),
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Invoice</span>
                      </Button>
                      <Link to={`/orders/${order.id}`}>
                        <Button size="sm" variant="dark">Track Order</Button>
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {tab === 'addresses' && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <Button variant="dark" onClick={() => setShowAddrForm((v) => !v)}>
                <Plus className="h-4 w-4" />
                <span>{showAddrForm ? 'Close Form' : 'Add Address'}</span>
              </Button>
            </div>

            {showAddrForm && (
              <form onSubmit={saveAddress} className="grid gap-4 rounded-2xl border border-border bg-bg-surface p-6 sm:grid-cols-2">
                <Field label="Label">
                  <input required value={addrForm.label} onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })} className={inputClass} placeholder="Home / Office" />
                </Field>
                <Field label="Recipient Name">
                  <input required value={addrForm.recipientName} onChange={(e) => setAddrForm({ ...addrForm, recipientName: e.target.value })} className={inputClass} />
                </Field>
                <Field label="Mobile Number">
                  <input required value={addrForm.phone} onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })} className={inputClass} />
                </Field>
                <Field label="Postal Code">
                  <input required value={addrForm.postalCode} onChange={(e) => setAddrForm({ ...addrForm, postalCode: e.target.value })} className={inputClass} />
                </Field>
                <div className="sm:col-span-2">
                  <Field label="House / Street Address">
                    <input required value={addrForm.line1} onChange={(e) => setAddrForm({ ...addrForm, line1: e.target.value })} className={inputClass} />
                  </Field>
                </div>
                <Field label="City">
                  <input required value={addrForm.city} onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })} className={inputClass} />
                </Field>
                <Field label="State">
                  <input required value={addrForm.state} onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })} className={inputClass} />
                </Field>
                <label className="flex items-center gap-2 text-sm text-ink sm:col-span-2">
                  <input
                    type="checkbox"
                    checked={addrForm.isDefault}
                    onChange={(e) => setAddrForm({ ...addrForm, isDefault: e.target.checked })}
                    className="accent-ink"
                  />
                  Set as default delivery address
                </label>
                <div className="sm:col-span-2">
                  <Button type="submit">Save Address</Button>
                </div>
              </form>
            )}

            {addresses.length === 0 ? (
              <EmptyState icon={MapPin} title="No saved addresses" description="Save your delivery addresses for faster checkout." />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {addresses.map((a) => (
                  <div key={a.id} className="rounded-2xl border border-border bg-bg-surface p-5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-ink">
                        {a.label} {a.isDefault ? '· Default' : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => setDeleteAddrId(a.id)}
                        aria-label={`Delete ${a.label}`}
                        className="rounded-lg p-1.5 text-text-secondary hover:bg-danger-soft hover:text-danger"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="mt-2 text-sm font-medium text-ink">{a.recipientName}</p>
                    <p className="text-sm text-text-secondary">
                      {a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city}, {a.state} – {a.postalCode}
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">{a.phone}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'wishlist' && (
          wishlist.length === 0 ? (
            <EmptyState
              icon={Heart}
              title="Your wishlist is empty"
              description="Tap the heart icon on any product to save it for later."
              action={<Button onClick={() => navigate('/catalog')}>Browse Catalogue</Button>}
            />
          ) : (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-5">
              {wishlist.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )
        )}

        {tab === 'profile' && (
          <form onSubmit={saveProfile} className="max-w-lg space-y-4 rounded-2xl border border-border bg-bg-surface p-6">
            <Field label="Email Address" hint="Email cannot be changed here.">
              <input value={user.email} disabled className={inputClass} />
            </Field>
            <Field label="Full Name">
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
            </Field>
            <Field label="Mobile Number">
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} placeholder="+91 9876543210" />
            </Field>
            <Button type="submit" loading={savingProfile}>Save Changes</Button>
          </form>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteAddrId)}
        title="Delete saved address?"
        description="This will remove the address from your account. Past order records are never affected."
        confirmLabel="Delete Address"
        destructive
        onCancel={() => setDeleteAddrId(null)}
        onConfirm={confirmDeleteAddr}
      />
    </div>
  );
}
