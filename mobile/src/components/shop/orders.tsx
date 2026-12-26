// Order list card + buy-again helper shared by the Orders tab and order detail.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { Badge, PressableScale, Text, statusTone } from '../ui';
import { colors, radius, space } from '../../theme/tokens';
import { api } from '../../lib/api';
import { dateTime, rupees } from '../../lib/format';
import { ORDER_STATUS_LABELS } from '../../shared/constants';
import type { CartSummary, OrderRecord } from '../../lib/types';
import { ProductImage } from './kit';

export async function buyAgain(orderId: string) {
  return api<{ cart?: CartSummary; added: number; skipped: string[] }>(`/api/v1/orders/${orderId}/buy-again`, { method: 'POST' });
}

export function OrderCard({ order, onBuyAgain, busy }: { order: OrderRecord; onBuyAgain?: () => void; busy?: boolean }) {
  const items = order.items ?? [];
  const count = items.reduce((s, i) => s + i.quantity, 0);
  const done = order.orderStatus === 'DELIVERED' || order.orderStatus === 'CANCELLED';
  return (
    <PressableScale onPress={() => router.push(`/order/${order.id}`)} scaleTo={0.985} style={styles.card} accessibilityRole="button" accessibilityLabel={`Order ${order.orderNumber}, ${ORDER_STATUS_LABELS[order.orderStatus]}`}>
      <View style={styles.top}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{order.orderNumber}</Text>
          <Text variant="caption" color={colors.textSecondary}>{dateTime(order.placedAt ?? order.createdAt)}</Text>
        </View>
        <Badge label={ORDER_STATUS_LABELS[order.orderStatus] ?? order.orderStatus} tone={statusTone(order.orderStatus)} />
      </View>
      <View style={styles.thumbs}>
        {items.slice(0, 4).map((it) => (
          <View key={it.id} style={styles.thumb}>
            <ProductImage src={it.imageUrlSnapshot} style={{ width: '100%', height: '100%' }} label={it.productNameSnapshot} />
          </View>
        ))}
        {items.length > 4 ? (
          <View style={[styles.thumb, styles.more]}>
            <Text variant="captionStrong">+{items.length - 4}</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }} />
        <ChevronRight size={18} color={colors.textTertiary} />
      </View>
      <View style={styles.bottom}>
        <Text variant="caption" color={colors.textSecondary} style={{ flex: 1 }}>
          {count} item{count === 1 ? '' : 's'} · {order.paymentMethod === 'COD' ? 'Cash on delivery' : 'Paid online'}
        </Text>
        <Text variant="bodyStrong">{rupees(order.grandTotalPaise)}</Text>
      </View>
      {done && onBuyAgain && items.length > 0 ? (
        <PressableScale onPress={onBuyAgain} disabled={busy} style={styles.again} accessibilityRole="button" accessibilityLabel={`Buy again order ${order.orderNumber}`}>
          <Text variant="captionStrong">{busy ? 'Adding…' : 'Buy again'}</Text>
        </PressableScale>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.lg,
    gap: space.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  thumbs: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  thumb: { width: 46, height: 46, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.muted },
  more: { alignItems: 'center', justifyContent: 'center' },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  again: { height: 40, borderRadius: radius.md, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
});
