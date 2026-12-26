// Animated live order tracker: four stages (store → packed → on the way → delivered) with a
// spring-filled progress line, a pulsing current stage, and the ETA copy the website uses.
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  cancelAnimation,
} from 'react-native-reanimated';
import { Bike, Check, House, Package, Store, XCircle } from 'lucide-react-native';
import { Text } from '../ui';
import { colors, motion, radius, space } from '../../theme/tokens';
import type { OrderStatus } from '../../shared/constants';
import { slotName, slotWindow } from './data';

const STAGES = [
  { label: 'Confirmed', caption: 'Received & verified', eta: 'Preparing your order (~20 mins)', icon: Store },
  { label: 'Packed', caption: 'Bag sealed at hub', eta: 'Awaiting rider pickup (~12 mins)', icon: Package },
  { label: 'On the way', caption: 'Rider heading to you', eta: 'Arriving soon (~8 mins away)', icon: Bike },
  { label: 'Delivered', caption: 'Handed over', eta: 'Order delivered!', icon: House },
];

export function stageIndex(status: OrderStatus): number {
  if (status === 'DELIVERED') return 3;
  if (status === 'OUT_FOR_DELIVERY') return 2;
  if (status === 'PACKED') return 1;
  return 0;
}

function Pulse({ active }: { active: boolean }) {
  const s = useSharedValue(1);
  useEffect(() => {
    if (active) s.value = withRepeat(withTiming(1.9, { duration: 1100, easing: Easing.out(Easing.quad) }), -1, false);
    else {
      cancelAnimation(s);
      s.value = 1;
    }
  }, [active, s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }], opacity: active ? 2 - s.value : 0 }));
  return <Animated.View pointerEvents="none" style={[styles.pulse, style]} />;
}

export function OrderTracker({
  status,
  cancelledReason,
  slotLabel,
  slotDate,
}: {
  status: OrderStatus;
  cancelledReason?: string | null;
  slotLabel?: string | null;
  slotDate?: string | null;
}) {
  const cancelled = status === 'CANCELLED';
  const pending = status === 'PENDING_PAYMENT';
  const idx = stageIndex(status);
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withSpring(cancelled ? 0 : idx / (STAGES.length - 1), motion.springGentle);
  }, [idx, cancelled, progress]);

  const fill = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  if (cancelled) {
    return (
      <View style={[styles.card, { backgroundColor: colors.dangerSoft, borderColor: 'transparent' }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <XCircle size={28} color={colors.danger} />
          <View style={{ flex: 1 }}>
            <Text variant="heading" color={colors.danger}>Order cancelled</Text>
            <Text variant="caption" color={colors.textSecondary}>{cancelledReason || 'This order was cancelled and items were restocked.'}</Text>
          </View>
        </View>
      </View>
    );
  }

  const stage = STAGES[idx];
  const dateText = slotDate ? new Date(`${slotDate}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }) : null;

  return (
    <View style={styles.card}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Text variant="micro" color={colors.textSecondary}>{pending ? 'AWAITING PAYMENT' : status === 'DELIVERED' ? 'COMPLETED' : 'LIVE STATUS'}</Text>
          <Text variant="title" style={{ marginTop: 4 }}>{pending ? 'Complete your payment' : stage.eta}</Text>
          {slotLabel ? (
            <Text variant="caption" color={colors.textSecondary} style={{ marginTop: 4 }}>
              {slotName(slotLabel)} slot{slotWindow(slotLabel) ? ` · ${slotWindow(slotLabel)}` : ''}
              {dateText ? ` · ${dateText}` : ''}
            </Text>
          ) : null}
        </View>
        {status !== 'DELIVERED' && !pending ? (
          <View style={styles.live}>
            <View style={styles.liveDot} />
            <Text variant="micro" color={colors.success}>LIVE</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.trackWrap}>
        <View style={styles.track}>
          <Animated.View style={[styles.fill, fill]} />
        </View>
        <View style={styles.nodes}>
          {STAGES.map((s, i) => {
            const done = i < idx || status === 'DELIVERED';
            const current = i === idx && status !== 'DELIVERED' && !pending;
            const Icon = s.icon;
            return (
              <View key={s.label} style={styles.nodeCol}>
                <View>
                  <Pulse active={current} />
                  <View style={[styles.node, (done || current) && styles.nodeOn]}>
                    {done ? <Check size={14} color={colors.ink} strokeWidth={3} /> : <Icon size={14} color={current ? colors.ink : colors.textTertiary} />}
                  </View>
                </View>
                <Text variant="micro" center color={done || current ? colors.ink : colors.textTertiary} style={{ marginTop: 6, letterSpacing: 0 }}>
                  {s.label}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const NODE = 30;
const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  live: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.successSoft, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.success },
  trackWrap: { marginTop: space.xl },
  track: {
    position: 'absolute',
    top: NODE / 2 - 2,
    left: '12.5%',
    right: '12.5%',
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.muted,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: colors.brand, borderRadius: 2 },
  nodes: { flexDirection: 'row' },
  nodeCol: { flex: 1, alignItems: 'center' },
  node: {
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nodeOn: { backgroundColor: colors.brand, borderColor: colors.brand },
  pulse: {
    position: 'absolute',
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    backgroundColor: colors.brand,
  },
});
