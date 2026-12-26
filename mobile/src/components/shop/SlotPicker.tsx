// 7-day delivery calendar + slot list. Same rules as the website's DeliverySlotCalendar:
// today's slots close 15 minutes before they end, full days are disabled, and the selection
// auto-advances to the next open day / slot. Re-evaluated every 30 seconds.
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Lock } from 'lucide-react-native';
import { PressableScale, Text, haptic } from '../ui';
import { colors, radius, space } from '../../theme/tokens';
import type { DeliverySlot } from '../../lib/types';
import { activeSlots, buildCalendar, evaluateSlot, localDateISO, slotName, slotWindow } from './data';

export function SlotPicker({
  slots: rawSlots,
  date,
  onDate,
  slotId,
  onSlot,
}: {
  slots: DeliverySlot[];
  date: string;
  onDate: (iso: string) => void;
  slotId: string;
  onSlot: (id: string) => void;
}) {
  const slots = useMemo(() => activeSlots(rawSlots), [rawSlots]);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const days = useMemo(() => buildCalendar(slots, now, 7), [slots, now]);
  const evaluated = useMemo(() => slots.map((s) => evaluateSlot(s, date, now)), [slots, date, now]);

  useEffect(() => {
    if (slots.length === 0) return;
    const today = localDateISO(now);
    // Past or fully closed selected day: jump to the first day with an open slot.
    const selectedDay = days.find((d) => d.iso === date);
    if (!selectedDay || selectedDay.openCount === 0) {
      const firstOpen = days.find((d) => d.openCount > 0);
      if (firstOpen && firstOpen.iso !== date) {
        onDate(firstOpen.iso);
        return;
      }
    }
    if (date < today) {
      onDate(today);
      return;
    }
    const current = evaluated.find((e) => e.slot.id === slotId);
    if (!current || current.state === 'BLOCKED') {
      const first = evaluated.find((e) => e.state !== 'BLOCKED');
      if (first) onSlot(first.slot.id);
      else if (slotId) onSlot('');
    }
  }, [days, evaluated, date, slotId, slots.length, now, onDate, onSlot]);

  return (
    <View style={{ gap: space.md }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {days.map((d) => {
          const selected = d.iso === date;
          const full = d.status === 'FULL';
          const dot = d.status === 'ALL_OPEN' ? colors.success : d.status === 'LIMITED' ? colors.warning : colors.danger;
          return (
            <PressableScale
              key={d.iso}
              disabled={full}
              hapticOnPress={false}
              onPress={() => {
                haptic.select();
                onDate(d.iso);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled: full }}
              accessibilityLabel={`${d.label} ${d.dayNum} ${d.monthShort}, ${d.openCount} of ${d.totalCount} slots open`}
              style={[styles.day, selected && styles.daySelected]}
            >
              <Text variant="micro" color={selected ? colors.brand : colors.textSecondary}>{d.label.toUpperCase()}</Text>
              <Text variant="heading" color={selected ? colors.white : colors.ink} style={{ fontVariant: ['tabular-nums'] }}>{d.dayNum}</Text>
              <Text variant="caption" color={selected ? 'rgba(255,255,255,0.7)' : colors.textTertiary} style={{ fontSize: 11 }}>{d.monthShort}</Text>
              <View style={[styles.dayDot, { backgroundColor: selected ? colors.brand : dot }]} />
            </PressableScale>
          );
        })}
      </ScrollView>

      <View style={{ gap: space.sm }}>
        {evaluated.map(({ slot, state, reason }) => {
          const blocked = state === 'BLOCKED';
          const active = slotId === slot.id && !blocked;
          return (
            <PressableScale
              key={slot.id}
              disabled={blocked}
              hapticOnPress={false}
              onPress={() => {
                haptic.select();
                onSlot(slot.id);
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: active, disabled: blocked }}
              accessibilityLabel={`${slot.label}, ${reason}`}
              style={[styles.slot, active && styles.slotActive, blocked && styles.slotBlocked]}
            >
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" color={active ? colors.white : blocked ? colors.textTertiary : colors.ink} style={blocked ? { textDecorationLine: 'line-through' } : undefined}>
                  {slotName(slot.label)}
                </Text>
                <Text variant="caption" color={active ? 'rgba(255,255,255,0.75)' : colors.textSecondary}>{slotWindow(slot.label) || `${slot.startTime} – ${slot.endTime}`}</Text>
              </View>
              {blocked ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Lock size={12} color={colors.danger} />
                  <Text variant="caption" color={colors.danger} style={{ fontSize: 12 }}>{reason}</Text>
                </View>
              ) : (
                <Text variant="captionStrong" color={active ? colors.brand : state === 'CLOSING_SOON' ? colors.warning : colors.success} style={{ fontSize: 12 }}>
                  {reason}
                </Text>
              )}
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  day: {
    width: 62,
    paddingVertical: space.sm,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    gap: 1,
  },
  daySelected: { backgroundColor: colors.ink, borderColor: colors.ink },
  dayDot: { width: 6, height: 6, borderRadius: 3, marginTop: 4 },
  slot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  slotActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  slotBlocked: { backgroundColor: colors.muted, borderColor: colors.muted },
});
