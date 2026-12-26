import React, { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock, Lock } from 'lucide-react';
import {
  buildDeliveryCalendar,
  evaluateSlotForDate,
  formatClockHHMM,
  formatLocalDateISO,
} from '../../lib/slots.ts';
import type { DeliverySlot } from '../../types.ts';

export function DeliverySlotCalendar({
  slots,
  selectedDate,
  onSelectDate,
  selectedSlotId,
  onSelectSlot,
  compact = false,
}: {
  slots: DeliverySlot[];
  selectedDate: string;
  onSelectDate: (iso: string) => void;
  selectedSlotId: string;
  onSelectSlot: (id: string) => void;
  compact?: boolean;
}) {
  const [now, setNow] = useState(() => new Date());

  // Re-evaluate slot expiration live every 30 seconds against system clock
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const calendarDays = useMemo(() => buildDeliveryCalendar(slots, now, 7), [slots, now]);

  const evaluatedSlots = useMemo(
    () => slots.map((s) => evaluateSlotForDate(s, selectedDate, now)),
    [slots, selectedDate, now],
  );

  // Auto-advance to tomorrow if today has 0 open slots; auto-pick first open slot if selected slot is blocked
  useEffect(() => {
    if (slots.length === 0) return;
    const todayISO = formatLocalDateISO(now);
    const todayDay = calendarDays.find((d) => d.iso === todayISO);
    if (selectedDate === todayISO && todayDay && todayDay.openCount === 0 && calendarDays[1]) {
      onSelectDate(calendarDays[1].iso);
      return;
    }
    const currentEval = evaluatedSlots.find((e) => e.slot.id === selectedSlotId);
    if (!currentEval || currentEval.state === 'BLOCKED') {
      const firstOpen = evaluatedSlots.find((e) => e.state !== 'BLOCKED');
      if (firstOpen) {
        onSelectSlot(firstOpen.slot.id);
      } else if (selectedSlotId) {
        onSelectSlot('');
      }
    }
  }, [calendarDays, evaluatedSlots, now, onSelectDate, onSelectSlot, selectedDate, selectedSlotId, slots.length]);

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
          <CalendarDays className="h-4 w-4" />
          <span>Choose Delivery Date &amp; Slot</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-md bg-bg-muted px-2 py-0.5 font-mono text-[10px] font-semibold text-text-secondary tabular-nums">
          <Clock className="h-3 w-3" />
          System time: {formatClockHHMM(now)}
        </span>
      </div>

      {/* Color-coded 7-day calendar */}
      <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
        {calendarDays.map((day) => {
          const isSelected = day.iso === selectedDate;
          const isClosed = day.status === 'FULL';

          let statusColors = 'border-success/40 bg-success-soft/50 text-ink';
          let dotColor = 'bg-success';
          if (day.status === 'LIMITED') {
            statusColors = 'border-warning/50 bg-warning-soft/70 text-ink';
            dotColor = 'bg-warning';
          } else if (day.status === 'FULL') {
            statusColors = 'border-danger/30 bg-danger-soft/60 text-danger opacity-70';
            dotColor = 'bg-danger';
          }

          return (
            <button
              key={day.iso}
              type="button"
              disabled={isClosed}
              onClick={() => onSelectDate(day.iso)}
              className={`flex min-w-[72px] shrink-0 flex-col items-center rounded-xl border-2 px-2.5 py-2 text-center transition-all disabled:cursor-not-allowed ${
                isSelected
                  ? 'border-ink bg-ink text-white shadow-sm'
                  : `${statusColors} hover:border-ink/50`
              }`}
            >
              <span className={`text-[10px] font-bold uppercase ${isSelected ? 'text-brand' : 'opacity-80'}`}>
                {day.isToday ? 'Today' : day.isTomorrow ? 'Tmrw' : day.dayShort}
              </span>
              <span className="mt-0.5 text-base font-extrabold tabular-nums leading-tight">
                {day.dayNum}
              </span>
              <span className="text-[10px] opacity-80">{day.monthShort}</span>
              <span
                className={`mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold tabular-nums ${
                  isSelected ? 'text-white/90' : ''
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${isSelected ? 'bg-brand' : dotColor}`} />
                {day.openCount}/{day.totalCount}
              </span>
            </button>
          );
        })}
      </div>

      {/* Color legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-medium text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-success" />
          All slots open
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-warning" />
          Limited / closing soon
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-danger" />
          Closed (time passed)
        </span>
      </div>

      {/* Slots grid with automatic time-exceeded blocking */}
      <div className={`grid gap-2.5 ${compact ? 'grid-cols-1' : 'sm:grid-cols-2'}`}>
        {evaluatedSlots.map(({ slot, state, reason }) => {
          const blocked = state === 'BLOCKED';
          const closingSoon = state === 'CLOSING_SOON';
          const active = selectedSlotId === slot.id && !blocked;

          return (
            <button
              key={slot.id}
              type="button"
              disabled={blocked}
              onClick={() => onSelectSlot(slot.id)}
              className={`flex items-center justify-between gap-2 rounded-xl border-2 p-3 text-left transition-colors ${
                blocked
                  ? 'cursor-not-allowed border-danger/20 bg-danger-soft/40 text-text-secondary opacity-70'
                  : active
                    ? 'border-ink bg-ink text-white shadow-sm'
                    : closingSoon
                      ? 'border-warning/50 bg-warning-soft/40 text-ink hover:border-ink'
                      : 'border-border bg-bg-surface text-ink hover:border-ink/40'
              }`}
            >
              <div className="min-w-0">
                <div className={`truncate text-xs font-bold ${blocked ? 'line-through' : ''}`}>
                  {slot.label}
                </div>
                <div
                  className={`mt-0.5 text-[10px] font-semibold ${
                    blocked
                      ? 'text-danger'
                      : active
                        ? 'text-brand'
                        : closingSoon
                          ? 'text-warning'
                          : 'text-success'
                  }`}
                >
                  {reason}
                </div>
              </div>
              {blocked && <Lock className="h-4 w-4 shrink-0 text-danger" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
