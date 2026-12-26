import React, { useEffect, useMemo, useState } from 'react';
import {
  Bike,
  CheckCircle2,
  MapPin,
  Pencil,
  Phone,
  Plus,
  Star,
  Trash2,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, ConfirmDialog, Field, inputClass } from '../../components/ui/Primitives.tsx';

export interface DriverRow {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  vehicleType: 'EV_SCOOTER' | 'BIKE' | 'VAN';
  vehicleNumber: string;
  zone: string;
  status: 'AVAILABLE' | 'ON_DELIVERY' | 'OFF_DUTY';
  isActive: boolean;
  completedDeliveries: number;
  ratingTenths: number;
  joinedAt: string;
  activeOrderCount: number;
}

const VEHICLE_LABELS: Record<DriverRow['vehicleType'], string> = {
  EV_SCOOTER: 'EV Scooter',
  BIKE: 'Motorbike',
  VAN: 'Bulk Delivery Van',
};

const STATUS_META: Record<DriverRow['status'], { label: string; tone: 'success' | 'warning' | 'neutral' }> = {
  AVAILABLE: { label: 'Available', tone: 'success' },
  ON_DELIVERY: { label: 'On Delivery', tone: 'warning' },
  OFF_DUTY: { label: 'Off Duty', tone: 'neutral' },
};

export function AdminDriversPage() {
  const { showToast } = useApp();
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | DriverRow['status']>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DriverRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DriverRow | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    vehicleType: 'EV_SCOOTER' as DriverRow['vehicleType'],
    vehicleNumber: '',
    zone: 'Central Zone',
    status: 'AVAILABLE' as DriverRow['status'],
    ratingTenths: 48,
  });

  const loadDrivers = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<DriverRow[]>('/api/v1/admin/drivers', { requireAuth: true });
      setDrivers(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load drivers.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDrivers();
  }, []);

  const stats = useMemo(() => {
    const active = drivers.filter((d) => d.isActive);
    return {
      total: active.length,
      available: active.filter((d) => d.status === 'AVAILABLE').length,
      onDelivery: active.filter((d) => d.status === 'ON_DELIVERY').length,
      offDuty: active.filter((d) => d.status === 'OFF_DUTY').length,
      totalCompleted: active.reduce((acc, d) => acc + d.completedDeliveries, 0),
    };
  }, [drivers]);

  const filtered = useMemo(() => {
    if (statusFilter === 'ALL') return drivers;
    return drivers.filter((d) => d.status === statusFilter);
  }, [drivers, statusFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      fullName: '',
      phone: '',
      email: '',
      vehicleType: 'EV_SCOOTER',
      vehicleNumber: '',
      zone: 'Anna Nagar & Kilpauk',
      status: 'AVAILABLE',
      ratingTenths: 48,
    });
    setModalOpen(true);
  };

  const openEdit = (d: DriverRow) => {
    setEditing(d);
    setForm({
      fullName: d.fullName,
      phone: d.phone,
      email: d.email ?? '',
      vehicleType: d.vehicleType,
      vehicleNumber: d.vehicleNumber,
      zone: d.zone,
      status: d.status,
      ratingTenths: d.ratingTenths,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/api/v1/admin/drivers/${editing.id}`, {
          method: 'PATCH',
          requireAuth: true,
          body: JSON.stringify(form),
        });
        showToast('Driver updated');
      } else {
        await apiFetch('/api/v1/admin/drivers', {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify(form),
        });
        showToast('Driver added to fleet');
      }
      setModalOpen(false);
      await loadDrivers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save driver.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const quickStatusChange = async (d: DriverRow, status: DriverRow['status']) => {
    try {
      await apiFetch(`/api/v1/admin/drivers/${d.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({ status }),
      });
      setDrivers((prev) => prev.map((x) => (x.id === d.id ? { ...x, status } : x)));
      showToast(`${d.fullName} marked ${STATUS_META[status].label}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/v1/admin/drivers/${deleteTarget.id}`, {
        method: 'DELETE',
        requireAuth: true,
      });
      showToast('Driver removed', 'info');
      setDeleteTarget(null);
      await loadDrivers();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove driver.', 'error');
    }
  };

  return (
    <AdminLayout
      title="Delivery Drivers & Fleet"
      actions={
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          <span>Add Driver</span>
        </Button>
      }
    >
      {/* Fleet KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs font-medium text-text-secondary">
            <span>Total Riders</span>
            <Truck className="h-4 w-4" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{stats.total}</div>
          <div className="mt-1 text-xs text-text-secondary tabular-nums">
            {stats.totalCompleted.toLocaleString('en-IN')} lifetime deliveries
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs font-medium text-text-secondary">
            <span>Available Now</span>
            <CheckCircle2 className="h-4 w-4 text-success" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-success">{stats.available}</div>
          <div className="mt-1 text-xs text-text-secondary">Ready for dispatch</div>
        </div>
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs font-medium text-text-secondary">
            <span>On Delivery</span>
            <Zap className="h-4 w-4 text-warning" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-warning">{stats.onDelivery}</div>
          <div className="mt-1 text-xs text-text-secondary">Active routes in progress</div>
        </div>
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs font-medium text-text-secondary">
            <span>Off Duty</span>
            <Bike className="h-4 w-4 text-text-secondary" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{stats.offDuty}</div>
          <div className="mt-1 text-xs text-text-secondary">Scheduled next shift</div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="mt-6 mb-4 flex flex-wrap items-center gap-2">
        {(['ALL', 'AVAILABLE', 'ON_DELIVERY', 'OFF_DUTY'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
              statusFilter === st
                ? 'border-ink bg-ink text-white'
                : 'border-border bg-bg-surface text-ink hover:bg-bg-muted'
            }`}
          >
            {st === 'ALL' ? `All (${drivers.length})` : STATUS_META[st].label}
          </button>
        ))}
      </div>

      {/* Drivers Table */}
      <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-sm">
            <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
              <tr>
                <th className="px-5 py-3">Rider</th>
                <th className="px-5 py-3">Vehicle</th>
                <th className="px-5 py-3">Assigned Zone</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Active / Done</th>
                <th className="px-5 py-3 text-right">Rating</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-text-secondary">Loading delivery fleet…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-text-secondary">No drivers found for this filter.</td></tr>
              ) : (
                filtered.map((d) => (
                  <tr key={d.id} className="hover:bg-bg-page">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-ink">{d.fullName}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-text-secondary">
                        <Phone className="h-3 w-3" />
                        <span className="tabular-nums">{d.phone}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="text-xs font-semibold text-ink">{VEHICLE_LABELS[d.vehicleType]}</div>
                      <div className="font-mono text-xs text-text-secondary">{d.vehicleNumber}</div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5 text-xs text-ink">
                        <MapPin className="h-3.5 w-3.5 text-text-secondary" />
                        <span>{d.zone}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Change status for ${d.fullName}`}
                          value={d.status}
                          onChange={(e) => void quickStatusChange(d, e.target.value as DriverRow['status'])}
                          className="h-8 rounded-lg border border-border bg-bg-surface px-2 text-xs font-semibold focus:border-ink focus:outline-none"
                        >
                          <option value="AVAILABLE">Available</option>
                          <option value="ON_DELIVERY">On Delivery</option>
                          <option value="OFF_DUTY">Off Duty</option>
                        </select>
                        <span
                          className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                            d.status === 'AVAILABLE'
                              ? 'bg-success'
                              : d.status === 'ON_DELIVERY'
                                ? 'bg-warning'
                                : 'bg-neutral-400'
                          }`}
                          title={STATUS_META[d.status].label}
                        />
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-xs">
                      <span className="font-bold text-ink">{d.activeOrderCount}</span>
                      <span className="text-text-secondary"> active · {d.completedDeliveries} done</span>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-ink">
                        <Star className="h-3.5 w-3.5 fill-brand text-brand" />
                        {(d.ratingTenths / 10).toFixed(1)}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => openEdit(d)} aria-label={`Edit ${d.fullName}`}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(d)} aria-label={`Remove ${d.fullName}`}>
                          <Trash2 className="h-3.5 w-3.5 text-danger" />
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

      {/* Add / Edit Driver Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-bg-surface p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h2 className="text-lg font-bold text-ink">{editing ? 'Edit Driver' : 'Add Delivery Driver'}</h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close modal" className="rounded-lg p-1 hover:bg-bg-muted">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Full Name">
                  <input required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className={inputClass} />
                </Field>
                <Field label="Mobile Number">
                  <input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 98..." className={inputClass} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Vehicle Type">
                  <select value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value as DriverRow['vehicleType'] })} className={inputClass}>
                    <option value="EV_SCOOTER">EV Scooter</option>
                    <option value="BIKE">Motorbike</option>
                    <option value="VAN">Bulk Delivery Van</option>
                  </select>
                </Field>
                <Field label="Vehicle Number">
                  <input required value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value.toUpperCase() })} placeholder="TN-09-EV-1234" className={`${inputClass} font-mono uppercase`} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Delivery Zone">
                  <input required value={form.zone} onChange={(e) => setForm({ ...form, zone: e.target.value })} className={inputClass} />
                </Field>
                <Field label="Current Status">
                  <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as DriverRow['status'] })} className={inputClass}>
                    <option value="AVAILABLE">Available</option>
                    <option value="ON_DELIVERY">On Delivery</option>
                    <option value="OFF_DUTY">Off Duty</option>
                  </select>
                </Field>
              </div>
              <Field label="Email (optional)">
                <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
              </Field>
              <div className="flex justify-end gap-2 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>Cancel</Button>
                <Button type="submit" loading={saving}>{editing ? 'Save Driver' : 'Add Driver'}</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove delivery driver?"
        description={`Remove ${deleteTarget?.fullName ?? 'this driver'} from the fleet? Past orders will keep their historical snapshots.`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </AdminLayout>
  );
}
