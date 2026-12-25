import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  Clock,
  Leaf,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Truck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext.tsx';
import { formatINR, realContact } from '../../lib/format.ts';
import { Button, Field, inputClass } from '../../components/ui/Primitives.tsx';

function PageShell({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="border-b border-border pb-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">{eyebrow}</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-text-secondary">{subtitle}</p>}
      </div>
      <div className="mt-8 space-y-6 text-sm leading-relaxed text-text-primary">{children}</div>
    </div>
  );
}

export function AboutPage() {
  const { categories, storeConfig } = useApp();
  return (
    <PageShell
      eyebrow="About YelloMart"
      title="Your neighborhood mini supermarket, rebuilt for speed."
      subtitle="Fresh produce, authentic regional spices, pantry staples, dairy, snacks, and household essentials packed from our store shelves and delivered in your chosen time window."
    >
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { icon: Leaf, title: 'Daily sourced', desc: 'Vegetables, fruits, milk, and paneer are replenished every morning.' },
          { icon: Truck, title: 'Honest local delivery', desc: `Free delivery above ${formatINR(storeConfig?.freeDeliveryThresholdPaise ?? 49900)} across local slots.` },
          { icon: ShieldCheck, title: 'Transparent pricing', desc: 'No surprise charges — MRP, discounts, and live stock are shown upfront.' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.title} className="rounded-2xl border border-border bg-bg-surface p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-ink">
                <Icon className="h-5 w-5" />
              </div>
              <h2 className="mt-3 text-base font-bold text-ink">{item.title}</h2>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">{item.desc}</p>
            </div>
          );
        })}
      </div>

      <section className="rounded-2xl border border-border bg-bg-surface p-6">
        <h2 className="text-lg font-bold text-ink">Why shoppers choose YelloMart</h2>
        <p className="mt-2 text-text-secondary">
          Unlike anonymous warehouse apps, YelloMart combines the snappy browsing experience of quick-commerce with the reliability and care of a trusted neighborhood supermarket. Every order is hand-inspected before packing so you receive firm produce, intact glass jars, and long-dated pantry staples.
        </p>
        <p className="mt-3 text-text-secondary">
          We stock <strong>{categories.length || 10} dedicated departments</strong> covering masala &amp; spices, vegetables, fruits, groceries, rice &amp; grains, dairy, snacks &amp; beverages, home essentials, personal care, and cleaning products.
        </p>
        <div className="mt-5">
          <Link to="/catalog">
            <Button>Explore All Departments</Button>
          </Link>
        </div>
      </section>
    </PageShell>
  );
}

export function ContactPage() {
  const { storeConfig, showToast } = useApp();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || message.trim().length < 8) {
      showToast('Please complete all fields before sending.', 'error');
      return;
    }
    setSent(true);
    setName('');
    setEmail('');
    setMessage('');
    showToast('Your message has been noted by our support team.');
  };

  return (
    <PageShell
      eyebrow="Contact & Support"
      title="We’re here to help with orders and store inquiries."
      subtitle="Reach our neighborhood store desk directly during daily operating hours."
    >
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-4 rounded-2xl border border-border bg-bg-surface p-6">
          <h2 className="text-lg font-bold text-ink">Store Details</h2>
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
            <div>
              <div className="font-semibold text-ink">YelloMart Neighborhood Store</div>
              <div className="text-xs text-text-secondary">Main Market Road, Local Delivery Hub, India</div>
            </div>
          </div>
          {realContact(storeConfig?.supportPhone) && (
            <div className="flex items-start gap-3">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
              <div>
                <div className="font-semibold text-ink tabular-nums">{realContact(storeConfig?.supportPhone)}</div>
                <div className="text-xs text-text-secondary">Order support &amp; delivery coordination</div>
              </div>
            </div>
          )}
          {realContact(storeConfig?.supportEmail) && (
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
              <div>
                <div className="font-semibold text-ink">{realContact(storeConfig?.supportEmail)}</div>
                <div className="text-xs text-text-secondary">Typical reply within one business day</div>
              </div>
            </div>
          )}
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
            <div>
              <div className="font-semibold text-ink">7:00 AM – 8:30 PM (Daily)</div>
              <div className="text-xs text-text-secondary">Morning, midday, afternoon &amp; evening delivery slots</div>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-border bg-bg-surface p-6">
          <h2 className="text-lg font-bold text-ink">Send a Message</h2>
          {sent ? (
            <div className="rounded-xl bg-success-soft p-4 text-xs font-medium text-success">
              Thank you for reaching out. You can also call our store desk directly for urgent order updates.
            </div>
          ) : (
            <>
              <Field label="Your Name">
                <input required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Priya Sharma" />
              </Field>
              <Field label="Email Address">
                <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="priya@example.com" />
              </Field>
              <Field label="How can we help?">
                <textarea
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-xl border border-border bg-bg-surface p-3 text-sm text-ink focus:border-ink focus:outline-none"
                  placeholder="Share your order number, item request, or feedback…"
                />
              </Field>
              <Button type="submit" className="w-full">Send Message</Button>
            </>
          )}
        </form>
      </div>
    </PageShell>
  );
}

export const FAQ_ITEMS = [
  {
    q: 'How fast do you deliver and what are the time slots?',
    a: 'We deliver daily between 7:00 AM and 8:30 PM across four convenient windows: Morning, Midday, Afternoon, and Evening. You pick your preferred slot during checkout.',
  },
  {
    q: 'How much is the delivery fee?',
    a: 'Standard local delivery is ₹40. Orders above ₹499 automatically unlock free delivery, and your basket tracks how close you are in real time.',
  },
  {
    q: 'Can I shop without creating an account?',
    a: 'Yes. You can browse all 10 categories, select pack weights, and add items to your basket as a guest. We only ask you to sign in when completing checkout so your order tracking and invoice stay securely tied to your account.',
  },
  {
    q: 'What payment methods are currently available?',
    a: 'Cash on Delivery (COD) is fully active for eligible orders. Online payments via Razorpay are built in and will activate once live store payment credentials are configured.',
  },
  {
    q: 'Can I cancel an order after placing it?',
    a: 'Yes. Orders can be cancelled from your Account → Order Details page before dispatch. Cancelled orders automatically restore item stock.',
  },
  {
    q: 'How do coupons work?',
    a: 'Active promo codes like FRESH10, WELCOME50, and SAVE100 can be copied from the homepage or picked directly inside your Cart and Checkout summary. Eligibility and caps are verified server-side.',
  },
];

export function FaqAccordion({ compact = false }: { compact?: boolean }) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const items = compact ? FAQ_ITEMS.slice(0, 5) : FAQ_ITEMS;
  return (
    <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-bg-surface">
      {items.map((item, idx) => {
        const isOpen = openIdx === idx;
        return (
          <div key={item.q}>
            <button
              type="button"
              onClick={() => setOpenIdx(isOpen ? null : idx)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-bg-page"
            >
              <span className="text-sm font-semibold text-ink">{item.q}</span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-text-secondary transition-transform duration-200 ${isOpen ? 'rotate-180 text-ink' : ''}`}
              />
            </button>
            {isOpen && (
              <div className="px-5 pb-4 text-sm leading-relaxed text-text-secondary">
                {item.a}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function FaqPage() {
  return (
    <PageShell
      eyebrow="Help Center"
      title="Frequently Asked Questions"
      subtitle="Quick answers on delivery windows, payments, coupons, and order cancellations."
    >
      <FaqAccordion />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-soft p-5">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-ink">
          <Sparkles className="h-4 w-4" />
          <span>Still need help with an order?</span>
        </div>
        <Link to="/contact">
          <Button variant="dark" size="sm">Contact Store Support</Button>
        </Link>
      </div>
    </PageShell>
  );
}

export function ShippingPolicyPage() {
  const { storeConfig } = useApp();
  return (
    <PageShell eyebrow="Policy" title="Shipping & Delivery Policy">
      <div className="space-y-4 rounded-2xl border border-border bg-bg-surface p-6 text-text-secondary">
        <h2 className="text-base font-bold text-ink">1. Delivery Coverage &amp; Windows</h2>
        <p>We deliver locally across our neighborhood service zone seven days a week between 7:00 AM and 8:30 PM across four selectable delivery slots.</p>
        <h2 className="text-base font-bold text-ink">2. Delivery Fees</h2>
        <p>
          Standard delivery is <strong className="text-ink tabular-nums">{formatINR(storeConfig?.deliveryFeePaise ?? 4000)}</strong>. Orders meeting or exceeding{' '}
          <strong className="text-ink tabular-nums">{formatINR(storeConfig?.freeDeliveryThresholdPaise ?? 49900)}</strong> qualify for free delivery automatically.
        </p>
        <h2 className="text-base font-bold text-ink">3. Order Inspection &amp; Cold Chain</h2>
        <p>Fresh produce, milk, curd, and paneer are stored chilled and packed right before dispatch. Please check your bag upon handover and contact our desk promptly for any damaged or missing item.</p>
      </div>
    </PageShell>
  );
}

export function RefundPolicyPage() {
  return (
    <PageShell eyebrow="Policy" title="Returns, Refunds & Cancellation Policy">
      <div className="space-y-4 rounded-2xl border border-border bg-bg-surface p-6 text-text-secondary">
        <h2 className="text-base font-bold text-ink">1. Order Cancellations</h2>
        <p>You can cancel an order directly from your Account order timeline while it is still in Placed or Confirmed status. Item stock is automatically restored.</p>
        <h2 className="text-base font-bold text-ink">2. Damaged, Spoiled, or Wrong Items</h2>
        <p>If fresh produce arrives bruised or a packaged item is damaged or incorrect, report it to our support phone or email within 24 hours of delivery for a replacement or refund.</p>
        <h2 className="text-base font-bold text-ink">3. Sealed Household Items</h2>
        <p>Unopened home essentials, cleaning products, and pantry jars may be returned in original condition within 3 days of delivery.</p>
      </div>
    </PageShell>
  );
}

export function PrivacyPolicyPage() {
  return (
    <PageShell eyebrow="Policy" title="Privacy Policy">
      <div className="space-y-4 rounded-2xl border border-border bg-bg-surface p-6 text-text-secondary">
        <h2 className="text-base font-bold text-ink">1. Information We Collect</h2>
        <p>We collect only the details needed to fulfill your grocery orders: name, email address, phone number, delivery addresses, and order history. Passwords are stored strictly as cryptographic hashes.</p>
        <h2 className="text-base font-bold text-ink">2. Guest Basket Storage</h2>
        <p>Guest basket items are kept temporarily in your browser session storage until you sign in, at which point they sync securely to your account cart.</p>
        <h2 className="text-base font-bold text-ink">3. Data Sharing</h2>
        <p>We never sell customer information. Account details are used solely for order fulfillment, invoice generation, and store support.</p>
      </div>
    </PageShell>
  );
}

export function TermsPage() {
  return (
    <PageShell eyebrow="Policy" title="Terms & Conditions">
      <div className="space-y-4 rounded-2xl border border-border bg-bg-surface p-6 text-text-secondary">
        <h2 className="text-base font-bold text-ink">1. Pricing &amp; Availability</h2>
        <p>All prices are displayed in INR and verified on the server during checkout. Stock is reserved atomically when an order is placed to prevent overselling.</p>
        <h2 className="text-base font-bold text-ink">2. Coupons &amp; Promotions</h2>
        <p>Coupons are subject to minimum basket value, usage limits, and expiry dates configured by the store. One coupon applies per order.</p>
        <h2 className="text-base font-bold text-ink">3. Cash on Delivery &amp; Online Payments</h2>
        <p>Cash on Delivery is available up to the configured store order limit. Online payment options activate once store gateway credentials are live.</p>
      </div>
    </PageShell>
  );
}
