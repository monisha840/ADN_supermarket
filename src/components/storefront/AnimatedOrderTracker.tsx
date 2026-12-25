import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  CheckCircle2,
  Home,
  Navigation,
  Package,
  Play,
  RotateCcw,
  ShieldCheck,
  Store,
  Truck,
  XCircle,
} from 'lucide-react';
import { ORDER_STATUS_LABELS, type OrderStatus } from '../../../shared/constants.ts';
import { formatDateTime } from '../../lib/format.ts';
import { formatLocalDateISO } from '../../lib/slots.ts';

interface TrackerProps {
  status: OrderStatus;
  cancelledReason?: string | null;
  history?: Array<{ toStatus: OrderStatus; createdAt: string }>;
  slotLabel?: string | null;
  slotDate?: string | null;
  destinationLabel?: string | null;
}

const STAGES: Array<{
  key: 'STORE' | 'PACKED' | 'TRANSIT' | 'DOORSTEP';
  label: string;
  caption: string;
  etaText: string;
  icon: typeof Store;
  progress: number;
  match: OrderStatus[];
}> = [
  {
    key: 'STORE',
    label: 'Order at Store',
    caption: 'Received & verified',
    etaText: 'Preparing order (~20 mins)',
    icon: Store,
    progress: 0.04,
    match: ['PENDING_PAYMENT', 'PLACED', 'CONFIRMED'],
  },
  {
    key: 'PACKED',
    label: 'Packed Fresh',
    caption: 'Bag sealed at hub',
    etaText: 'Awaiting local rider pickup (~12 mins)',
    icon: Package,
    progress: 0.28,
    match: ['PACKED'],
  },
  {
    key: 'TRANSIT',
    label: 'Out for Delivery',
    caption: 'Rider heading to you',
    etaText: 'Arriving soon (~8 mins away)',
    icon: Truck,
    progress: 0.68,
    match: ['OUT_FOR_DELIVERY'],
  },
  {
    key: 'DOORSTEP',
    label: 'Delivered',
    caption: 'Handed over at doorstep',
    etaText: 'Order delivered!',
    icon: Home,
    progress: 1.0,
    match: ['DELIVERED'],
  },
];

// Stylized neighborhood delivery route curve (Store Hub -> Market Road -> Park Turn -> Your Doorstep)
const ROUTE_PATH_D = 'M 68 205 C 145 205, 165 110, 260 112 C 350 114, 375 180, 455 152 C 520 130, 565 72, 650 74';

function resolveStageIndex(status: OrderStatus): number {
  if (status === 'DELIVERED') return 3;
  if (status === 'OUT_FOR_DELIVERY') return 2;
  if (status === 'PACKED') return 1;
  return 0;
}

export function AnimatedOrderTracker({
  status,
  cancelledReason,
  history,
  slotLabel,
  slotDate,
  destinationLabel,
}: TrackerProps) {
  const pathRef = useRef<SVGPathElement>(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [previewProgress, setPreviewProgress] = useState(0.04);
  const [driverPos, setDriverPos] = useState({ x: 68, y: 205, angle: 0 });

  const realStageIdx = resolveStageIndex(status);
  // Orders booked into a later day's slot are scheduled, not "~20 mins" away.
  const isScheduledLater =
    !previewMode && realStageIdx === 0 && !!slotDate && slotDate > formatLocalDateISO(new Date());
  const effectiveProgress = previewMode
    ? previewProgress
    : STAGES[realStageIdx].progress;

  // Animate preview simulation cleanly when toggled
  useEffect(() => {
    if (!previewMode) return;
    let frame = 0;
    const start = performance.now();
    const duration = 7500;
    const step = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      setPreviewProgress(0.04 + t * 0.96);
      if (t < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [previewMode]);

  // Compute exact (x, y, heading angle) along the SVG street curve
  useEffect(() => {
    const pathEl = pathRef.current;
    if (!pathEl) return;
    try {
      const len = pathEl.getTotalLength();
      const targetLen = len * Math.max(0, Math.min(1, effectiveProgress));
      const p = pathEl.getPointAtLength(targetLen);
      const ahead = pathEl.getPointAtLength(Math.min(len, targetLen + 4));
      const behind = pathEl.getPointAtLength(Math.max(0, targetLen - 4));
      const angle = (Math.atan2(ahead.y - behind.y, ahead.x - behind.x) * 180) / Math.PI;
      setDriverPos({ x: p.x, y: p.y, angle });
    } catch {
      // ignore if path not yet measured
    }
  }, [effectiveProgress]);

  const activeStageIdx = useMemo(() => {
    if (!previewMode) return realStageIdx;
    if (previewProgress >= 0.98) return 3;
    if (previewProgress >= 0.45) return 2;
    if (previewProgress >= 0.18) return 1;
    return 0;
  }, [previewMode, previewProgress, realStageIdx]);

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

  const activeStage = STAGES[activeStageIdx];
  const headlineEta = isScheduledLater
    ? `Scheduled for ${new Date(`${slotDate}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}`
    : activeStage.etaText;
  const progressPct = Math.round(effectiveProgress * 100);

  return (
    <div className="overflow-hidden rounded-3xl border border-border bg-ink text-white shadow-lg">
      {/* Top Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-800 px-5 py-4 sm:px-6">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand">
            <Navigation className="h-3.5 w-3.5" />
            {previewMode ? 'Simulated Route Preview' : 'Order Route Map'}
          </p>
          <h3 className="mt-0.5 text-lg font-extrabold tracking-tight text-white">
            {previewMode ? activeStage.label : ORDER_STATUS_LABELS[status]} ·{' '}
            <span className="text-brand">{headlineEta}</span>
          </h3>
          {(slotDate || slotLabel) && (
            <p className="mt-0.5 text-xs text-neutral-400">
              Slot: {slotDate ?? ''}{slotDate && slotLabel ? ' · ' : ''}{slotLabel ?? ''}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            if (previewMode) {
              setPreviewMode(false);
            } else {
              setPreviewProgress(0.04);
              setPreviewMode(true);
            }
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-extrabold text-ink transition-colors hover:bg-brand-hover"
        >
          {previewMode ? (
            <>
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Stop Preview</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" />
              <span>Animate Driver Route</span>
            </>
          )}
        </button>
      </div>

      {/* Zepto / Blinkit Inspired Neighborhood Route Map */}
      <div className="relative bg-[#ECEFE8] p-2 sm:p-4">
        <div className="relative overflow-hidden rounded-2xl border border-neutral-300 bg-[#F4F5F0] shadow-inner">
          <svg
            viewBox="0 0 720 265"
            className="h-[220px] w-full sm:h-[260px]"
            role="img"
            aria-label={`Neighborhood delivery route map showing ${activeStage.label}`}
          >
            {/* Park & green zone blocks */}
            <rect x="200" y="150" width="130" height="80" rx="14" fill="#D5ECC8" />
            <rect x="470" y="20" width="120" height="65" rx="14" fill="#D5ECC8" />
            <rect x="40" y="28" width="110" height="90" rx="14" fill="#E6E7E0" />
            <rect x="330" y="26" width="105" height="58" rx="10" fill="#E6E7E0" />
            <rect x="580" y="135" width="110" height="95" rx="12" fill="#E6E7E0" />
            <rect x="180" y="34" width="110" height="44" rx="10" fill="#E9EAE4" />

            {/* Background city street grid */}
            <g stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round">
              <line x1="0" y1="112" x2="720" y2="112" />
              <line x1="0" y1="205" x2="720" y2="205" />
              <line x1="175" y1="0" x2="175" y2="265" />
              <line x1="395" y1="0" x2="395" y2="265" />
              <line x1="565" y1="0" x2="565" y2="265" />
            </g>

            {/* Subtle road lane markings */}
            <g stroke="#D4D4CE" strokeWidth="1.5" strokeDasharray="6 6">
              <line x1="0" y1="112" x2="720" y2="112" />
              <line x1="0" y1="205" x2="720" y2="205" />
            </g>

            {/* Neighborhood labels */}
            <text x="265" y="194" textAnchor="middle" fill="#4D7C46" fontSize="11" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
              Central Park
            </text>
            <text x="95" y="76" textAnchor="middle" fill="#737373" fontSize="10" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
              Market Square
            </text>
            <text x="635" y="186" textAnchor="middle" fill="#737373" fontSize="10" fontWeight="600" fontFamily="Plus Jakarta Sans, sans-serif">
              Residential Zone
            </text>

            {/* Full planned route curve (muted dashed) */}
            <path
              ref={pathRef}
              d={ROUTE_PATH_D}
              fill="none"
              stroke="#A3A39E"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray="10 8"
            />

            {/* Completed active route trail (bold dark + yellow accent) */}
            <motion.path
              d={ROUTE_PATH_D}
              fill="none"
              stroke="#171717"
              strokeWidth="7"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: effectiveProgress }}
              transition={{ duration: previewMode ? 0.12 : 0.9, ease: 'easeOut' }}
            />
            <motion.path
              d={ROUTE_PATH_D}
              fill="none"
              stroke="#FACC15"
              strokeWidth="3"
              strokeLinecap="round"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: effectiveProgress }}
              transition={{ duration: previewMode ? 0.12 : 0.9, ease: 'easeOut' }}
            />

            {/* Store Hub Pin */}
            <g transform="translate(68, 205)">
              <circle r="19" fill="#171717" />
              <circle r="14" fill="#FACC15" />
              <text y="4" textAnchor="middle" fontSize="11" fontWeight="800" fill="#171717" fontFamily="Plus Jakarta Sans, sans-serif">
                YM
              </text>
              <rect x="-46" y="23" width="92" height="19" rx="6" fill="#171717" />
              <text y="36" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#FFFFFF" fontFamily="Plus Jakarta Sans, sans-serif">
                YelloMart Store
              </text>
            </g>

            {/* Destination Home Pin */}
            <g transform="translate(650, 74)">
              <motion.circle
                r="24"
                fill="#16A34A"
                initial={{ opacity: 0.35, scale: 0.85 }}
                animate={{ opacity: [0.35, 0.08, 0.35], scale: [0.85, 1.25, 0.85] }}
                transition={{ duration: 2.2, repeat: Infinity }}
              />
              <circle r="17" fill="#16A34A" stroke="#FFFFFF" strokeWidth="3" />
              <circle r="6" fill="#FFFFFF" />
              <rect x="-50" y="-42" width="100" height="20" rx="6" fill="#16A34A" />
              <text y="-28" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#FFFFFF" fontFamily="Plus Jakarta Sans, sans-serif">
                {destinationLabel ? destinationLabel.slice(0, 16) : 'Your Doorstep'}
              </text>
            </g>

            {/* Moving Delivery Scooter / Driver Marker */}
            <motion.g
              animate={{
                x: driverPos.x,
                y: driverPos.y,
              }}
              transition={{ duration: previewMode ? 0.08 : 0.9, ease: [0.16, 1, 0.3, 1] }}
            >
              {/* Soft ground shadow */}
              <ellipse cx="0" cy="12" rx="16" ry="5" fill="rgba(0,0,0,0.22)" />
              {/* Scooter bubble badge */}
              <motion.g
                animate={
                  status === 'OUT_FOR_DELIVERY' || previewMode
                    ? { y: [0, -2.5, 0] }
                    : { y: 0 }
                }
                transition={{ duration: 0.6, repeat: Infinity, ease: 'easeInOut' }}
              >
                <circle r="18" fill="#171717" stroke="#FACC15" strokeWidth="3" />
                {/* Compact stylized delivery scooter glyph */}
                <g transform="translate(-10,-9)">
                  <circle cx="4" cy="13" r="2.7" fill="#FACC15" />
                  <circle cx="16" cy="13" r="2.7" fill="#FACC15" />
                  <path
                    d="M4 13 L8 8 H13 L16 13 M11 8 L13 4 H16"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                  />
                  {/* Yellow delivery crate on back */}
                  <rect x="2" y="3" width="6.5" height="5.5" rx="1.2" fill="#FACC15" />
                </g>
              </motion.g>
            </motion.g>
          </svg>

          {/* Map overlay badge */}
          <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2 rounded-xl bg-white/95 px-3 py-1.5 text-[11px] font-bold text-ink shadow-sm">
            <span className="h-2 w-2 rounded-full bg-success" />
            <span>{progressPct}% route progress</span>
          </div>
        </div>

        {/* Driver Status Card */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-neutral-900 px-4 py-3 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand text-ink">
              {activeStageIdx === 3 ? <CheckCircle2 className="h-5 w-5" /> : <Truck className="h-5 w-5" />}
            </span>
            <div>
              <div className="text-xs font-extrabold text-white">
                {activeStageIdx === 3
                  ? 'Delivered safely to your doorstep'
                  : activeStageIdx === 2
                    ? 'YelloMart Local Courier · En route'
                    : activeStageIdx === 1
                      ? 'Packed & waiting for rider pickup'
                      : 'Store team is preparing your items'}
              </div>
              <div className="text-[11px] text-neutral-400">
                {previewMode
                  ? 'Interactive demo animation — tap “Stop Preview” to return to real order status.'
                  : 'This page updates automatically as the store processes your order.'}
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-brand">
            <ShieldCheck className="h-3 w-3" />
            Verified Handover
          </span>
        </div>
      </div>

      {/* Stage Milestones */}
      <div className="grid grid-cols-2 gap-3 px-5 py-4 sm:grid-cols-4 sm:px-6">
        {STAGES.map((stage, idx) => {
          const Icon = stage.icon;
          const reached = idx <= activeStageIdx;
          const current = idx === activeStageIdx;
          const histEntry = history?.find((h) => stage.match.includes(h.toStatus));
          return (
            <div key={stage.key} className="flex items-start gap-2.5">
              <span
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  current ? 'bg-brand text-ink' : reached ? 'bg-success text-white' : 'bg-neutral-800 text-neutral-500'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className={`text-xs font-bold ${reached ? 'text-white' : 'text-neutral-500'}`}>
                  {stage.label}
                </div>
                <div className="text-[10px] text-neutral-400">{stage.caption}</div>
                {histEntry && !previewMode && (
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
  );
}
