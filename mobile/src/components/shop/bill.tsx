// Bill details + free-delivery progress, shared by Cart, Checkout and Order detail.
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Truck } from 'lucide-react-native';
import { Divider, Text } from '../ui';
import { colors, motion, radius, space } from '../../theme/tokens';
import { rupees } from '../../lib/format';

export function BillRow({ label, value, tone, strong }: { label: string; value: string; tone?: 'success' | 'muted'; strong?: boolean }) {
  const color = tone === 'success' ? colors.success : tone === 'muted' ? colors.textSecondary : colors.text;
  return (
    <View style={styles.row}>
      <Text variant={strong ? 'heading' : 'body'} color={strong ? colors.ink : color}>{label}</Text>
      <Text variant={strong ? 'heading' : 'bodyStrong'} color={strong ? colors.ink : color} style={{ fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

export function BillDetails({
  mrp,
  productDiscount,
  subtotal,
  couponDiscount,
  couponCode,
  deliveryFee,
  total,
  tipRupees,
}: {
  mrp: number;
  productDiscount: number;
  subtotal: number;
  couponDiscount: number;
  couponCode?: string | null;
  deliveryFee: number;
  total: number;
  tipRupees?: number;
}) {
  const saved = productDiscount + couponDiscount;
  return (
    <View style={{ gap: 10 }}>
      <BillRow label="MRP total" value={rupees(mrp)} tone="muted" />
      {productDiscount > 0 ? <BillRow label="Product discount" value={`−${rupees(productDiscount)}`} tone="success" /> : null}
      <BillRow label="Item total" value={rupees(subtotal)} />
      {couponDiscount > 0 ? <BillRow label={`Coupon${couponCode ? ` (${couponCode})` : ''}`} value={`−${rupees(couponDiscount)}`} tone="success" /> : null}
      <BillRow label="Delivery fee" value={deliveryFee === 0 ? 'FREE' : rupees(deliveryFee)} tone={deliveryFee === 0 ? 'success' : 'muted'} />
      <Divider style={{ marginVertical: 4 }} />
      <BillRow label="To pay" value={rupees(total)} strong />
      {tipRupees && tipRupees > 0 ? <BillRow label="Rider tip (paid on delivery)" value={`+${rupees(tipRupees * 100)}`} tone="muted" /> : null}
      {saved > 0 ? (
        <View style={styles.saved}>
          <Text variant="captionStrong" color={colors.success}>You’re saving {rupees(saved)} on this order</Text>
        </View>
      ) : null}
    </View>
  );
}

export function FreeDeliveryProgress({ threshold, remaining }: { threshold: number; remaining: number }) {
  const pct = Math.max(0, Math.min(1, (threshold - remaining) / Math.max(1, threshold)));
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withSpring(pct, motion.springGentle);
  }, [pct, w]);
  const bar = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  const unlocked = remaining <= 0;
  return (
    <View style={styles.progressCard}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={[styles.truck, unlocked && { backgroundColor: colors.successSoft }]}>
          <Truck size={16} color={unlocked ? colors.success : colors.ink} />
        </View>
        <Text variant="captionStrong" style={{ flex: 1 }} color={unlocked ? colors.success : colors.text}>
          {unlocked ? 'Yay! You unlocked free delivery' : `Add ${rupees(remaining)} more for free delivery`}
        </Text>
      </View>
      <View style={styles.track}>
        <Animated.View style={[styles.fill, unlocked && { backgroundColor: colors.success }, bar]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md },
  saved: { backgroundColor: colors.successSoft, borderRadius: radius.md, paddingVertical: 8, paddingHorizontal: space.md, alignItems: 'center', marginTop: 4 },
  progressCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  truck: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.muted, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3, backgroundColor: colors.brand },
});
