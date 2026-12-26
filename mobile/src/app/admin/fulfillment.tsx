// Fulfillment queue & live SLA: picker checklist, rider assignment and next-step actions.
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { AlertTriangle, CheckCircle2, Circle, PackageCheck, StickyNote, Truck } from 'lucide-react-native';
import { api } from '../../lib/api';
import { rupees } from '../../lib/format';
import { ORDER_STATUS_LABELS, type OrderStatus } from '../../shared/constants';
import { colors, fonts, radius, space } from '../../theme/tokens';
import { Badge, Button, Card, EmptyState, PressableScale, Row, Text, haptic } from '../../components/ui';
import { Header, Screen } from '../../components/ui/screen';
import { Appear, ErrorState, FilterChips, LoadingCards, ProgressBar, SelectSheet, StatStrip, useAdminAction, useAdminData } from '../../components/admin/kit';
import { DRIVER_STATUS_META, go, shortDay } from '../../components/admin/nav';
import type { Fulfillment, QueueItem } from '../../components/admin/types';

const NEXT_STEP: Partial<Record<OrderStatus, { status: OrderStatus; label: string }>> = {
  PLACED: { status: 'CONFIRMED', label: 'Start picking' },
  CONFIRMED: { status: 'PACKED', label: 'Mark packed' },
  PACKED: { status: 'OUT_FOR_DELIVERY', label: 'Dispatch rider' },
  OUT_FOR_DELIVERY: { status: 'DELIVERED', label: 'Mark delivered' },
};

type Filter = 'ALL' | 'LATE' | 'PLACED' | 'CONFIRMED' | 'PACKED' | 'OUT_FOR_DELIVERY';

function sla(o: QueueItem): { label: string; tone: 'danger' | 'warning' | 'neutral' | 'success' } {
  if (o.slaState === 'SCHEDULED') return { label: `Scheduled · ${o.slotDate ? shortDay(o.slotDate) : 'later'}`, tone: 'neutral' };
  if (o.slaState === 'BREACHED') return { label: `SLA breached · ${o.ageMinutes}m`, tone: 'danger' };
  if (o.slaState === 'AT_RISK') return { label: `At risk · ${o.ageMinutes}m`, tone: 'warning' };
  return { label: `On time · ${o.ageMinutes}m`, tone: 'success' };
}

function QueueCard({
  o,
  index,
  picked,
  onTogglePick,
  onAdvance,
  onAssign,
  busy,
}: {
  o: QueueItem;
  index: number;
  picked: Record<string, boolean>;
  onTogglePick: (id: string) => void;
  onAdvance: () => void;
  onAssign: () => void;
  busy: boolean;
}) {
  const next = NEXT_STEP[o.orderStatus];
  const s = sla(o);
  const pickedCount = o.items.filter((it) => picked[it.id]).length;
  const showChecklist = o.orderStatus === 'PLACED' || o.orderStatus === 'CONFIRMED';
  const allPicked = pickedCount === o.items.length;
  return (
    <Appear index={index}>
      <Card style={[styles.card, o.slaState === 'BREACHED' && { borderColor: '#FCA5A5' }]} padded={false}>
        <PressableScale onPress={() => go(`/admin/orders/${o.id}`)} scaleTo={0.99} style={{ padding: space.lg, gap: space.sm }} accessibilityRole="button" accessibilityLabel={`Open order ${o.orderNumber}`}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text variant="bodyStrong" style={{ fontFamily: fonts.mono, fontWeight: '700' }}>{o.orderNumber}</Text>
            <Text variant="bodyStrong">{rupees(o.grandTotalPaise)}</Text>
          </Row>
          <Row style={{ flexWrap: 'wrap' }} gap={6}>
            <Badge label={s.label} tone={s.tone} />
            <Badge label={ORDER_STATUS_LABELS[o.orderStatus]} tone={o.orderStatus === 'OUT_FOR_DELIVERY' ? 'success' : 'info'} />
            <Badge label={o.paymentMethod} tone={o.paymentMethod === 'COD' ? 'warning' : 'neutral'} />
          </Row>
          <Text variant="caption" color={colors.textSecondary}>
            <Text variant="captionStrong">{o.customerName}</Text> · {o.city} · {o.deliverySlot}
          </Text>
          {o.customerNote ? (
            <View style={styles.note}>
              <StickyNote size={14} color={colors.warning} />
              <Text variant="caption" style={{ flex: 1 }}>{o.customerNote}</Text>
            </View>
          ) : null}
        </PressableScale>

        {showChecklist ? (
          <View style={styles.checklist}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="micro" color={colors.textSecondary}>PICK LIST · BY BIN</Text>
              <Text variant="captionStrong" color={allPicked ? colors.success : colors.textSecondary}>
                {pickedCount}/{o.items.length} picked
              </Text>
            </Row>
            <ProgressBar value={pickedCount / (o.items.length || 1)} color={colors.success} height={4} />
            {[...o.items]
              .sort((a, b) => (a.binLocation ?? '').localeCompare(b.binLocation ?? ''))
              .map((it) => {
                const on = !!picked[it.id];
                return (
                  <PressableScale
                    key={it.id}
                    onPress={() => onTogglePick(it.id)}
                    hapticOnPress={false}
                    scaleTo={0.98}
                    style={[styles.pickRow, on && { backgroundColor: colors.successSoft }]}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={`${it.productName}, quantity ${it.quantity}`}
                  >
                    {on ? <CheckCircle2 size={20} color={colors.success} /> : <Circle size={20} color={colors.borderStrong} />}
                    <View style={{ flex: 1 }}>
                      <Text variant="captionStrong" numberOfLines={1} color={on ? colors.textSecondary : colors.ink} style={on && { textDecorationLine: 'line-through' }}>
                        {it.productName}
                      </Text>
                      <Text variant="caption" color={colors.textTertiary} numberOfLines={1}>
                        {it.variantLabel}
                        {it.stockQty !== null && it.stockQty < it.quantity ? ' · short stock' : ''}
                      </Text>
                    </View>
                    <View style={styles.bin}>
                      <Text variant="micro" color={colors.brand} style={{ fontFamily: fonts.mono }}>{it.binLocation || 'A1-01'}</Text>
                    </View>
                    <Text variant="bodyStrong" style={{ minWidth: 30, textAlign: 'right' }}>×{it.quantity}</Text>
                  </PressableScale>
                );
              })}
          </View>
        ) : (
          <View style={[styles.checklist, { gap: 4 }]}>
            <Text variant="caption" color={colors.textSecondary} numberOfLines={2}>
              {o.items.map((it) => `${it.quantity}× ${it.productName}`).join(' · ')}
            </Text>
          </View>
        )}

        <Row style={styles.actions}>
          <PressableScale onPress={onAssign} disabled={busy} style={styles.rider} accessibilityRole="button" accessibilityLabel="Assign rider">
            <Truck size={16} color={o.assignedDriver ? colors.ink : colors.textTertiary} />
            <Text variant="captionStrong" numberOfLines={1} color={o.assignedDriver ? colors.ink : colors.textSecondary} style={{ flex: 1 }}>
              {o.assignedDriver ? o.assignedDriver.fullName : 'Assign rider'}
            </Text>
          </PressableScale>
          {next ? <Button title={next.label} size="sm" variant={next.status === 'CONFIRMED' ? 'primary' : 'dark'} loading={busy} onPress={onAdvance} style={{ flex: 1 }} /> : null}
        </Row>
      </Card>
    </Appear>
  );
}

export default function FulfillmentScreen() {
  const insets = useSafeAreaInsets();
  const { data, setData, loading, error, refresh, refreshing, reload } = useAdminData<Fulfillment>('/api/v1/admin/fulfillment');
  const run = useAdminAction();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [assignFor, setAssignFor] = useState<QueueItem | null>(null);

  const list = useMemo(() => {
    const q = data?.queue ?? [];
    if (filter === 'ALL') return q;
    if (filter === 'LATE') return q.filter((o) => o.slaState === 'BREACHED' || o.slaState === 'AT_RISK');
    return q.filter((o) => o.orderStatus === filter);
  }, [data, filter]);

  const advance = async (o: QueueItem) => {
    const next = NEXT_STEP[o.orderStatus];
    if (!next || !data) return;
    const snapshot = data;
    setBusyId(o.id);
    // Optimistic: move the card to its next stage (delivered orders leave the queue).
    setData({
      ...data,
      queue:
        next.status === 'DELIVERED'
          ? data.queue.filter((x) => x.id !== o.id)
          : data.queue.map((x) => (x.id === o.id ? { ...x, orderStatus: next.status } : x)),
    });
    const ok = await run(
      () => api(`/api/v1/admin/orders/${o.id}/status`, { method: 'PATCH', body: { status: next.status, note: 'Updated via Dark-Store Fulfillment Board' } }),
      `${o.orderNumber} → ${ORDER_STATUS_LABELS[next.status]}`,
    );
    if (!ok) setData(snapshot);
    setBusyId(null);
    void reload();
  };

  const assign = async (o: QueueItem, driverId: string) => {
    if (!data) return;
    const snapshot = data;
    const d = data.drivers.find((x) => x.id === driverId) ?? null;
    setBusyId(o.id);
    setData({
      ...data,
      queue: data.queue.map((x) =>
        x.id === o.id ? { ...x, assignedDriverId: d?.id ?? null, assignedDriver: d ? { id: d.id, fullName: d.fullName, vehicleNumber: d.vehicleNumber } : null } : x,
      ),
    });
    const ok = await run(
      () => api(`/api/v1/admin/orders/${o.id}/assign-driver`, { method: 'PATCH', body: { driverId: driverId || null } }),
      d ? `${d.fullName} assigned` : 'Rider unassigned',
    );
    if (!ok) setData(snapshot);
    setBusyId(null);
    void reload();
  };

  const c = data?.counts;

  return (
    <Screen scroll={false} header={<Header back title="Fulfillment & SLA" subtitle="Live queue sorted by SLA priority" />}>
      {loading && !data ? (
        <View style={{ padding: space.lg }}>
          <LoadingCards count={3} />
        </View>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(o) => o.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: 0, paddingBottom: insets.bottom + space.huge, gap: space.md }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.ink} colors={[colors.ink]} />}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={{ gap: space.md, marginBottom: space.xs }}>
              <StatStrip
                items={[
                  { label: 'New / placed', value: c?.placed ?? 0 },
                  { label: 'Picking now', value: c?.confirmed ?? 0, color: colors.warning },
                  { label: 'Packed & ready', value: c?.packed ?? 0 },
                  { label: 'Out for delivery', value: c?.outForDelivery ?? 0, color: colors.success },
                  { label: 'SLA watch / late', value: c?.atRiskOrBreached ?? 0, color: (c?.atRiskOrBreached ?? 0) > 0 ? colors.danger : colors.success },
                ]}
              />
              <FilterChips<Filter>
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'ALL', label: 'All', count: data?.queue.length },
                  { value: 'LATE', label: 'Late & at risk', count: c?.atRiskOrBreached },
                  { value: 'PLACED', label: 'Placed', count: c?.placed },
                  { value: 'CONFIRMED', label: 'Picking', count: c?.confirmed },
                  { value: 'PACKED', label: 'Packed', count: c?.packed },
                  { value: 'OUT_FOR_DELIVERY', label: 'Out', count: c?.outForDelivery },
                ]}
              />
              {filter === 'ALL' && (c?.atRiskOrBreached ?? 0) > 0 ? (
                <Row style={styles.alert}>
                  <AlertTriangle size={16} color={colors.danger} />
                  <Text variant="captionStrong" color={colors.danger} style={{ flex: 1 }}>
                    {c?.atRiskOrBreached} orders need attention to meet their delivery promise
                  </Text>
                </Row>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <EmptyState
              icon={<PackageCheck size={26} color={colors.success} />}
              title={filter === 'ALL' ? 'All active orders fulfilled' : 'Nothing here'}
              message="New storefront orders appear here automatically, sorted by SLA priority."
            />
          }
          renderItem={({ item, index }) => (
            <Animated.View layout={LinearTransition.springify().damping(20)}>
              <QueueCard
                o={item}
                index={index}
                picked={picked}
                busy={busyId === item.id}
                onTogglePick={(id) => {
                  haptic.select();
                  setPicked((p) => ({ ...p, [id]: !p[id] }));
                }}
                onAdvance={() => void advance(item)}
                onAssign={() => setAssignFor(item)}
              />
            </Animated.View>
          )}
        />
      )}

      <SelectSheet<string>
        visible={!!assignFor}
        title="Assign rider"
        subtitle={assignFor ? `${assignFor.orderNumber} · ${assignFor.city}` : undefined}
        value={assignFor?.assignedDriverId ?? ''}
        onClose={() => setAssignFor(null)}
        onSelect={(id) => {
          if (assignFor) void assign(assignFor, id);
        }}
        options={[
          { value: '', label: 'No rider', hint: 'Unassign this order' },
          ...(data?.drivers ?? [])
            .filter((d) => d.isActive)
            .map((d) => ({
              value: d.id,
              label: d.fullName,
              hint: `${d.zone} · ${d.vehicleNumber}`,
              right: <Badge label={DRIVER_STATUS_META[d.status]?.label ?? d.status} tone={DRIVER_STATUS_META[d.status]?.tone ?? 'neutral'} />,
            })),
        ]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  note: { flexDirection: 'row', gap: 6, alignItems: 'flex-start', backgroundColor: colors.warningSoft, borderRadius: radius.sm, padding: space.sm },
  checklist: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: '#FCFCFA' },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 8, paddingHorizontal: space.sm, borderRadius: radius.sm },
  bin: { backgroundColor: colors.ink, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3 },
  actions: { padding: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: space.sm },
  rider: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 36,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  alert: { backgroundColor: colors.dangerSoft, padding: space.md, borderRadius: radius.md },
});
