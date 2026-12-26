// Order detail with a live tracker (polls every 15 s while the order is active and the screen is
// focused), rider, timeline, items, bill, address, slot, cancel and buy again.
import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Bike, CalendarClock, CreditCard, HelpCircle, MapPin, Phone, RotateCcw, StickyNote } from 'lucide-react-native';
import { Badge, Button, Card, Divider, Skeleton, Text, statusTone } from '../../components/ui';
import { Header, useToast } from '../../components/ui/screen';
import { colors, radius, shadow, space } from '../../theme/tokens';
import { api, errorMessage } from '../../lib/api';
import { dateTime, rupees } from '../../lib/format';
import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, canCustomerCancel } from '../../shared/constants';
import type { OrderRecord } from '../../lib/types';
import { useCart } from '../../context/cart';
import { slotName, slotWindow, useQuery } from '../../components/shop/data';
import { ErrorState, ProductImage, Sheet } from '../../components/shop/kit';
import { OrderTracker } from '../../components/shop/OrderTracker';
import { BillDetails } from '../../components/shop/bill';
import { buyAgain } from '../../components/shop/orders';
import { addressLines } from '../../components/shop/address';
import { useGutter } from '../../lib/layout';

function InfoRow({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md }}>
      <View style={styles.infoIcon}>{icon}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="captionStrong" color={colors.textSecondary}>{title}</Text>
        {children}
      </View>
    </View>
  );
}

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const gutter = useGutter();
  const toast = useToast();
  const { replace, refresh: refreshCart } = useCart();
  const q = useQuery<OrderRecord>(id ? `/api/v1/orders/${id}` : null);
  const order = q.data;
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [againBusy, setAgainBusy] = useState(false);

  const active = !!order && order.orderStatus !== 'DELIVERED' && order.orderStatus !== 'CANCELLED';
  const { reload } = q;

  // Live tracking: poll while focused and the order is still moving.
  useFocusEffect(
    useCallback(() => {
      if (!active) return undefined;
      const t = setInterval(() => void reload(), 15_000);
      return () => clearInterval(t);
    }, [active, reload]),
  );

  const cancel = async () => {
    if (!order) return;
    setCancelling(true);
    try {
      const updated = await api<OrderRecord>(`/api/v1/orders/${order.id}/cancel`, { method: 'POST', body: { reason: 'Cancelled by customer from the mobile app' } });
      toast('Order cancelled and items restocked.', 'info');
      setCancelOpen(false);
      if (updated?.id) q.setData((prev) => ({ ...(prev ?? updated), ...updated, items: prev?.items ?? updated.items, history: prev?.history }));
      await reload();
    } catch (err) {
      toast(errorMessage(err, 'Unable to cancel order.'), 'error');
    } finally {
      setCancelling(false);
    }
  };

  const again = async () => {
    if (!order) return;
    setAgainBusy(true);
    try {
      const res = await buyAgain(order.id);
      if (res.cart) replace(res.cart);
      else await refreshCart();
      toast(res.skipped.length ? `Added ${res.added} items (${res.skipped.length} out of stock).` : `Added ${res.added} items to your cart.`);
      router.push('/cart');
    } catch (err) {
      toast(errorMessage(err, 'Unable to re-add items.'), 'error');
    } finally {
      setAgainBusy(false);
    }
  };

  if (!order) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        <Header back title="Order" />
        {q.error ? (
          <ErrorState message={q.error} offline={q.offline} onRetry={q.refresh} />
        ) : (
          <View style={{ padding: space.lg, gap: space.lg }}>
            <Skeleton height={170} radius={radius.xl} />
            <Skeleton height={120} radius={radius.xl} />
            <Skeleton height={200} radius={radius.xl} />
          </View>
        )}
      </View>
    );
  }

  const addr = order.shippingAddressSnapshot;
  const slot = order.deliverySlotSnapshot;
  const history = [...(order.history ?? [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const cancellable = canCustomerCancel(order.orderStatus);
  const done = !active;

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Header back title={order.orderNumber} subtitle={`Placed ${dateTime(order.placedAt ?? order.createdAt)}`} right={<Badge label={ORDER_STATUS_LABELS[order.orderStatus]} tone={statusTone(order.orderStatus)} />} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: space.lg, paddingHorizontal: gutter, paddingTop: space.xs, gap: space.lg, paddingBottom: space.xxl }}
        refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refresh} tintColor={colors.ink} colors={[colors.ink]} />}
      >
        <Animated.View entering={FadeInDown.springify().damping(18)}>
          <OrderTracker status={order.orderStatus} cancelledReason={order.cancelledReason} slotLabel={slot?.label} slotDate={slot?.date} />
        </Animated.View>

        {order.assignedDriver && active ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={styles.rider}>
              <Bike size={20} color={colors.ink} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{order.assignedDriver.fullName}</Text>
              <Text variant="caption" color={colors.textSecondary}>
                Your delivery partner · {order.assignedDriver.vehicleType} {order.assignedDriver.vehicleNumber}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Phone size={14} color={colors.textSecondary} />
              <Text variant="captionStrong">{order.assignedDriver.phone}</Text>
            </View>
          </Card>
        ) : null}

        {/* Items */}
        <Animated.View entering={FadeInDown.delay(60).springify().damping(18)}>
          <Card style={{ gap: space.md }}>
            <Text variant="heading">Items ({(order.items ?? []).reduce((s, i) => s + i.quantity, 0)})</Text>
            {(order.items ?? []).map((it) => (
              <View key={it.id} style={styles.item}>
                <View style={styles.itemImg}>
                  <ProductImage src={it.imageUrlSnapshot} style={{ width: '100%', height: '100%' }} label={it.productNameSnapshot} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="captionStrong" numberOfLines={2}>{it.productNameSnapshot}</Text>
                  <Text variant="caption" color={colors.textTertiary}>
                    {it.variantLabelSnapshot} · {it.quantity} × {rupees(it.unitPricePaiseSnapshot)}
                  </Text>
                </View>
                <Text variant="bodyStrong">{rupees(it.lineTotalPaise)}</Text>
              </View>
            ))}
          </Card>
        </Animated.View>

        {/* Bill */}
        <Card>
          <Text variant="heading" style={{ marginBottom: space.md }}>Bill details</Text>
          <BillDetails
            mrp={order.subtotalMrpPaise}
            productDiscount={order.productDiscountPaise}
            subtotal={order.subtotalSellingPaise}
            couponDiscount={order.couponDiscountPaise}
            couponCode={order.couponCodeSnapshot}
            deliveryFee={order.deliveryFeePaise}
            total={order.grandTotalPaise}
          />
        </Card>

        {/* Delivery info */}
        <Card style={{ gap: space.lg }}>
          <InfoRow icon={<MapPin size={16} color={colors.ink} />} title={`Delivering to · ${addr.label}`}>
            <Text variant="body">{addr.recipientName}</Text>
            <Text variant="caption" color={colors.textSecondary}>{addressLines(addr)}</Text>
            <Text variant="caption" color={colors.textSecondary}>{addr.phone}</Text>
          </InfoRow>
          {slot ? (
            <InfoRow icon={<CalendarClock size={16} color={colors.ink} />} title="Delivery slot">
              <Text variant="body">
                {slotName(slot.label)}
                {slotWindow(slot.label) ? ` · ${slotWindow(slot.label)}` : ''}
              </Text>
              {slot.date ? (
                <Text variant="caption" color={colors.textSecondary}>
                  {new Date(`${slot.date}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
                </Text>
              ) : null}
            </InfoRow>
          ) : null}
          <InfoRow icon={<CreditCard size={16} color={colors.ink} />} title="Payment">
            <Text variant="body">{order.paymentMethod === 'COD' ? 'Cash on delivery' : 'Online (Razorpay)'}</Text>
            <Text variant="caption" color={colors.textSecondary}>{PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus}</Text>
          </InfoRow>
          {order.customerNote ? (
            <InfoRow icon={<StickyNote size={16} color={colors.ink} />} title="Notes">
              <Text variant="caption" color={colors.textSecondary}>{order.customerNote}</Text>
            </InfoRow>
          ) : null}
        </Card>

        {/* Timeline */}
        {history.length > 0 ? (
          <Card style={{ gap: space.md }}>
            <Text variant="heading">Timeline</Text>
            {history.map((h, i) => (
              <View key={h.id} style={{ flexDirection: 'row', gap: space.md }}>
                <View style={{ alignItems: 'center' }}>
                  <View style={[styles.tlDot, i === 0 && { backgroundColor: colors.brand, borderColor: colors.brand }]} />
                  {i < history.length - 1 ? <View style={styles.tlLine} /> : null}
                </View>
                <View style={{ flex: 1, paddingBottom: i < history.length - 1 ? space.md : 0 }}>
                  <Text variant="captionStrong">{ORDER_STATUS_LABELS[h.toStatus] ?? h.toStatus}</Text>
                  {h.note ? <Text variant="caption" color={colors.textSecondary}>{h.note}</Text> : null}
                  <Text variant="caption" color={colors.textTertiary} style={{ fontSize: 12 }}>{dateTime(h.createdAt)}</Text>
                </View>
              </View>
            ))}
          </Card>
        ) : null}

        <Button
          title="Need help or a refund?"
          variant="outline"
          icon={<HelpCircle size={18} color={colors.ink} />}
          onPress={() => router.push(`/support?order=${encodeURIComponent(order.orderNumber)}&topic=refund`)}
        />
        {cancellable ? <Button title="Cancel order" variant="ghost" onPress={() => setCancelOpen(true)} style={{ marginTop: -space.sm }} /> : null}
      </ScrollView>

      {done && (order.items?.length ?? 0) > 0 ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
          <Button title="Buy again" size="lg" full loading={againBusy} icon={<RotateCcw size={18} color={colors.ink} />} onPress={again} />
        </View>
      ) : null}

      <Sheet
        visible={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel this order?"
        footer={
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Button title="Keep order" variant="outline" size="lg" style={{ flex: 1 }} onPress={() => setCancelOpen(false)} />
            <Button title="Cancel order" variant="danger" size="lg" style={{ flex: 1 }} loading={cancelling} onPress={cancel} />
          </View>
        }
      >
        <Text variant="body" color={colors.textSecondary}>
          {order.orderNumber} will be cancelled and its items returned to stock.
          {order.paymentStatus === 'PAID' ? ' Your online payment will be refunded to the original method.' : ''}
        </Text>
        <Divider style={{ marginVertical: space.lg }} />
        <Text variant="captionStrong">Total · {rupees(order.grandTotalPaise)}</Text>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  infoIcon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  rider: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  itemImg: { width: 48, height: 48, borderRadius: radius.md, overflow: 'hidden' },
  tlDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.borderStrong, backgroundColor: colors.surface, marginTop: 3 },
  tlLine: { width: 2, flex: 1, backgroundColor: colors.border, marginTop: 2 },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    ...shadow.floating,
  },
});
