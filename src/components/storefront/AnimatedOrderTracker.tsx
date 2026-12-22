import React from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Home, Package, Store, Truck, XCircle } from 'lucide-react';
import { ORDER_STATUS_LABELS, type OrderStatus } from '../../../shared/constants.ts';
import { formatDateTime } from '../../lib/format.ts';

interface TrackerProps {
  status: OrderStatus;
  cancelledReason?: string | null;
  history?: Array<{ toStatus: OrderStatus; createdAt: string }>;
  slotLabel?: string | null;
  slotDate?: string | null;
}

const STAGES: Array<{
  key: 'STORE' | 'PACKED' | 'TRANSIT' | 'DOORSTEP';
  label: string;
  caption: string;
  icon: typeof Store;
  match: OrderStatus[];
}> = [
  {
    key: 'STORE',
    label: 'Order at Store',
    caption: 'Received & confirmed',
    icon: Store,
    match: ['PENDING_PAYMENT', 'PLACED', 'CONFIRMED'],
  },
  {
    key: 'PACKED',
    label: 'Packed Fresh',
    caption: 'Quality-checked & sealed',
    icon: Package,
    match: ['PACKED'],
  },
  {
    key: 'TRANSIT',
    label: 'Out for Delivery',
    caption: 'On the way to your area',
    icon: Truck,
    match: ['OUT_FOR_DELIVERY'],
  },
  {
    key: 'DOORSTEP',
    label: 'Doorstep',
    caption: 'Handed over',
    icon: Home,
    match: ['DELIVERED'],
  },
];

function resolveStageIndex(status: OrderStatus): number {
  if (status === 'DELIVERED') return 3;
  if (status === 'OUT_FOR_DELIVERY') return 2;
  if (status === 'PACKED') return 1;
  return 0;
}

export function AnimatedOrderTracker({ status, cancelledReason, history, slotLabel, slotDate }: TrackerProps) {
  if (status === 'CANCELLED') {
    return (
      <div className="rounded-2xl border border-danger/30 bg-danger-soft p-5">
        <div className="flex items-start gap-3">
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" />
          <div>
            <h3 className="text-sm font-bold text-danger">Order Cancelled</h3>
            <p className="mt-0.5 text-xs text-danger/90">
              {cancelledReason || 'This order was cancelled and stocked items were returned to inventory.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const stageIdx = resolveStageIndex(status);
  const progressPct = (stageIdx / (STAGES.length - 1)) * 100;

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-ink p-5 text-white sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-brand">
            Order Route Progress
          </p>
          <h3 className="mt-1 text-lg font-extrabold tracking-tight text-white">
            {ORDER_STATUS_LABELS[status]}
          </h3>
          {(slotDate || slotLabel) && (
            <p className="mt-0.5 text-xs text-neutral-400">
              Scheduled window: {slotDate ?? ''}{slotDate && slotLabel ? ' · ' : ''}{slotLabel ?? ''}
            </p>
          )}
        </div>
        <span className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-medium text-neutral-300">
          Updated from store order status
        </span>
      </div>

      {/* Animated route track */}
      <div className="relative mt-8 pb-1">
        <div className="relative mx-6 hidden sm:block">
          {/* Base rail */}
          <div className="h-1.5 w-full rounded-full bg-neutral-700" />
          {/* Completed route fill */}
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${progressPct}%` }}
            transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
            className="absolute left-0 top-0 h-1.5 rounded-full bg-brand"
          />
          {/* Moving courier emblem positioned strictly on the real order stage */}
          <motion.div
            initial={{ left: '0%' }}
            animate={{ left: `${progressPct}%` }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            className="absolute -top-4 -translate-x-1/2"
          >
            <motion.div
              animate={status === 'OUT_FOR_DELIVERY' ? { y: [0, -2, 0] } : { y: 0 }}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }}
              className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-ink bg-brand text-ink shadow-md"
            >
              {status === 'DELIVERED' ? (
                <CheckCircle2 className="h-4 w-4" strokeWidth={2.5} />
              ) : (
                <Truck className="h-4 w-4" strokeWidth={2.4} />
              )}
            </motion.div>
          </motion.div>
        </div>

        {/* Stage milestones */}
        <div className="mt-0 grid grid-cols-1 gap-4 sm:mt-8 sm:grid-cols-4 sm:gap-2">
          {STAGES.map((stage, idx) => {
            const Icon = stage.icon;
            const reached = idx <= stageIdx;
            const current = idx === stageIdx;
            const histEntry = history?.find((h) => stage.match.includes(h.toStatus));
            return (
              <div key={stage.key} className="flex items-start gap-3 sm:flex-col sm:items-center sm:text-center">
                <div
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                    current
                      ? 'bg-brand text-ink'
                      : reached
                        ? 'bg-success text-white'
                        : 'bg-neutral-800 text-neutral-500'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <div className={`text-xs font-bold ${reached ? 'text-white' : 'text-neutral-500'}`}>
                    {stage.label}
                  </div>
                  <div className="text-[11px] text-neutral-400">{stage.caption}</div>
                  {histEntry && (
                    <div className="mt-0.5 text-[10px] text-brand/90 tabular-nums">
                      {formatDateTime(histEntry.createdAt)}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <p className="mt-5 border-t border-neutral-800 pt-3 text-[11px] text-neutral-400">
        Stage progress reflects real store fulfillment updates in PostgreSQL — live GPS coordinates are not enabled for local fleet deliveries.
      </p>
    </div>
  );
}
