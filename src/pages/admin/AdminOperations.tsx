import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Pencil, Plus, QrCode, RefreshCw, RotateCw, Send, Smartphone, Trash2 } from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatDateTime, paiseToRupees } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, Field, inputClass, StatusText } from '../../components/ui/Primitives.tsx';
import type { DeliverySlot } from '../../types.ts';
import { isDemoAccount } from '../../lib/demo.ts';

type EvolutionStatus = {
  mode: string;
  evolutionSelected: boolean;
  configured: boolean;
  apiUrl: string | null;
  instance: string;
  instanceExists: boolean | null;
  connected: boolean;
  loggedIn: boolean;
  phone: string | null;
  profileName: string | null;
  error: string | null;
};

/** "919876543210" -> "+91 98765 43210"; other countries just get a leading +. */
function formatLinkedPhone(digits: string): string {
  if (digits.length === 12 && digits.startsWith('91')) return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  return `+${digits}`;
}

function EvolutionWhatsAppPanel() {
  const { showToast } = useApp();
  const [status, setStatus] = useState<EvolutionStatus | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState<'status' | 'connect' | 'qr' | 'test' | null>(null);
  const [phone, setPhone] = useState('');
  const [text, setText] = useState('');

  const errMsg = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

  const loadStatus = async () => {
    setBusy('status');
    try {
      const s = await apiFetch<EvolutionStatus>('/api/v1/admin/whatsapp/evolution/status', { requireAuth: true });
      setStatus(s);
      if (s.loggedIn) setQr(null);
    } catch (err) {
      showToast(errMsg(err, 'Unable to load WhatsApp status'), 'error');
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  // While a QR is shown, poll status so the panel flips to "Connected" after the scan.
  useEffect(() => {
    if (!qr) return;
    const t = window.setInterval(async () => {
      try {
        const s = await apiFetch<EvolutionStatus>('/api/v1/admin/whatsapp/evolution/status', { requireAuth: true });
        setStatus(s);
        if (s.loggedIn) {
          setQr(null);
          showToast('WhatsApp linked successfully', 'success');
        }
      } catch {
        /* keep polling */
      }
    }, 5000);
    return () => window.clearInterval(t);
  }, [qr]);

  const fetchQr = async () => {
    setBusy('qr');
    try {
      const res = await apiFetch<{ qrImage: string | null; code: string | null }>(
        '/api/v1/admin/whatsapp/evolution/qr',
        { requireAuth: true },
      );
      if (res.qrImage) setQr(res.qrImage);
      else showToast('No QR code available yet — the phone may already be linked. Refresh status.', 'info');
    } catch (err) {
      showToast(errMsg(err, 'Unable to fetch QR code'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const connect = async () => {
    setBusy('connect');
    try {
      const res = await apiFetch<{ created: boolean }>('/api/v1/admin/whatsapp/evolution/connect', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({}),
      });
      showToast(res.created ? 'Instance created — scan the QR code' : 'Connection started — scan the QR code', 'info');
    } catch (err) {
      showToast(errMsg(err, 'Unable to start connection'), 'error');
      setBusy(null);
      return;
    }
    // Give Evolution Go a moment to generate the first QR code
    await new Promise((r) => setTimeout(r, 2000));
    await fetchQr();
  };

  const sendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy('test');
    try {
      const res = await apiFetch<{ to: string }>('/api/v1/admin/whatsapp/evolution/test', {
        method: 'POST',
        requireAuth: true,
        body: JSON.stringify({ phone, text: text.trim() || undefined }),
      });
      showToast(`Test message sent to +${res.to}`, 'success');
    } catch (err) {
      showToast(errMsg(err, 'Test message failed'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const tone: 'success' | 'warning' | 'danger' | 'neutral' = !status
    ? 'neutral'
    : status.loggedIn
      ? 'success'
      : status.error
        ? 'danger'
        : 'warning';
  const label = !status
    ? 'Checking…'
    : status.loggedIn
      ? 'Connected'
      : status.connected
        ? 'Waiting for QR scan'
        : status.error
          ? 'Not reachable'
          : 'Disconnected';

  return (
    <div className="mb-5 rounded-2xl border border-border bg-bg-surface p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Smartphone className="h-4 w-4" />
            WhatsApp connection (Evolution Go)
          </h2>
          <p className="mt-1 text-xs text-text-secondary">
            Instance <span className="font-mono">{status?.instance ?? '—'}</span>
            {status?.apiUrl ? <> at <span className="font-mono">{status.apiUrl}</span></> : null}
            {' · '}Active mode: <span className="font-semibold text-ink">{status?.mode ?? '—'}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusText tone={tone} label={label} />
          <Button size="sm" variant="outline" onClick={() => void loadStatus()} loading={busy === 'status'}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
          <Button size="sm" variant="dark" onClick={() => void connect()} loading={busy === 'connect'} disabled={!status?.apiUrl}>
            <QrCode className="h-3.5 w-3.5" />
            {status?.loggedIn ? 'Reconnect' : 'Connect & show QR'}
          </Button>
        </div>
      </div>

      {status && !status.evolutionSelected && (
        <p className="mt-3 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-ink">
          Order notifications are not using Evolution Go. Set <span className="font-mono">WHATSAPP_MODE=evolution</span> in .env and restart the server to send them through this phone.
        </p>
      )}
      {status?.error && (
        <p className="mt-3 text-xs text-danger">{status.error}</p>
      )}

      <div className="mt-4 grid gap-5 md:grid-cols-[220px_1fr]">
        <div className="flex min-h-[220px] items-center justify-center rounded-xl border border-dashed border-border bg-bg-muted p-2">
          {qr ? (
            <img src={qr} alt="WhatsApp link QR code" className="h-[200px] w-[200px]" />
          ) : (
            status?.loggedIn ? (
              <div className="px-3 text-center">
                <CheckCircle2 className="mx-auto h-12 w-12 text-success" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-ink">WhatsApp connected</p>
                {status.phone && (
                  <p className="mt-1 font-mono text-sm text-ink">{formatLinkedPhone(status.phone)}</p>
                )}
                {status.profileName && (
                  <p className="mt-0.5 text-xs text-text-secondary">{status.profileName}</p>
                )}
                <p className="mt-3 text-xs text-text-secondary">Order updates are sent from this number.</p>
              </div>
            ) : (
            <div className="px-3 text-center text-xs text-text-secondary">
              {'Click “Connect & show QR”, then scan with WhatsApp → Linked devices → Link a device.'}
              {!status?.loggedIn && status?.connected && (
                <div className="mt-3">
                  <Button size="sm" variant="outline" onClick={() => void fetchQr()} loading={busy === 'qr'}>
                    Show QR
                  </Button>
                </div>
              )}
            </div>
            )
          )}
        </div>

        <form onSubmit={sendTest} className="space-y-3">
          <Field label="Send test message to" htmlFor="evo-test-phone" hint="Indian numbers can be 10 digits; 91 is added automatically.">
            <input
              id="evo-test-phone"
              className={inputClass}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="98765 43210"
              inputMode="tel"
              required
            />
          </Field>
          <Field label="Message (optional)" htmlFor="evo-test-text">
            <input
              id="evo-test-text"
              className={inputClass}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Test message from the store admin panel"
              maxLength={1000}
            />
          </Field>
          <Button type="submit" size="sm" loading={busy === 'test'} disabled={!status?.loggedIn || phone.trim().length < 10}>
            <Send className="h-3.5 w-3.5" />
            Send test message
          </Button>
        </form>
      </div>
    </div>
  );
}

export function AdminNotificationsPage() {
  const { showToast, user } = useApp();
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
      {isDemoAccount(user) ? (
        <div className="mb-5 rounded-2xl border border-border bg-bg-surface p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Smartphone className="h-4 w-4" />
            WhatsApp connection (Evolution Go)
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-text-secondary">
            The store owner links the shop's WhatsApp number here by scanning a QR code; order confirmations and status
            updates are then sent from that number through a self-hosted Evolution Go server. Connecting, unlinking and test
            messages are hidden in the demo. Messages to sample customers are logged below as <strong>MOCK — NOT SENT</strong>.
          </p>
        </div>
      ) : (
        <EvolutionWhatsAppPanel />
      )}

      {data && !data.liveConfigured && (
        <div className="mb-5 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs text-ink">
          <strong>Mock adapter active:</strong> No live WhatsApp provider is configured (Evolution Go or WhatsApp Business Cloud API). Events are safely recorded below with status <strong>MOCK_LOGGED</strong> and are never falsely marked as delivered.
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
