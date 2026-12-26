// Customer detail: profile, lifetime value and order history.
import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Mail, Phone, ShoppingBag } from 'lucide-react-native';
import { dateOnly, relativeTime, rupees } from '../../../lib/format';
import { ORDER_STATUS_LABELS } from '../../../shared/constants';
import { colors, fonts, radius, space } from '../../../theme/tokens';
import { Badge, Card, EmptyState, PressableScale, Row, Text, statusTone } from '../../../components/ui';
import { Header, IconButton, Screen } from '../../../components/ui/screen';
import { Appear, Avatar, ErrorState, LoadingCards, useAdminData } from '../../../components/admin/kit';
import { customerCache } from '../../../components/admin/cache';
import { go } from '../../../components/admin/nav';
import type { CustomerRow, OrderRecord } from '../../../components/admin/types';

export default function CustomerDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cached = id ? customerCache.get(id) : undefined;
  const list = useAdminData<CustomerRow[]>(cached ? null : '/api/v1/admin/customers');
  const customer = cached ?? list.data?.find((c) => c.id === id);
  const orders = useAdminData<OrderRecord[]>(id ? `/api/v1/admin/customers/${id}/orders` : null);

  const delivered = (orders.data ?? []).filter((o) => o.orderStatus === 'DELIVERED').length;
  const spent = (orders.data ?? []).filter((o) => o.orderStatus !== 'CANCELLED').reduce((s, o) => s + o.grandTotalPaise, 0);
  const aov = orders.data?.length ? Math.round(spent / Math.max(1, orders.data.filter((o) => o.orderStatus !== 'CANCELLED').length)) : 0;
  const phone = customer?.phone ?? orders.data?.[0]?.customerSnapshot?.phone;

  return (
    <Screen
      onRefresh={orders.refresh}
      refreshing={orders.refreshing}
      header={
        <Header
          back
          title={customer?.fullName ?? 'Customer'}
          right={
            <Row>
              {customer?.email ? <IconButton icon={<Mail size={18} color={colors.ink} />} label="Email customer" onPress={() => void Linking.openURL(`mailto:${customer.email}`)} /> : null}
              {phone ? <IconButton icon={<Phone size={18} color={colors.ink} />} label="Call customer" onPress={() => void Linking.openURL(`tel:${phone}`)} /> : null}
            </Row>
          }
        />
      }
    >
      <View style={{ gap: space.lg }}>
        <Appear>
          <Card style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xxl }}>
            <Avatar name={customer?.fullName} size={64} />
            <Text variant="title" center>{customer?.fullName ?? '—'}</Text>
            <Text variant="caption" color={colors.textSecondary} center>
              {customer?.email}
              {phone ? ` · ${phone}` : ''}
            </Text>
            {customer ? <Text variant="caption" color={colors.textTertiary}>Customer since {dateOnly(customer.createdAt)}</Text> : null}
          </Card>
        </Appear>

        <Appear index={1}>
          <Row gap={space.sm}>
            {[
              { label: 'Orders', value: String(orders.data?.length ?? customer?.orderCount ?? 0) },
              { label: 'Delivered', value: String(delivered) },
              { label: 'Spent', value: rupees(orders.data ? spent : customer?.totalSpentPaise) },
              { label: 'AOV', value: rupees(aov) },
            ].map((s) => (
              <View key={s.label} style={styles.stat}>
                <Text variant="captionStrong" numberOfLines={1} adjustsFontSizeToFit>{s.value}</Text>
                <Text variant="micro" color={colors.textTertiary}>{s.label.toUpperCase()}</Text>
              </View>
            ))}
          </Row>
        </Appear>

        <Text variant="heading">Order history</Text>
        {orders.loading && !orders.data ? (
          <LoadingCards count={3} height={60} />
        ) : orders.error && !orders.data ? (
          <ErrorState message={orders.error} onRetry={orders.refresh} />
        ) : (orders.data ?? []).length === 0 ? (
          <EmptyState icon={<ShoppingBag size={26} color={colors.ink} />} title="No orders yet" message="This customer hasn't placed an order." />
        ) : (
          (orders.data ?? []).map((o, i) => (
            <Appear key={o.id} index={i}>
              <PressableScale onPress={() => go(`/admin/orders/${o.id}`)} scaleTo={0.985} style={styles.order} accessibilityRole="button" accessibilityLabel={`Order ${o.orderNumber}`}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text variant="captionStrong" style={{ fontFamily: fonts.mono }}>{o.orderNumber}</Text>
                  <Text variant="caption" color={colors.textSecondary}>{relativeTime(o.createdAt)} · {o.paymentMethod}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text variant="captionStrong">{rupees(o.grandTotalPaise)}</Text>
                  <Badge label={ORDER_STATUS_LABELS[o.orderStatus] ?? o.orderStatus} tone={statusTone(o.orderStatus)} />
                </View>
              </PressableScale>
            </Appear>
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stat: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: space.md, paddingHorizontal: space.xs, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  order: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
