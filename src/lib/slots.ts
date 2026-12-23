import type { DeliverySlot } from '../types.ts';

export type SlotAvailabilityState = 'OPEN' | 'CLOSING_SOON' | 'BLOCKED';

export interface EvaluatedSlot {
  slot: DeliverySlot;
  state: SlotAvailabilityState;
  reason: string;
  startMinutes: number;
  endMinutes: number;
}

export function parseTimeToMinutes(hhmm: string): number {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function formatLocalDateISO(date: Date): string {
  const y = date.getFullYear();
  const mo = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

export function formatClockHHMM(date: Date): string {
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

/**
 * Evaluates a delivery slot against the current system time.
 * For today:
 *  - Blocked if system time >= endTime - 15 min buffer (or >= endTime).
 *  - Closing soon if system time >= startTime (active window with limited time remaining).
 *  - Open otherwise.
 * For future dates: always Open.
 */
export function evaluateSlotForDate(
  slot: DeliverySlot,
  selectedDateISO: string,
  now: Date,
): EvaluatedSlot {
  const startMinutes = parseTimeToMinutes(slot.startTime);
  const endMinutes = parseTimeToMinutes(slot.endTime);
  const todayISO = formatLocalDateISO(now);

  if (selectedDateISO > todayISO) {
    return { slot, state: 'OPEN', reason: 'Available', startMinutes, endMinutes };
  }

  if (selectedDateISO < todayISO) {
    return { slot, state: 'BLOCKED', reason: 'Past date', startMinutes, endMinutes };
  }

  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  if (nowMinutes >= endMinutes - 15) {
    return {
      slot,
      state: 'BLOCKED',
      reason: 'Time passed · Closed',
      startMinutes,
      endMinutes,
    };
  }

  if (nowMinutes >= startMinutes) {
    const minsLeft = Math.max(1, endMinutes - 15 - nowMinutes);
    return {
      slot,
      state: 'CLOSING_SOON',
      reason: `Active · closes in ${minsLeft}m`,
      startMinutes,
      endMinutes,
    };
  }

  if (startMinutes - nowMinutes <= 45) {
    return {
      slot,
      state: 'CLOSING_SOON',
      reason: 'Starting soon',
      startMinutes,
      endMinutes,
    };
  }

  return { slot, state: 'OPEN', reason: 'Available', startMinutes, endMinutes };
}

export interface CalendarDayStatus {
  iso: string;
  dayShort: string;
  dayNum: number;
  monthShort: string;
  isToday: boolean;
  isTomorrow: boolean;
  status: 'ALL_OPEN' | 'LIMITED' | 'FULL';
  openCount: number;
  totalCount: number;
}

export function buildDeliveryCalendar(
  slots: DeliverySlot[],
  now: Date,
  daysCount = 7,
): CalendarDayStatus[] {
  const days: CalendarDayStatus[] = [];
  for (let i = 0; i < daysCount; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const iso = formatLocalDateISO(d);
    const evaluated = slots.map((s) => evaluateSlotForDate(s, iso, now));
    const openCount = evaluated.filter((e) => e.state !== 'BLOCKED').length;
    const totalCount = slots.length;

    let status: CalendarDayStatus['status'] = 'ALL_OPEN';
    if (totalCount > 0 && openCount === 0) {
      status = 'FULL';
    } else if (totalCount > 0 && openCount < totalCount) {
      status = 'LIMITED';
    } else if (evaluated.some((e) => e.state === 'CLOSING_SOON')) {
      status = 'LIMITED';
    }

    days.push({
      iso,
      dayShort: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      dayNum: d.getDate(),
      monthShort: d.toLocaleDateString('en-IN', { month: 'short' }),
      isToday: i === 0,
      isTomorrow: i === 1,
      status,
      openCount,
      totalCount,
    });
  }
  return days;
}
