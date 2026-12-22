import React, { useEffect, useState } from 'react';
import { Clock, Pencil, Plus, RotateCw, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatDateTime, paiseToRupees } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, Field, inputClass, StatusText } from '../../components/ui/Primitives.tsx';
import type { DeliverySlot } from '../../types.ts';

export function AdminNotificationsPage() {
  const { showToast } = useApp();
  const [data, setData] = useState<{
    mode: string;
    liveConfigured: boolean;
    events: Array<{
      id: string;
      eventType: string;
      adapterMode: string;
      recipientPhone: string;
      templateName: string;
      status: string;
      attemptCount: number;
      lastError: string | null;
      createdAt: string;
    }>;
  } | null>(null);

  const load = async () => {
    setData(await apiFetch('/api/v1/admin/notifications', { requireAuth: true }));
  };

  useEffect(() => {
    void load();
  }, []);

  const retry = async (id: string) => {
    await apiFetch(`/api/v1/admin/notifications/${id}/retry`, { method: 'POST', requireAuth: true });
    showToast('Notification retry dispatched', 'info');
    await load();
  };

  return (
    <AdminLayout title="WhatsApp Notification Log">
      {data && !data.liveConfigured && (
        <div className="mb-5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs text-ink">
          <strong>Mock adapter active:</strong> WhatsApp Business Cloud API credentials are not configured. Events are safely recorded below with status <strong>MOCK_LOGGED</strong> and are never falsely marked as delivered.
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
              <tr>
                <th className="px-5 py-3">Time</th>
                <th className="px-5 py-3">Event</th>
                <th className="px-5 py-3">Recipient</th>
                <th className="px-5 py-3">Mode</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Note</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {!data || data.events.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-text-secondary">No notification events yet. Placing or updating an order creates outbox entries automatically.</td></tr>
              ) : data.events.map((e) => (
                <tr key={e.id}>
                  <td className="px-5 py-3 text-xs text-text-secondary whitespace-nowrap">{formatDateTime(e.createdAt)}</td>
                  <td className="px-5 py-3 font-medium text-ink">{e.eventType}</td>
                  <td className="px-5 py-3 font-mono text-xs">{e.recipientPhone}</td>
                  <td className="px-5 py-3 text-xs">{e.adapterMode}</td>
                  <td className="px-5 py-3">
                    <StatusText
                      tone={e.status === 'SENT' ? 'success' : e.status === 'MOCK_LOGGED' ? 'warning' : 'danger'}
                      label={e.status === 'MOCK_LOGGED' ? 'MOCK — NOT SENT' : e.status}
                    />
                  </td>
                  <td className="max-w-xs truncate px-5 py-3 text-xs text-text-secondary">{e.lastError ?? '—'}</td>
                  <td className="px-5 py-3 text-right">
                    {e.status !== 'SENT' && (
                      <Button size="sm" variant="outline" onClick={() => retry(e.id)}>
                        <RotateCw className="h-3.5 w-3.5" />
                        Retry
                      </Button>
                    )}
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

export function AdminActivityPage() {
  const [rows, setRows] = useState<Array<{
    id: string;
    action: string;
    entityType: string;
    entityId: string | null;
    actorName: string;
    actorEmail: string;
    createdAt: string;
  }>>([]);

  useEffect(() => {
    apiFetch<typeof rows>('/api/v1/admin/activity-logs', { requireAuth: true }).then(setRows).catch(() => {});
  }, []);

  return (
    <AdminLayout title="Admin Activity Log">
      <div className="overflow-hidden rounded-2xl border border-border bg-bg-surface">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-5 py-3">Actor</th>
                <th className="px-5 py-3">Action</th>
                <th className="px-5 py-3">Entity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.length === 0 ? (
                <tr><td colSpan={4} className="px-5 py-10 text-center text-text-secondary">No activity recorded yet.</td></tr>
              ) : rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-5 py-3 text-xs text-text-secondary whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                  <td className="px-5 py-3">{r.actorName} <span className="text-xs text-text-secondary">({r.actorEmail})</span></td>
                  <td className="px-5 py-3 font-mono text-xs font-semibold text-ink">{r.action}</td>
                  <td className="px-5 py-3 text-xs text-text-secondary">{r.entityType}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}

export function AdminSettingsPage() {
  const { showToast, refreshConfig } = useApp();
  const [form, setForm] = useState({
    storeName: 'YelloMart',
    supportPhone: '',
    supportEmail: '',
    ownerWhatsappPhone: '',
    deliveryFeeRupees: 40,
    freeDeliveryThresholdRupees: 499,
    codEnabled: true,
    codMaxOrderRupees: 10000,
    defaultLowStockThreshold: 10,
  });
  const [integrations, setIntegrations] = useState<{
    razorpayMode: string;
    whatsappMode: string;
    storageMode: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [slots, setSlots] = useState<DeliverySlot[]>([]);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [slotBusy, setSlotBusy] = useState(false);
  const [slotForm, setSlotForm] = useState({
    label: '',
    startTime: '09:00',
    endTime: '11:00',
    maxOrdersPerDay: 40,
    sortOrder: 10,
  });

  const loadSettings = async () => {
    const d = await apiFetch<{
      settings: {
        storeName: string;
        supportPhone: string;
        supportEmail: string;
        ownerWhatsappPhone: string;
        deliveryFeePaise: number;
        freeDeliveryThresholdPaise: number;
        codEnabled: boolean;
        codMaxOrderPaise: number | null;
        defaultLowStockThreshold: number;
      } | null;
      deliverySlots: DeliverySlot[];
      integrations: { razorpayMode: string; whatsappMode: string; storageMode: string };
    }>('/api/v1/admin/settings', { requireAuth: true });
    if (d.settings) {
      setForm({
        storeName: d.settings.storeName,
        supportPhone: d.settings.supportPhone,
        supportEmail: d.settings.supportEmail,
        ownerWhatsappPhone: d.settings.ownerWhatsappPhone ?? '',
        deliveryFeeRupees: paiseToRupees(d.settings.deliveryFeePaise),
        freeDeliveryThresholdRupees: paiseToRupees(d.settings.freeDeliveryThresholdPaise),
        codEnabled: d.settings.codEnabled,
        codMaxOrderRupees: d.settings.codMaxOrderPaise ? paiseToRupees(d.settings.codMaxOrderPaise) : 10000,
        defaultLowStockThreshold: d.settings.defaultLowStockThreshold,
      });
    }
    setSlots(d.deliverySlots ?? []);
    setIntegrations(d.integrations);
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  const resetSlotForm = () => {
    setEditingSlotId(null);
    setSlotForm({ label: '', startTime: '09:00', endTime: '11:00', maxOrdersPerDay: 40, sortOrder: 10 });
  };

  const handleSaveSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setSlotBusy(true);
    try {
      const payload = {
        label: slotForm.label,
        startTime: slotForm.startTime,
        endTime: slotForm.endTime,
        maxOrdersPerDay: Number(slotForm.maxOrdersPerDay) > 0 ? Number(slotForm.maxOrdersPerDay) : null,
        sortOrder: Number(slotForm.sortOrder) || 0,
      };
      if (editingSlotId) {
        await apiFetch(`/api/v1/admin/delivery-slots/${editingSlotId}`, {
          method: 'PATCH',
          requireAuth: true,
          body: JSON.stringify(payload),
        });
        showToast('Delivery slot updated');
      } else {
        await apiFetch('/api/v1/admin/delivery-slots', {
          method: 'POST',
          requireAuth: true,
          body: JSON.stringify(payload),
        });
        showToast('Delivery slot added');
      }
      resetSlotForm();
      await Promise.all([loadSettings(), refreshConfig()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save slot.', 'error');
    } finally {
      setSlotBusy(false);
    }
  };

  const handleToggleSlot = async (id: string) => {
    try {
      await apiFetch(`/api/v1/admin/delivery-slots/${id}/toggle`, { method: 'PATCH', requireAuth: true });
      await Promise.all([loadSettings(), refreshConfig()]);
      showToast('Slot status updated', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update slot.', 'error');
    }
  };

  const handleDeleteSlot = async (id: string) => {
    try {
      await apiFetch(`/api/v1/admin/delivery-slots/${id}`, { method: 'DELETE', requireAuth: true });
      if (editingSlotId === id) resetSlotForm();
      await Promise.all([loadSettings(), refreshConfig()]);
      showToast('Delivery slot removed', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete slot.', 'error');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/v1/admin/settings', {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify(form),
      });
      await refreshConfig();
      showToast('Store settings saved');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout title="Store Settings">
      <div className="grid gap-6 lg:grid-cols-12">
        <form onSubmit={handleSave} className="space-y-4 rounded-2xl border border-border bg-bg-surface p-6 lg:col-span-8">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Store Name">
              <input required value={form.storeName} onChange={(e) => setForm({ ...form, storeName: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Support Phone">
              <input value={form.supportPhone} onChange={(e) => setForm({ ...form, supportPhone: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Support Email">
              <input value={form.supportEmail} onChange={(e) => setForm({ ...form, supportEmail: e.target.value })} className={inputClass} />
            </Field>
            <Field label="Owner WhatsApp Phone (for order alerts)">
              <input value={form.ownerWhatsappPhone} onChange={(e) => setForm({ ...form, ownerWhatsappPhone: e.target.value })} className={inputClass} placeholder="+91 9876543210" />
            </Field>
            <Field label="Delivery Fee (₹)">
              <input type="number" min={0} value={form.deliveryFeeRupees} onChange={(e) => setForm({ ...form, deliveryFeeRupees: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Free Delivery Threshold (₹)">
              <input type="number" min={0} value={form.freeDeliveryThresholdRupees} onChange={(e) => setForm({ ...form, freeDeliveryThresholdRupees: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Max COD Order (₹)">
              <input type="number" min={0} value={form.codMaxOrderRupees} onChange={(e) => setForm({ ...form, codMaxOrderRupees: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="Default Low-Stock Threshold">
              <input type="number" min={0} value={form.defaultLowStockThreshold} onChange={(e) => setForm({ ...form, defaultLowStockThreshold: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>

          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={form.codEnabled} onChange={(e) => setForm({ ...form, codEnabled: e.target.checked })} className="accent-ink" />
            Enable Cash on Delivery (COD)
          </label>

          <Button type="submit" loading={saving}>Save Settings</Button>
        </form>

        <aside className="space-y-4 rounded-2xl border border-border bg-bg-surface p-6 text-sm lg:col-span-4">
          <h2 className="text-base font-bold text-ink">Integration Status</h2>
          <div className="space-y-2.5 text-xs">
            <div className="flex justify-between border-b border-border pb-2">
              <span className="text-text-secondary">Database</span>
              <span className="font-semibold text-success">PostgreSQL (Cloud SQL)</span>
            </div>
            <div className="flex justify-between border-b border-border pb-2">
              <span className="text-text-secondary">Razorpay</span>
              <span className="font-semibold text-ink">{integrations?.razorpayMode ?? '—'}</span>
            </div>
            <div className="flex justify-between border-b border-border pb-2">
              <span className="text-text-secondary">WhatsApp</span>
              <span className="font-semibold text-ink">{integrations?.whatsappMode ?? '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-text-secondary">Image Storage</span>
              <span className="font-semibold text-ink">{integrations?.storageMode ?? 'local'}</span>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-text-secondary">
            API keys and tokens are configured exclusively via server environment variables documented in <code className="font-mono">.env.example</code>.
          </p>
        </aside>
      </div>

      {/* Delivery Slots CRUD Editor */}
      <section className="mt-8 rounded-2xl border border-border bg-bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-ink">
              <Clock className="h-4 w-4" />
              Delivery Slots Editor
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              Control the same-day delivery time windows customers can select during checkout.
            </p>
          </div>
          {editingSlotId && (
            <Button size="sm" variant="ghost" onClick={resetSlotForm}>Cancel edit</Button>
          )}
        </div>

        <form onSubmit={handleSaveSlot} className="mt-5 grid gap-3 rounded-xl bg-bg-page p-4 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <Field label="Slot Label">
              <input
                required
                value={slotForm.label}
                onChange={(e) => setSlotForm({ ...slotForm, label: e.target.value })}
                placeholder="Morning · 7:00 AM – 9:30 AM"
                className={inputClass}
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Start">
              <input
                required
                type="time"
                value={slotForm.startTime}
                onChange={(e) => setSlotForm({ ...slotForm, startTime: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="End">
              <input
                required
                type="time"
                value={slotForm.endTime}
                onChange={(e) => setSlotForm({ ...slotForm, endTime: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Daily Cap">
              <input
                type="number"
                min={0}
                value={slotForm.maxOrdersPerDay}
                onChange={(e) => setSlotForm({ ...slotForm, maxOrdersPerDay: Number(e.target.value) })}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="flex items-end sm:col-span-2">
            <Button type="submit" loading={slotBusy} className="h-11 w-full">
              <Plus className="h-4 w-4" />
              <span>{editingSlotId ? 'Update' : 'Add Slot'}</span>
            </Button>
          </div>
        </form>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
              <tr>
                <th className="px-4 py-2.5">Label</th>
                <th className="px-4 py-2.5">Window</th>
                <th className="px-4 py-2.5">Max / Day</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {slots.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-xs text-text-secondary">
                    No delivery slots yet. Add one above so customers can choose a slot at checkout.
                  </td>
                </tr>
              ) : (
                slots.map((s) => (
                  <tr key={s.id} className="hover:bg-bg-page">
                    <td className="px-4 py-3 font-semibold text-ink">{s.label}</td>
                    <td className="px-4 py-3 font-mono text-xs text-text-secondary">
                      {s.startTime} – {s.endTime}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-xs">{s.maxOrdersPerDay ?? 'Unlimited'}</td>
                    <td className="px-4 py-3">
                      <StatusText tone={s.isActive ? 'success' : 'neutral'} label={s.isActive ? 'Active' : 'Paused'} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingSlotId(s.id);
                            setSlotForm({
                              label: s.label,
                              startTime: s.startTime,
                              endTime: s.endTime,
                              maxOrdersPerDay: s.maxOrdersPerDay ?? 0,
                              sortOrder: s.sortOrder,
                            });
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void handleToggleSlot(s.id)}>
                          {s.isActive ? 'Pause' : 'Enable'}
                        </Button>
                        <button
                          type="button"
                          aria-label={`Delete ${s.label}`}
                          onClick={() => void handleDeleteSlot(s.id)}
                          className="rounded-lg p-1.5 text-text-secondary hover:bg-danger-soft hover:text-danger"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </AdminLayout>
  );
}
