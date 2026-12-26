import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Headphones,
  Mail,
  MessageSquareWarning,
  PackageX,
  Phone,
  RefreshCcw,
  ShieldQuestion,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { apiFetch } from '../../lib/api.ts';
import { formatDateTime, realContact } from '../../lib/format.ts';
import { Button, Field, inputClass } from '../../components/ui/Primitives.tsx';
import { FaqAccordion } from './InfoPages.tsx';

interface SupportTicket {
  id: string;
  ticketNumber: string;
  topic: string;
  orderNumber: string | null;
  resolution: string | null;
  description: string;
  createdAt: string;
  status: string;
  type?: string;
}

const QUICK_TOPICS = [
  { id: 'refund', label: 'Request Refund / Replacement', desc: 'Damaged, spoiled, or wrong item', icon: RefreshCcw },
  { id: 'late', label: 'Order Missing or Delayed', desc: 'Delivery slot & rider follow-up', icon: PackageX },
  { id: 'payment', label: 'Payment & Coupon Query', desc: 'COD, invoices, or promo issues', icon: ShieldQuestion },
  { id: 'general', label: 'General Store Help', desc: 'Product requests or feedback', icon: MessageSquareWarning },
];

export function SupportCenterPage() {
  const { user, storeConfig, showToast } = useApp();
  const [searchParams] = useSearchParams();

  const [topic, setTopic] = useState(searchParams.get('topic') || 'refund');
  const [orderNumber, setOrderNumber] = useState(searchParams.get('order') || '');
  const [resolution, setResolution] = useState('Instant Replacement');
  const [description, setDescription] = useState('');
  const [contactEmail, setContactEmail] = useState(user?.email ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [justSubmitted, setJustSubmitted] = useState<SupportTicket | null>(null);

  useEffect(() => {
    if (user?.email && !contactEmail) {
      setContactEmail(user.email);
    }
  }, [user, contactEmail]);

  useEffect(() => {
    if (!user) {
      setTickets([]);
      return;
    }
    apiFetch<SupportTicket[]>('/api/v1/support/my-tickets', { requireAuth: true })
      .then(setTickets)
      .catch(() => {
        // leave empty if unavailable
      });
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 10) {
      showToast('Please describe your issue in at least 10 characters.', 'error');
      return;
    }

    const topicLabel = QUICK_TOPICS.find((t) => t.id === topic)?.label ?? 'Support Query';
    setSubmitting(true);
    try {
      const created = await apiFetch<SupportTicket>('/api/v1/support/tickets', {
        method: 'POST',
        body: JSON.stringify({
          topic: topicLabel,
          topicKey: topic,
          orderNumber: orderNumber.trim().toUpperCase() || undefined,
          resolution,
          description: description.trim(),
          email: contactEmail.trim(),
          name: user?.fullName,
          phone: user?.phone ?? undefined,
        }),
      });
      setTickets((prev) => [created, ...prev].slice(0, 15));
      setJustSubmitted(created);
      setDescription('');
      showToast(`Ticket ${created.ticketNumber} submitted to store team.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit ticket right now.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary hover:text-ink"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Back to Home</span>
      </Link>

      {/* Hero banner */}
      <div className="mt-4 rounded-3xl bg-ink px-6 py-8 text-white sm:px-10">
        <div className="inline-flex items-center gap-2 rounded-lg bg-brand px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-ink">
          <Headphones className="h-3.5 w-3.5" />
          Help, Refunds &amp; Support
        </div>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
          How can we help you today?
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-neutral-300">
          Report a damaged or missing item, request a 24-hour freshness replacement or refund, or ask about delivery slots and coupons.
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="flex items-start gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
            <Phone className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <div>
              <div className="text-[11px] uppercase tracking-wider text-neutral-400">Call Store Desk</div>
              <div className="mt-0.5 text-sm font-bold tabular-nums text-white">
                {realContact(storeConfig?.supportPhone) ?? 'Raise a ticket below'}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
            <Mail className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <div>
              <div className="text-[11px] uppercase tracking-wider text-neutral-400">Email Support</div>
              <div className="mt-0.5 break-all text-sm font-bold text-white">
                {realContact(storeConfig?.supportEmail) ?? 'Raise a ticket below'}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-4">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
            <div>
              <div className="text-[11px] uppercase tracking-wider text-neutral-400">Support Hours</div>
              <div className="mt-0.5 text-sm font-bold text-white">Daily · 7:00 AM – 9:00 PM</div>
            </div>
          </div>
        </div>
      </div>

      {/* Quick Action Cards */}
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {QUICK_TOPICS.map((t) => {
          const Icon = t.icon;
          const active = topic === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTopic(t.id);
                setJustSubmitted(null);
              }}
              className={`rounded-2xl border-2 p-4 text-left transition-all ${
                active
                  ? 'border-ink bg-brand-soft shadow-sm'
                  : 'border-border bg-bg-surface hover:border-ink/40'
              }`}
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                  active ? 'bg-ink text-brand' : 'bg-bg-muted text-ink'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="mt-3 text-sm font-bold text-ink">{t.label}</div>
              <div className="mt-0.5 text-xs text-text-secondary">{t.desc}</div>
            </button>
          );
        })}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-12">
        {/* Refund / Query Submission Form */}
        <div className="rounded-2xl border border-border bg-bg-surface p-6 lg:col-span-7">
          <h2 className="text-lg font-extrabold text-ink">
            Raise a Refund Request or Support Query
          </h2>
          <p className="mt-1 text-xs text-text-secondary">
            Your ticket goes directly into the store owner dashboard for review, replacement, or refund settlement.
          </p>

          {justSubmitted && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-success/30 bg-success-soft p-4 text-xs text-ink">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" />
              <div>
                <div className="font-bold text-success">
                  Ticket {justSubmitted.ticketNumber} submitted ({justSubmitted.resolution || 'Under Review'})
                </div>
                <p className="mt-0.5 text-text-secondary">
                  Keep this reference number handy
                  {realContact(storeConfig?.supportPhone) ? (
                    <>
                      {' '}or call our store desk at{' '}
                      <strong className="text-ink">{realContact(storeConfig?.supportPhone)}</strong>
                    </>
                  ) : null}
                  .
                </p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Issue Category">
                <select
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className={inputClass}
                >
                  {QUICK_TOPICS.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
              </Field>
              <Field label="Order Number (optional)" hint="e.g. YM-20261222-1234">
                <input
                  value={orderNumber}
                  onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
                  placeholder="YM-..."
                  className={`${inputClass} font-mono uppercase`}
                />
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your Email">
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="you@example.com"
                  className={inputClass}
                />
              </Field>
              <Field label="Preferred Resolution">
                <select
                  value={resolution}
                  onChange={(e) => setResolution(e.target.value)}
                  className={inputClass}
                >
                  <option value="Instant Replacement">Instant Replacement</option>
                  <option value="Refund to Original Method / Cash">Refund to Original Method / Cash</option>
                  <option value="Store Credit / Coupon">Store Credit / Coupon</option>
                  <option value="Support Callback">Support Callback</option>
                </select>
              </Field>
            </div>

            <Field label="Describe your issue or query">
              <textarea
                required
                minLength={10}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell us which item was affected, what went wrong, or what question you have…"
                className="w-full rounded-xl border border-border bg-bg-surface p-3 text-sm text-ink focus:border-ink focus:outline-none"
              />
            </Field>

            <Button type="submit" size="lg" loading={submitting} className="w-full sm:w-auto">
              Submit Query / Refund Request
            </Button>
          </form>
        </div>

        {/* Refund Policy Summary + Session Tickets */}
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-2xl border border-border bg-bg-surface p-5">
            <h3 className="text-base font-extrabold text-ink">24-Hour Freshness &amp; Refund Guarantee</h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-text-secondary">
              <li>• <strong className="text-ink">Cancel free before dispatch:</strong> Cancel straight from Account → Order Details while Placed or Confirmed.</li>
              <li>• <strong className="text-ink">Damaged / bruised produce:</strong> Report within 24 hours of delivery for a same-day replacement or refund.</li>
              <li>• <strong className="text-ink">Sealed household items:</strong> Unopened items can be returned within 3 days of delivery.</li>
              <li>• <strong className="text-ink">COD refunds:</strong> Settled via store cash handover or UPI once verified.</li>
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link to="/refund-policy" className="inline-flex min-h-[32px] items-center text-xs font-bold text-ink underline decoration-brand decoration-2 underline-offset-4">
                Full Refund Policy
              </Link>
              <span className="text-border">·</span>
              <Link to="/account" className="inline-flex min-h-[32px] items-center text-xs font-bold text-ink underline decoration-brand decoration-2 underline-offset-4">
                View My Orders
              </Link>
            </div>
          </div>

          {tickets.length > 0 && (
            <div className="rounded-2xl border border-border bg-bg-surface p-5">
              <h3 className="text-sm font-extrabold text-ink">
                {user ? 'Your Submitted Tickets' : 'Recent Submission'}
              </h3>
              <ul className="mt-3 divide-y divide-border text-xs">
                {tickets.map((tk) => (
                  <li key={tk.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-ink">{tk.ticketNumber}</span>
                      <span className="text-[10px] font-bold uppercase text-success">{tk.status.replace('_', ' ')}</span>
                    </div>
                    <div className="mt-0.5 font-medium text-ink">
                      {tk.topic}{tk.orderNumber ? ` · ${tk.orderNumber}` : ''}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-text-secondary">{tk.description}</div>
                    <div className="mt-1 text-[10px] text-text-secondary">{formatDateTime(tk.createdAt)}</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* FAQs */}
      <section className="mt-12">
        <h2 className="mb-4 text-xl font-extrabold text-ink">Frequently Asked Questions</h2>
        <FaqAccordion />
      </section>
    </div>
  );
}
