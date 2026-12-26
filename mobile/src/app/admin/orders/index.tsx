// Orders: status/payment filters, search, virtualised list.
import React, { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Inbox, Truck } from 'lucide-react-native';
import { relativeTime, rupees } from '../../../lib/format';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, type OrderStatus, type PaymentStatus } from '../../../shared/constants';
import { colors, fonts, radius, space } from '../../../theme/tokens';
import { Badge, EmptyState, PressableScale, Row, Text, statusTone } from '../../../components/ui';
import { Header, Screen } from '../../../components/ui/screen';
import { Appear, ErrorState, FilterChips, LoadingCards, SearchBar, useAdminData } from '../../../components/admin/kit';
import { go } from '../../../components/admin/nav';
import type { OrderRecord } from '../../../components/admin/types';

const STATUSES: (OrderStatus | 'ALL')[] = ['ALL', 'PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED', 'PENDING_PAYMENT'];
const PAYMENTS: (PaymentStatus | 'ALL')[] = ['ALL', 'COD_PENDING', 'COD_COLLECTED', 'PAID', 'PENDING', 'FAILED', 'REFUNDED'];

function OrderRow({ o, index }: { o: OrderRecord; index: number }) {
  return (
    <Appear index={index}>
      <PressableScale onPress={() => go(`/admin/orders/${o.id}`)} scaleTo={0.985} style={styles.row} accessibilityRole="button" accessibilityLabel={`Order ${o.orderNumber}`}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="captionStrong" style={{ fontFamily: fonts.mono }} color={colors.textSecondary}>{o.orderNumber}</Text>
          <Text variant="caption" color={colors.textTertiary}>{relativeTime(o.createdAt)}</Text>
        </Row>
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong" numberOfLines={1}>{o.customerSnapshot?.name ?? 'Customer'}</Text>
            <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>
              {o.shippingAddressSnapshot?.city ?? '—'} · {o.deliverySlotSnapshot?.label ?? 'No slot'}
            </Text>
          </View>
          <Text variant="price">{rupees(o.grandTotalPaise)}</Text>
        </Row>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          <Badge label={ORDER_STATUS_LABELS[o.orderStatus] ?? o.orderStatus} tone={statusTone(o.orderStatus)} />
          <Badge label={PAYMENT_STATUS_LABELS[o.paymentStatus] ?? o.paymentStatus} tone={statusTone(o.paymentStatus)} />
          <Badge label={o.paymentMethod} />
          {o.assignedDriverId ? (
            <Row gap={4} style={{ marginLeft: 'auto' }}>
              <Truck size={13} color={colors.textTertiary} />
              <Text variant="caption" color={colors.textTertiary}>Rider set</Text>
            </Row>
          ) : null}
        </Row>
      </PressableScale>
    </Appear>
  );
}

export default function OrdersScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ status?: string }>();
  const initial = STATUSES.includes(params.status as OrderStatus) ? (params.status as OrderStatus) : 'ALL';
  const [status, setStatus] = useState<OrderStatus | 'ALL'>(initial);
  const [payment, setPayment] = useState<PaymentStatus | 'ALL'>('ALL');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');

  const qs = new URLSearchParams();
  if (q.trim()) qs.set('q', q.trim());
  if (status !== 'ALL') qs.set('status', status);
  if (payment !== 'ALL') qs.set('paymentStatus', payment);
  const { data, loading, error, refresh, refreshing } = useAdminData<OrderRecord[]>(`/api/v1/admin/orders?${qs.toString()}`);

  return (
    <Screen scroll={false} header={<Header back title="Orders" subtitle={data ? `${data.length}${data.length >= 200 ? '+' : ''} orders` : 'Loading…'} />}>
      <View style={{ paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.sm }}>
        <SearchBar value={text} onChangeText={setText} onSubmit={() => setQ(text)} placeholder="Order number, customer name or email" />
        <FilterChips value={status} onChange={setStatus} options={STATUSES.map((s) => ({ value: s, label: s === 'ALL' ? 'All' : ORDER_STATUS_LABELS[s] }))} />
        <FilterChips
          value={payment}
          onChange={setPayment}
          options={PAYMENTS.map((p) => ({ value: p, label: p === 'ALL' ? 'Any payment' : PAYMENT_STATUS_LABELS[p] }))}
        />
      </View>
      {loading && !data ? (
        <View style={{ padding: space.lg }}>
          <LoadingCards count={5} />
        </View>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <FlatList
          data={data ?? []}
          keyExtractor={(o) => o.id}
          renderItem={({ item, index }) => <OrderRow o={item} index={index} />}
          contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, paddingBottom: insets.bottom + space.huge, gap: space.sm }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.ink} colors={[colors.ink]} />}
          initialNumToRender={10}
          windowSize={7}
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<EmptyState icon={<Inbox size={26} color={colors.ink} />} title="No orders match" message="Try a different status, payment filter or search." />}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: space.sm,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
});
