// Celebratory order confirmation: spring-in check mark, expanding rings and falling confetti.
import React, { useEffect, useMemo } from 'react';
import { BackHandler, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  FadeInDown,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Check, Receipt } from 'lucide-react-native';
import { Button, Text, haptic } from '../components/ui';
import { colors, radius, space } from '../theme/tokens';
import { useAuth } from '../context/auth';
import { useCart } from '../context/cart';
import { nextDeliveryBadge, slotName, slotWindow } from '../components/shop/data';

const CONFETTI_COLORS = [colors.brand, colors.ink, '#22C55E', '#F97316', '#3B82F6', colors.brandPressed];

function Confetto({ i, width, height }: { i: number; width: number; height: number }) {
  const seed = useMemo(() => {
    const r = (n: number) => ((Math.sin(i * 9301 + n * 49297) + 1) / 2) % 1;
    return { x: r(1) * width, delay: r(2) * 500, dur: 1800 + r(3) * 1400, rot: 360 + r(4) * 540, drift: (r(5) - 0.5) * 80, size: 6 + r(6) * 6, round: r(7) > 0.6 };
  }, [i, width]);
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(seed.delay, withTiming(1, { duration: seed.dur, easing: Easing.out(Easing.quad) }));
  }, [seed, t]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value < 0.85 ? 1 : (1 - t.value) / 0.15,
    transform: [
      { translateX: seed.x + seed.drift * t.value },
      { translateY: -40 + t.value * height * 0.75 },
      { rotate: `${seed.rot * t.value}deg` },
    ],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        { position: 'absolute', top: 0, left: 0, width: seed.size, height: seed.round ? seed.size : seed.size * 1.8, borderRadius: seed.round ? seed.size : 2, backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length] },
        style,
      ]}
    />
  );
}

function Ring({ delay }: { delay: number }) {
  const s = useSharedValue(0);
  useEffect(() => {
    s.value = withDelay(delay, withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1, false));
  }, [delay, s]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 1 + s.value * 0.9 }], opacity: 0.45 * (1 - s.value) }));
  return <Animated.View pointerEvents="none" style={[styles.ring, style]} />;
}

export default function OrderSuccessScreen() {
  const { id, number, method } = useLocalSearchParams<{ id?: string; number?: string; method?: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { config } = useAuth();
  const { slotId, deliveryDate } = useCart();
  const scale = useSharedValue(0);

  useEffect(() => {
    haptic.success();
    scale.value = withDelay(120, withSpring(1, { damping: 9, stiffness: 180 }));
  }, [scale]);
  const checkStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.replace('/orders');
      return true;
    });
    return () => sub.remove();
  }, []);

  const slot = (config?.deliverySlots ?? []).find((s) => s.id === slotId);
  const badge = nextDeliveryBadge(config?.deliverySlots, new Date());
  const dateText = new Date(`${deliveryDate}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom + space.lg }]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {Array.from({ length: 28 }).map((_, i) => (
          <Confetto key={i} i={i} width={width} height={height} />
        ))}
      </View>

      <View style={styles.center}>
        <View style={styles.checkWrap}>
          <Ring delay={300} />
          <Ring delay={1100} />
          <Animated.View style={[styles.check, checkStyle]}>
            <Check size={54} color={colors.ink} strokeWidth={3} />
          </Animated.View>
        </View>

        <Animated.View entering={FadeInDown.delay(350).springify().damping(16)} style={{ alignItems: 'center', gap: space.sm }}>
          <Text variant="display" center>Order placed!</Text>
          <Text variant="body" color={colors.textSecondary} center style={{ maxWidth: 300 }}>
            {method === 'RAZORPAY' ? 'Payment verified. ' : ''}We’re packing your groceries fresh from the shelves.
          </Text>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(500).springify().damping(16)} style={styles.summary}>
          {number ? (
            <View style={styles.summaryRow}>
              <Text variant="caption" color={colors.textSecondary}>Order number</Text>
              <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{number}</Text>
            </View>
          ) : null}
          <View style={styles.summaryRow}>
            <Text variant="caption" color={colors.textSecondary}>Delivery</Text>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1, textAlign: 'right' }}>
              {slot ? `${dateText} · ${slotName(slot.label)}${slotWindow(slot.label) ? ` (${slotWindow(slot.label)})` : ''}` : badge.window}
            </Text>
          </View>
          <View style={styles.summaryRow}>
            <Text variant="caption" color={colors.textSecondary}>Payment</Text>
            <Text variant="bodyStrong">{method === 'RAZORPAY' ? 'Paid online' : 'Cash on delivery'}</Text>
          </View>
        </Animated.View>
      </View>

      <Animated.View entering={FadeInDown.delay(650).springify().damping(16)} style={{ gap: space.md, paddingHorizontal: space.lg }}>
        {id ? <Button title="Track order" size="lg" full icon={<Receipt size={18} color={colors.ink} />} onPress={() => router.replace(`/order/${id}`)} /> : null}
        <Button title="Continue shopping" variant="ghost" size="lg" full onPress={() => router.replace('/')} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page, justifyContent: 'space-between' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl, gap: space.xl },
  checkWrap: { width: 120, height: 120, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 120, height: 120, borderRadius: 60, backgroundColor: colors.brand },
  check: { width: 112, height: 112, borderRadius: 56, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  summary: {
    alignSelf: 'stretch',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md },
});
