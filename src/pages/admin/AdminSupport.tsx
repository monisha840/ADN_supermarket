import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Headphones,
  MessageSquareWarning,
  RefreshCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api.ts';
import { formatDateTime, formatINR, paiseToRupees } from '../../lib/format.ts';
import { useApp } from '../../context/AppContext.tsx';
import { AdminLayout } from '../../components/layout/AdminLayout.tsx';
import { Button, ConfirmDialog, Field, inputClass, StatusText } from '../../components/ui/Primitives.tsx';

interface TicketRow {
  id: string;
  ticketNumber: string;
  orderNumber: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string | null;
  type: 'COMPLAINT' | 'REFUND' | 'QUERY' | 'SUPPORT';
  topic: string;
  resolution: string | null;
  refundAmountPaise: number | null;
  description: string;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'REFUNDED' | 'CLOSED';
  adminNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

interface SupportResponse {
  tickets: TicketRow[];
  counts: {
    open: number;
    resolved: number;
    refunds: number;
    complaints: number;
    queries: number;
    support: number;
    refundedPaise: number;
  };
}

const STATUS_TONES: Record<TicketRow['status'], 'warning' | 'success' | 'neutral' | 'danger'> = {
  OPEN: 'danger',
  IN_PROGRESS: 'warning',
  RESOLVED: 'success',
  REFUNDED: 'success',
  CLOSED: 'neutral',
};

const TYPE_LABELS: Record<TicketRow['type'], string> = {
  REFUND: 'Refund',
  COMPLAINT: 'Complaint',
  QUERY: 'Query',
  SUPPORT: 'Support',
};

export function AdminSupportPage() {
  const { showToast } = useApp();
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [counts, setCounts] = useState<SupportResponse['counts']>({
    open: 0,
    resolved: 0,
    refunds: 0,
    complaints: 0,
    queries: 0,
    support: 0,
    refundedPaise: 0,
  });
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<TicketRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TicketRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [editForm, setEditForm] = useState({
    status: 'OPEN' as TicketRow['status'],
    priority: 'NORMAL' as TicketRow['priority'],
    refundAmountRupees: '',
    adminNote: '',
  });

  const loadTickets = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter !== 'ALL') params.set('type', typeFilter);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (q.trim()) params.set('q', q.trim());
      const res = await apiFetch<SupportResponse>(`/api/v1/admin/support?${params.toString()}`, {
        requireAuth: true,
      });
      setTickets(res.tickets);
      setCounts(res.counts);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to load support inbox.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadTickets();
  }, [typeFilter, statusFilter]);

  const openTicket = (tk: TicketRow) => {
    setSelected(tk);
    setEditForm({
      status: tk.status,
      priority: tk.priority,
      refundAmountRupees: tk.refundAmountPaise ? String(paiseToRupees(tk.refundAmountPaise)) : '',
      adminNote: tk.adminNote ?? '',
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const refundVal = editForm.refundAmountRupees.trim();
      await apiFetch(`/api/v1/admin/support/${selected.id}`, {
        method: 'PATCH',
        requireAuth: true,
        body: JSON.stringify({
          status: editForm.status,
          priority: editForm.priority,
          refundAmountRupees: refundVal === '' ? null : Number(refundVal),
          adminNote: editForm.adminNote.trim() || null,
        }),
      });
      showToast(`Ticket ${selected.ticketNumber} updated`);
      setSelected(null);
      await loadTickets();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/v1/admin/support/${deleteTarget.id}`, {
        method: 'DELETE',
        requireAuth: true,
      });
      showToast('Ticket deleted', 'info');
      setDeleteTarget(null);
      if (selected?.id === deleteTarget.id) setSelected(null);
      await loadTickets();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  return (
    <AdminLayout title="Complaints, Refunds & Support">
      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs font-medium text-text-secondary">
            <span>Open &amp; Active</span>
            <AlertCircle className="h-4 w-4 text-danger" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{counts.open}</div>
          <div className="mt-1 text-xs text-text-secondary">Needs store follow-up</div>
        </div>
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs font-medium text-text-secondary">
            <span>Refund Requests</span>
            <RefreshCcw className="h-4 w-4 text-warning" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{counts.refunds}</div>
          <div className="mt-1 text-xs text-text-secondary tabular-nums">
            {formatINR(counts.refundedPaise)} refunded
          </div>
        </div>
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs font-medium text-text-secondary">
            <span>Complaints</span>
            <MessageSquareWarning className="h-4 w-4 text-ink" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-ink">{counts.complaints}</div>
          <div className="mt-1 text-xs text-text-secondary">{counts.queries + counts.support} queries/help</div>
        </div>
        <div className="rounded-2xl border border-border bg-bg-surface p-5">
          <div className="flex items-center justify-between text-xs font-medium text-text-secondary">
            <span>Resolved / Closed</span>
            <CheckCircle2 className="h-4 w-4 text-success" />
          </div>
          <div className="mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl text-success">{counts.resolved}</div>
          <div className="mt-1 text-xs text-text-secondary">Completed tickets</div>
        </div>
      </div>

      {/* Filters */}
      <div className="mt-6 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {([
            ['ALL', 'All'],
            ['REFUND', `Refunds (${counts.refunds})`],
            ['COMPLAINT', `Complaints (${counts.complaints})`],
            ['QUERY', `Queries (${counts.queries})`],
            ['SUPPORT', `Support (${counts.support})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTypeFilter(key)}
              className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                typeFilter === key
                  ? 'border-ink bg-ink text-white'
                  : 'border-border bg-bg-surface text-ink hover:bg-bg-muted'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadTickets();
            }}
            className="flex gap-2"
          >
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-secondary" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Ticket, customer or order…"
                className="h-9 rounded-xl border border-border bg-bg-surface pl-9 pr-3 text-xs focus:border-ink focus:outline-none"
              />
            </div>
            <Button type="submit" size="sm" variant="dark" className="h-9">Search</Button>
          </form>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-xl border border-border bg-bg-surface px-3 text-xs font-semibold"
          >
            <option value="ALL">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="REFUNDED">Refunded</option>
            <option value="CLOSED">Closed</option>
          </select>
        </div>
      </div>

      {/* Main Inbox Split */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className={`overflow-hidden rounded-2xl border border-border bg-bg-surface ${selected ? 'lg:col-span-7' : 'lg:col-span-12'}`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-bg-muted text-xs font-semibold text-text-secondary">
                <tr>
                  <th className="px-5 py-3">Ticket</th>
                  <th className="px-5 py-3">Customer</th>
                  <th className="px-5 py-3">Type &amp; Priority</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Refund</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr><td colSpan={6} className="px-5 py-10 text-center text-text-secondary">Loading tickets…</td></tr>
                ) : tickets.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-text-secondary">
                      <Headphones className="mx-auto mb-2 h-6 w-6 opacity-40" />
                      No support tickets match the selected filters.
                    </td>
                  </tr>
                ) : (
                  tickets.map((tk) => (
                    <tr
                      key={tk.id}
                      onClick={() => openTicket(tk)}
                      className={`cursor-pointer hover:bg-bg-page ${selected?.id === tk.id ? 'bg-brand-soft/60' : ''}`}
                    >
                      <td className="px-5 py-3">
                        <div className="font-mono text-xs font-bold text-ink">{tk.ticketNumber}</div>
                        <div className="mt-0.5 text-xs text-text-secondary">
                          {tk.orderNumber ? `Order ${tk.orderNumber}` : 'General'} · {formatDateTime(tk.createdAt)}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-ink">{tk.customerName}</div>
                        <div className="text-xs text-text-secondary">{tk.customerEmail}</div>
                      </td>
                      <td className="px-5 py-3 text-xs">
                        <div className="font-bold text-ink">{TYPE_LABELS[tk.type]}</div>
                        <div className={tk.priority === 'URGENT' || tk.priority === 'HIGH' ? 'font-semibold text-danger' : 'text-text-secondary'}>
                          {tk.priority}
                        </div>
                      </td>
                      <td className="px-5 py-3">
                        <StatusText tone={STATUS_TONES[tk.status]} label={tk.status.replace('_', ' ')} />
                      </td>
                      <td className="px-5 py-3 text-right text-xs font-bold tabular-nums text-ink">
                        {tk.refundAmountPaise ? formatINR(tk.refundAmountPaise) : '—'}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            openTicket(tk);
                          }}
                        >
                          Manage
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Ticket Detail Drawer Panel */}
        {selected && (
          <aside className="rounded-2xl border border-border bg-bg-surface p-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
              <div>
                <div className="font-mono text-sm font-extrabold text-ink">{selected.ticketNumber}</div>
                <div className="text-xs text-text-secondary">{selected.topic}</div>
              </div>
              <button type="button" onClick={() => setSelected(null)} aria-label="Close detail" className="rounded-lg p-1 hover:bg-bg-muted">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2 rounded-xl bg-bg-page p-3.5 text-xs">
              <div className="font-bold text-ink">{selected.customerName}</div>
              <div className="text-text-secondary">
                {selected.customerEmail}{selected.customerPhone ? ` · ${selected.customerPhone}` : ''}
              </div>
              {selected.orderNumber && (
                <div className="font-mono font-semibold text-ink">Linked Order: {selected.orderNumber}</div>
              )}
              {selected.resolution && (
                <div className="text-text-secondary">Requested: <strong className="text-ink">{selected.resolution}</strong></div>
              )}
              <p className="pt-2 text-sm leading-relaxed text-ink">{selected.description}</p>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Ticket Status">
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value as TicketRow['status'] })}
                    className={inputClass}
                  >
                    <option value="OPEN">Open</option>
                    <option value="IN_PROGRESS">In Progress</option>
                    <option value="RESOLVED">Resolved</option>
                    <option value="REFUNDED">Refunded</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </Field>
                <Field label="Priority">
                  <select
                    value={editForm.priority}
                    onChange={(e) => setEditForm({ ...editForm, priority: e.target.value as TicketRow['priority'] })}
                    className={inputClass}
                  >
                    <option value="LOW">Low</option>
                    <option value="NORMAL">Normal</option>
                    <option value="HIGH">High</option>
                    <option value="URGENT">Urgent</option>
                  </select>
                </Field>
              </div>

              <Field label="Refund Amount (₹, optional)">
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editForm.refundAmountRupees}
                  onChange={(e) => setEditForm({ ...editForm, refundAmountRupees: e.target.value })}
                  placeholder="e.g. 149"
                  className={`${inputClass} tabular-nums`}
                />
              </Field>

              <Field label="Resolution / Internal Note">
                <textarea
                  rows={3}
                  value={editForm.adminNote}
                  onChange={(e) => setEditForm({ ...editForm, adminNote: e.target.value })}
                  placeholder="Document replacement dispatch, UPI refund ref, or callback summary…"
                  className="w-full rounded-xl border border-border bg-bg-surface p-3 text-sm focus:border-ink focus:outline-none"
                />
              </Field>

              <div className="flex items-center justify-between border-t border-border pt-3">
                <Button type="button" size="sm" variant="ghost" onClick={() => setDeleteTarget(selected)}>
                  <Trash2 className="h-4 w-4 text-danger" />
                  <span className="text-danger">Delete</span>
                </Button>
                <Button type="submit" loading={saving}>Save Update</Button>
              </div>
            </form>
          </aside>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete support ticket?"
        description={`Permanently remove ticket ${deleteTarget?.ticketNumber ?? ''}?`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </AdminLayout>
  );
}
