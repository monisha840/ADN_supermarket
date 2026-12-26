// Order detail: items, bill, customer, address, slot, payment, status timeline and actions.
import React, { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { Banknote, Check, MapPin, Phone, Truck, User, X } from 'lucide-react-native';
import { useAuth } from '../../../context/auth';
import { api, imageUrl } from '../../../lib/api';
import { dateTime, relativeTime, rupees, titleCase } from '../../../lib/format';
import {
  ALLOWED_ORDER_TRANSITIONS,
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  TRACKING_STEPS,
  type OrderStatus,
} from '../../../shared/constants';
import { colors, fonts, radius, space } from '../../../theme/tokens';
import { Badge, Button, Card, Divider, Input, Row, Skeleton, Text, statusTone } from '../../../components/ui';
import { Header, IconButton, Screen } from '../../../components/ui/screen';
import { Appear, ConfirmSheet, DemoNotice, ErrorState, KV, SelectSheet, num, useAdminAction, useAdminData } from '../../../components/admin/kit';
import { DRIVER_STATUS_META, VEHICLE_LABELS, shortDay } from '../../../components/admin/nav';
import type { Driver, OrderRecord } from '../../../components/admin/types';

const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  PLACED: 'Mark placed',
  CONFIRMED: 'Confirm order',
  PACKED: 'Mark packed',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Mark delivered',
  CANCELLED: 'Cancel order',
};

function Tracker({ status }: { status: OrderStatus }) {
  const idx = TRACKING_STEPS.indexOf(status);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {TRACKING_STEPS.map((s, i) => {
        const done = i <= idx;
        return (
          <React.Fragment key={s}>
            {i > 0 ? <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: i <= idx ? colors.ink : colors.border }} /> : null}
            <View style={[styles.step, done && { backgroundColor: colors.ink, borderColor: colors.ink }, i === idx && { backgroundColor: colors.brand, borderColor: colors.brand }]}>
              {done ? <Check size={12} color={i === idx ? colors.ink : colors.white} strokeWidth={3} /> : null}
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

export default function OrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isDemo } = useAuth();
  const { data: order, setData, loading, error, refresh, refreshing, reload } = useAdminData<OrderRecord & { payments?: { amountPaise?: number; provider: string; status: string; id: string }[] }>(
    id ? `/api/v1/admin/orders/${id}` : null,
  );
  const drivers = useAdminData<Driver[]>('/api/v1/admin/drivers');
  const run = useAdminAction();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<OrderStatus | 'COD' | null>(null);
  const [pickDriver, setPickDriver] = useState(false);
  const [refund, setRefund] = useState({ amount: '', reason: '', item: '' });

  if (loading && !order) {
    return (
      <Screen header={<Header back title="Order" />}>
        <View style={{ gap: space.md }}>
          <Skeleton height={150} radius={radius.xl} />
          <Skeleton height={220} radius={radius.xl} />
          <Skeleton height={160} radius={radius.xl} />
        </View>
      </Screen>
    );
  }
  if (!order) {
    return (
      <Screen header={<Header back title="Order" />}>
        <ErrorState message={error ?? 'Order not found.'} onRetry={refresh} />
      </Screen>
    );
  }

  const next = ALLOWED_ORDER_TRANSITIONS[order.orderStatus] ?? [];
  const addr = order.shippingAddressSnapshot;
  const canCollectCod = order.paymentMethod === 'COD' && order.paymentStatus === 'COD_PENDING' && order.orderStatus !== 'CANCELLED';

  const updateStatus = async (status: OrderStatus) => {
    setBusy(status);
    const snapshot = order;
    setData({ ...order, orderStatus: status });
    const ok = await run(
      () => api(`/api/v1/admin/orders/${order.id}/status`, { method: 'PATCH', body: { status, note: note.trim() || undefined } }),
      `Order moved to ${ORDER_STATUS_LABELS[status]}`,
    );
    if (ok) setNote('');
    else setData(snapshot);
    setBusy(null);
    setConfirm(null);
    void reload();
  };

  const assign = async (driverId: string) => {
    setBusy('driver');
    const ok = await run(
      () => api(`/api/v1/admin/orders/${order.id}/assign-driver`, { method: 'PATCH', body: { driverId: driverId || null } }),
      driverId ? 'Delivery driver assigned' : 'Driver unassigned',
    );
    setBusy(null);
    if (ok) {
      void reload();
      void drivers.reload();
    }
  };

  const collectCod = async () => {
    setBusy('COD');
    const ok = await run(() => api(`/api/v1/admin/orders/${order.id}/cod-collected`, { method: 'POST' }), 'COD payment marked collected');
    if (ok) setData({ ...order, paymentStatus: 'COD_COLLECTED' });
    setBusy(null);
    setConfirm(null);
    void reload();
  };

  const submitRefund = async () => {
    const amountRupees = num(refund.amount);
    if (!Number.isFinite(amountRupees) || amountRupees <= 0) {
      await run(() => Promise.reject(new Error('Enter a valid refund amount in ₹.')));
      return;
    }
    if (!refund.reason.trim()) {
      await run(() => Promise.reject(new Error('Please provide a reason for the refund.')));
      return;
    }
    setBusy('refund');
    const ok = await run(
      () => api(`/api/v1/admin/orders/${order.id}/partial-refund`, { method: 'POST', body: { amountRupees, reason: refund.reason.trim(), itemLabel: refund.item.trim() || undefined } }),
      `Partial refund of ₹${amountRupees.toFixed(2)} recorded`,
    );
    if (ok) setRefund({ amount: '', reason: '', item: '' });
    setBusy(null);
    void reload();
  };

  const driver = order.assignedDriver;

  return (
    <Screen
      onRefresh={refresh}
      refreshing={refreshing}
      header={
        <Header
          back
          title={order.orderNumber}
          subtitle={`Placed ${relativeTime(order.placedAt ?? order.createdAt)}`}
          right={
            order.customerSnapshot?.phone ? (
              <IconButton icon={<Phone size={18} color={colors.ink} />} label="Call customer" onPress={() => void Linking.openURL(`tel:${order.customerSnapshot.phone}`)} />
            ) : undefined
          }
        />
      }
    >
      <View style={{ gap: space.lg }}>
        {/* Status + actions */}
        <Appear index={0}>
          <Card style={{ gap: space.lg }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ gap: 4, flex: 1 }}>
                <Text variant="micro" color={colors.textSecondary}>ORDER STATUS</Text>
                <Text variant="title">{ORDER_STATUS_LABELS[order.orderStatus]}</Text>
              </View>
              <Badge label={PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus} tone={statusTone(order.paymentStatus)} />
            </Row>
            {order.orderStatus === 'CANCELLED' ? (
              <View style={styles.cancelled}>
                <X size={16} color={colors.danger} />
                <Text variant="caption" color={colors.danger} style={{ flex: 1 }}>{order.cancelledReason ?? 'This order was cancelled.'}</Text>
              </View>
            ) : order.orderStatus !== 'PENDING_PAYMENT' ? (
              <Tracker status={order.orderStatus} />
            ) : null}

            {next.length > 0 ? (
              <View style={{ gap: space.md }}>
                <Input value={note} onChangeText={setNote} placeholder="Add a note for the timeline (optional)" maxLength={300} />
                <Row style={{ flexWrap: 'wrap' }}>
                  {next.map((s) => (
                    <Button
                      key={s}
                      title={ACTION_LABEL[s] ?? titleCase(s)}
                      variant={s === 'CANCELLED' ? 'outline' : 'dark'}
                      size="md"
                      loading={busy === s}
                      disabled={!!busy && busy !== s}
                      onPress={() => (s === 'CANCELLED' || s === 'DELIVERED' ? setConfirm(s) : void updateStatus(s))}
                      style={{ flexGrow: 1 }}
                    />
                  ))}
                </Row>
              </View>
            ) : (
              <Text variant="caption" color={colors.textTertiary}>No further status changes are possible for this order.</Text>
            )}
            {canCollectCod ? (
              <Button
                title={`Mark COD collected · ${rupees(order.grandTotalPaise)}`}
                variant="primary"
                icon={<Banknote size={18} color={colors.ink} />}
                loading={busy === 'COD'}
                onPress={() => setConfirm('COD')}
              />
            ) : null}
          </Card>
        </Appear>

        {/* Rider */}
        <Appear index={1}>
          <Card style={{ gap: space.md }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="heading">Delivery rider</Text>
              {order.orderStatus !== 'DELIVERED' && order.orderStatus !== 'CANCELLED' ? (
                <Button title={driver ? 'Change' : 'Assign'} size="sm" variant="outline" loading={busy === 'driver'} onPress={() => setPickDriver(true)} />
              ) : null}
            </Row>
            {driver ? (
              <Row gap={space.md}>
                <View style={styles.iconBox}>
                  <Truck size={18} color={colors.ink} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{driver.fullName}</Text>
                  <Text variant="caption" color={colors.textSecondary}>
                    {VEHICLE_LABELS[driver.vehicleType] ?? driver.vehicleType} · {driver.vehicleNumber} · {driver.zone}
                  </Text>
                </View>
                {driver.phone ? <IconButton icon={<Phone size={16} color={colors.ink} />} label="Call rider" onPress={() => void Linking.openURL(`tel:${driver.phone}`)} /> : null}
              </Row>
            ) : (
              <Text variant="caption" color={colors.textSecondary}>No rider assigned yet.</Text>
            )}
          </Card>
        </Appear>

        {/* Items + bill */}
        <Appear index={2}>
          <Card style={{ gap: space.md }}>
            <Text variant="heading">Items · {order.items?.length ?? 0}</Text>
            {(order.items ?? []).map((it) => (
              <Row key={it.id} gap={space.md}>
                <View style={styles.thumb}>
                  {it.imageUrlSnapshot ? <Image source={{ uri: imageUrl(it.imageUrlSnapshot) }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="captionStrong" numberOfLines={2}>{it.productNameSnapshot}</Text>
                  <Text variant="caption" color={colors.textTertiary}>
                    {it.variantLabelSnapshot} · <Text variant="caption" color={colors.textTertiary} style={{ fontFamily: fonts.mono }}>{it.skuSnapshot}</Text>
                  </Text>
                  <Text variant="caption" color={colors.textSecondary}>{it.quantity} × {rupees(it.unitPricePaiseSnapshot)}</Text>
                </View>
                <Text variant="captionStrong">{rupees(it.lineTotalPaise)}</Text>
              </Row>
            ))}
            <Divider />
            <View>
              <KV label="MRP total" value={rupees(order.subtotalMrpPaise)} />
              <KV label="Product discount" value={`−${rupees(order.productDiscountPaise)}`} color={colors.success} />
              {order.couponDiscountPaise > 0 ? <KV label={`Coupon ${order.couponCodeSnapshot ?? ''}`} value={`−${rupees(order.couponDiscountPaise)}`} color={colors.success} /> : null}
              <KV label="Delivery fee" value={order.deliveryFeePaise ? rupees(order.deliveryFeePaise) : 'Free'} />
              <Divider style={{ marginVertical: space.xs }} />
              <KV label="Grand total" value={rupees(order.grandTotalPaise)} strong />
            </View>
          </Card>
        </Appear>

        {/* Customer + address + slot */}
        <Appear index={3}>
          <Card style={{ gap: space.md }}>
            <Text variant="heading">Customer & delivery</Text>
            <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
              <View style={styles.iconBox}><User size={18} color={colors.ink} /></View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{order.customerSnapshot?.name}</Text>
                <Text variant="caption" color={colors.textSecondary}>{order.customerSnapshot?.email}</Text>
                {order.customerSnapshot?.phone ? <Text variant="caption" color={colors.textSecondary}>{order.customerSnapshot.phone}</Text> : null}
              </View>
            </Row>
            {addr ? (
              <Row gap={space.md} style={{ alignItems: 'flex-start' }}>
                <View style={styles.iconBox}><MapPin size={18} color={colors.ink} /></View>
                <View style={{ flex: 1 }}>
                  <Text variant="captionStrong">{addr.recipientName}{addr.label ? ` · ${addr.label}` : ''}</Text>
                  <Text variant="caption" color={colors.textSecondary}>
                    {[addr.line1, addr.line2, addr.landmark, `${addr.city}, ${addr.state} ${addr.postalCode}`].filter(Boolean).join(', ')}
                  </Text>
                  {addr.phone ? <Text variant="caption" color={colors.textSecondary}>{addr.phone}</Text> : null}
                </View>
              </Row>
            ) : null}
            <Divider />
            <KV label="Delivery slot" value={order.deliverySlotSnapshot ? `${order.deliverySlotSnapshot.date ? `${shortDay(order.deliverySlotSnapshot.date)} · ` : ''}${order.deliverySlotSnapshot.label}` : '—'} />
            <KV label="Payment" value={`${order.paymentMethod === 'COD' ? 'Cash on delivery' : 'Razorpay'} · ${PAYMENT_STATUS_LABELS[order.paymentStatus] ?? order.paymentStatus}`} />
            {(order.payments ?? []).map((p) => (
              <KV key={p.id} label={`${titleCase(p.provider)} txn`} value={`${p.status}${p.providerPaymentId ? ` · ${p.providerPaymentId}` : ''}`} mono />
            ))}
            {order.customerNote ? (
              <View style={styles.note}>
                <Text variant="micro" color={colors.warning}>CUSTOMER NOTE</Text>
                <Text variant="caption">{order.customerNote}</Text>
              </View>
            ) : null}
          </Card>
        </Appear>

        {/* Timeline */}
        <Appear index={4}>
          <Card style={{ gap: space.md }}>
            <Text variant="heading">Status history</Text>
            {(order.history ?? []).length === 0 ? <Text variant="caption" color={colors.textTertiary}>No history yet.</Text> : null}
            {[...(order.history ?? [])].reverse().map((h, i, arr) => (
              <Row key={h.id} gap={space.md} style={{ alignItems: 'flex-start' }}>
                <View style={{ alignItems: 'center', alignSelf: 'stretch' }}>
                  <View style={[styles.tlDot, i === 0 && { backgroundColor: colors.brand, borderColor: colors.brand }]} />
                  {i < arr.length - 1 ? <View style={styles.tlLine} /> : null}
                </View>
                <View style={{ flex: 1, paddingBottom: space.sm }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text variant="captionStrong">{ORDER_STATUS_LABELS[h.toStatus] ?? h.toStatus}</Text>
                    <Text variant="caption" color={colors.textTertiary}>{dateTime(h.createdAt)}</Text>
                  </Row>
                  {h.note ? <Text variant="caption" color={colors.textSecondary}>{h.note}</Text> : null}
                </View>
              </Row>
            ))}
          </Card>
        </Appear>

        {/* Partial refund */}
        {order.orderStatus !== 'CANCELLED' ? (
          <Appear index={5}>
            <Card style={{ gap: space.md }}>
              <Text variant="heading">Partial refund</Text>
              {isDemo ? (
                <DemoNotice message="Refunds are disabled in the demo. The store owner can refund a damaged, missing or short-weighted item here without cancelling the whole order." />
              ) : (
                <>
                  <Text variant="caption" color={colors.textSecondary}>
                    Refund a damaged, missing or short-weighted item without cancelling the whole order.
                  </Text>
                  <Input label="Item (optional)" value={refund.item} onChangeText={(v) => setRefund((r) => ({ ...r, item: v }))} placeholder="e.g. Tomatoes 1 kg" />
                  <Input label="Amount (₹)" value={refund.amount} onChangeText={(v) => setRefund((r) => ({ ...r, amount: v }))} keyboardType="decimal-pad" placeholder="0.00" />
                  <Input label="Reason" value={refund.reason} onChangeText={(v) => setRefund((r) => ({ ...r, reason: v }))} placeholder="Why is this being refunded?" />
                  <Button title="Record refund" variant="dark" loading={busy === 'refund'} onPress={() => void submitRefund()} />
                </>
              )}
            </Card>
          </Appear>
        ) : null}
      </View>

      <SelectSheet<string>
        visible={pickDriver}
        title="Assign rider"
        subtitle={`${addr?.city ?? ''} · ${order.deliverySlotSnapshot?.label ?? ''}`}
        value={order.assignedDriverId ?? ''}
        onClose={() => setPickDriver(false)}
        onSelect={(v) => void assign(v)}
        options={[
          { value: '', label: 'No rider', hint: 'Unassign this order' },
          ...(drivers.data ?? [])
            .filter((d) => d.isActive)
            .map((d) => ({
              value: d.id,
              label: d.fullName,
              hint: `${d.zone} · ${d.vehicleNumber}`,
              right: <Badge label={DRIVER_STATUS_META[d.status]?.label ?? d.status} tone={DRIVER_STATUS_META[d.status]?.tone ?? 'neutral'} />,
            })),
        ]}
      />

      <ConfirmSheet
        visible={!!confirm}
        title={confirm === 'COD' ? 'Mark cash collected?' : confirm === 'CANCELLED' ? 'Cancel this order?' : 'Mark as delivered?'}
        message={
          confirm === 'COD'
            ? `Confirm the rider handed over ${rupees(order.grandTotalPaise)} in cash for ${order.orderNumber}.`
            : confirm === 'CANCELLED'
              ? 'Stock is returned to inventory and the customer is notified. This cannot be undone.'
              : 'The customer is notified that the order has arrived. This cannot be undone.'
        }
        confirmLabel={confirm === 'COD' ? 'Mark collected' : confirm === 'CANCELLED' ? 'Cancel order' : 'Mark delivered'}
        tone={confirm === 'CANCELLED' ? 'danger' : 'dark'}
        loading={!!busy}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm === 'COD') void collectCod();
          else if (confirm) void updateStatus(confirm);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  cancelled: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', backgroundColor: colors.dangerSoft, padding: space.md, borderRadius: radius.md },
  iconBox: { width: 40, height: 40, borderRadius: 12, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  thumb: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.muted, overflow: 'hidden' },
  note: { backgroundColor: colors.warningSoft, padding: space.md, borderRadius: radius.md, gap: 4 },
  tlDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.borderStrong, backgroundColor: colors.surface, marginTop: 3 },
  tlLine: { width: 2, flex: 1, backgroundColor: colors.border, marginTop: 2 },
});
