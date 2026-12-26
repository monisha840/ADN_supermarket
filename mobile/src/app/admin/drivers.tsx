// Drivers & fleet: status board, quick status change, add/edit, activate/deactivate.
import React, { useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Bike, Phone, Plus, Star, Truck, Zap } from 'lucide-react-native';
import { useAuth } from '../../context/auth';
import { api } from '../../lib/api';
import { colors, fonts, radius, space } from '../../theme/tokens';
import { Badge, Button, Card, Divider, EmptyState, Input, PressableScale, Row, Text } from '../../components/ui';
import { Header, IconButton, Screen } from '../../components/ui/screen';
import { Appear, Avatar, ConfirmSheet, ErrorState, FieldRow, FilterChips, LoadingCards, Segmented, SelectSheet, Sheet, StatStrip, Toggle, useAdminAction, useAdminData } from '../../components/admin/kit';
import { DRIVER_STATUS_META, VEHICLE_LABELS } from '../../components/admin/nav';
import type { Driver, DriverStatus, VehicleType } from '../../components/admin/types';

type FormState = { id?: string; fullName: string; phone: string; email: string; vehicleType: VehicleType; vehicleNumber: string; zone: string; status: DriverStatus };
const blank: FormState = { fullName: '', phone: '', email: '', vehicleType: 'EV_SCOOTER', vehicleNumber: '', zone: '', status: 'AVAILABLE' };

function VehicleIcon({ type }: { type: string }) {
  if (type === 'VAN') return <Truck size={14} color={colors.textSecondary} />;
  if (type === 'BIKE') return <Bike size={14} color={colors.textSecondary} />;
  return <Zap size={14} color={colors.textSecondary} />;
}

export default function DriversScreen() {
  const { isDemo } = useAuth();
  const run = useAdminAction();
  const { data, setData, loading, error, refresh, refreshing, reload } = useAdminData<Driver[]>('/api/v1/admin/drivers');
  const [filter, setFilter] = useState<'ALL' | DriverStatus>('ALL');
  const [statusFor, setStatusFor] = useState<Driver | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<Driver | null>(null);

  const rows = useMemo(() => (data ?? []).filter((d) => filter === 'ALL' || d.status === filter), [data, filter]);
  const count = (s: DriverStatus) => (data ?? []).filter((d) => d.isActive && d.status === s).length;

  const patch = async (d: Driver, body: Partial<Driver>, msg: string) => {
    if (!data) return;
    const snapshot = data;
    setData(data.map((x) => (x.id === d.id ? { ...x, ...body } : x)));
    const ok = await run(() => api(`/api/v1/admin/drivers/${d.id}`, { method: 'PATCH', body }), msg);
    if (!ok) setData(snapshot);
  };

  const save = async () => {
    if (!form) return;
    if (form.fullName.trim().length < 2 || form.phone.trim().length < 7 || form.vehicleNumber.trim().length < 3) {
      return void run(() => Promise.reject(new Error('Name, phone and vehicle number are required.')));
    }
    setBusy(true);
    const body = {
      fullName: form.fullName.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      vehicleType: form.vehicleType,
      vehicleNumber: form.vehicleNumber.trim().toUpperCase(),
      zone: form.zone.trim() || 'Central Zone',
      status: form.status,
    };
    const ok = await run(
      () => api(form.id ? `/api/v1/admin/drivers/${form.id}` : '/api/v1/admin/drivers', { method: form.id ? 'PATCH' : 'POST', body }),
      form.id ? 'Driver updated' : `${body.fullName} added to the fleet`,
    );
    setBusy(false);
    if (ok) {
      setForm(null);
      void reload();
    }
  };

  const remove = async () => {
    if (!del) return;
    setBusy(true);
    const ok = await run(() => api(`/api/v1/admin/drivers/${del.id}`, { method: 'DELETE' }), `${del.fullName} removed`);
    setBusy(false);
    setDel(null);
    if (ok) {
      setForm(null);
      void reload();
    }
  };

  return (
    <Screen
      onRefresh={refresh}
      refreshing={refreshing}
      header={<Header back title="Drivers & Fleet" subtitle={data ? `${data.length} riders` : undefined} right={<IconButton icon={<Plus size={20} color={colors.ink} />} label="Add driver" onPress={() => setForm({ ...blank })} />} />}
    >
      <View style={{ gap: space.md }}>
        <StatStrip
          items={[
            { label: 'Available', value: count('AVAILABLE'), color: colors.success },
            { label: 'On delivery', value: count('ON_DELIVERY'), color: colors.info },
            { label: 'Off duty', value: count('OFF_DUTY') },
            { label: 'Deliveries done', value: (data ?? []).reduce((s, d) => s + d.completedDeliveries, 0) },
          ]}
        />
        <FilterChips
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'ALL', label: 'All', count: data?.length },
            { value: 'AVAILABLE', label: 'Available' },
            { value: 'ON_DELIVERY', label: 'On delivery' },
            { value: 'OFF_DUTY', label: 'Off duty' },
          ]}
        />
        {loading && !data ? (
          <LoadingCards count={4} />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : rows.length === 0 ? (
          <EmptyState icon={<Truck size={26} color={colors.ink} />} title="No riders here" action={<Button title="Add driver" variant="dark" size="sm" onPress={() => setForm({ ...blank })} />} />
        ) : (
          rows.map((d, i) => {
            const meta = DRIVER_STATUS_META[d.status] ?? DRIVER_STATUS_META.OFF_DUTY;
            return (
              <Appear key={d.id} index={i}>
                <Card style={{ gap: space.md, opacity: d.isActive ? 1 : 0.6 }}>
                  <PressableScale
                    onPress={() => setForm({ id: d.id, fullName: d.fullName, phone: d.phone, email: d.email ?? '', vehicleType: d.vehicleType, vehicleNumber: d.vehicleNumber, zone: d.zone, status: d.status })}
                    scaleTo={0.985}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${d.fullName}`}
                  >
                    <View>
                      <Avatar name={d.fullName} size={46} />
                      <View style={[styles.presence, { backgroundColor: d.isActive ? meta.color : colors.borderStrong }]} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="bodyStrong" numberOfLines={1}>{d.fullName}</Text>
                      <Row gap={4}>
                        <VehicleIcon type={d.vehicleType} />
                        <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>
                          {VEHICLE_LABELS[d.vehicleType] ?? d.vehicleType} · <Text variant="caption" color={colors.textSecondary} style={{ fontFamily: fonts.mono }}>{d.vehicleNumber}</Text>
                        </Text>
                      </Row>
                      <Text variant="caption" color={colors.textTertiary} numberOfLines={1}>{d.zone} · {d.completedDeliveries} trips</Text>
                    </View>
                    <IconButton icon={<Phone size={16} color={colors.ink} />} label={`Call ${d.fullName}`} onPress={() => void Linking.openURL(`tel:${d.phone}`)} />
                  </PressableScale>
                  <Divider />
                  <Row style={{ justifyContent: 'space-between' }}>
                    <PressableScale onPress={() => setStatusFor(d)} disabled={!d.isActive} style={styles.statusBtn} accessibilityRole="button" accessibilityLabel={`Change status, currently ${meta.label}`}>
                      <View style={[styles.dot, { backgroundColor: meta.color }]} />
                      <Text variant="captionStrong">{meta.label}</Text>
                    </PressableScale>
                    <Row gap={space.md}>
                      <Row gap={3}>
                        <Star size={13} color={colors.brandPressed} fill={colors.brand} />
                        <Text variant="captionStrong">{(d.ratingTenths / 10).toFixed(1)}</Text>
                      </Row>
                      {d.activeOrderCount ? <Badge label={`${d.activeOrderCount} active`} tone="info" /> : null}
                      <Toggle value={d.isActive} onValueChange={(v) => void patch(d, { isActive: v }, v ? `${d.fullName} activated` : `${d.fullName} deactivated`)} label={d.isActive ? 'Deactivate driver' : 'Activate driver'} />
                    </Row>
                  </Row>
                </Card>
              </Appear>
            );
          })
        )}
      </View>

      <SelectSheet<DriverStatus>
        visible={!!statusFor}
        title="Rider status"
        subtitle={statusFor?.fullName}
        value={statusFor?.status}
        onClose={() => setStatusFor(null)}
        onSelect={(s) => {
          if (statusFor) void patch(statusFor, { status: s }, `${statusFor.fullName} marked ${DRIVER_STATUS_META[s].label.toLowerCase()}`);
        }}
        options={(['AVAILABLE', 'ON_DELIVERY', 'OFF_DUTY'] as DriverStatus[]).map((s) => ({
          value: s,
          label: DRIVER_STATUS_META[s].label,
          hint: s === 'AVAILABLE' ? 'Ready for the next order' : s === 'ON_DELIVERY' ? 'Out on a delivery run' : 'Not taking orders',
        }))}
      />

      <Sheet
        visible={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit driver' : 'Add driver'}
        footer={<Button title={form?.id ? 'Save changes' : 'Add to fleet'} variant="dark" size="lg" full loading={busy} onPress={() => void save()} />}
      >
        {form ? (
          <>
            <Input label="Full name" value={form.fullName} onChangeText={(v) => setForm({ ...form, fullName: v })} />
            <FieldRow>
              <Input label="Phone" value={form.phone} onChangeText={(v) => setForm({ ...form, phone: v })} keyboardType="phone-pad" />
              <Input label="Vehicle number" value={form.vehicleNumber} onChangeText={(v) => setForm({ ...form, vehicleNumber: v.toUpperCase() })} autoCapitalize="characters" placeholder="KA-01-AB-1234" />
            </FieldRow>
            <Input label="Email" value={form.email} onChangeText={(v) => setForm({ ...form, email: v })} keyboardType="email-address" autoCapitalize="none" placeholder="Optional" />
            <Input label="Zone" value={form.zone} onChangeText={(v) => setForm({ ...form, zone: v })} placeholder="Indiranagar & Domlur" />
            <View style={{ gap: 6 }}>
              <Text variant="captionStrong" color={colors.textSecondary}>Vehicle</Text>
              <Segmented<VehicleType> value={form.vehicleType} onChange={(v) => setForm({ ...form, vehicleType: v })} options={[{ value: 'EV_SCOOTER', label: 'EV scooter' }, { value: 'BIKE', label: 'Bike' }, { value: 'VAN', label: 'Van' }]} />
            </View>
            <View style={{ gap: 6 }}>
              <Text variant="captionStrong" color={colors.textSecondary}>Status</Text>
              <Segmented<DriverStatus> value={form.status} onChange={(v) => setForm({ ...form, status: v })} options={[{ value: 'AVAILABLE', label: 'Available' }, { value: 'ON_DELIVERY', label: 'Riding' }, { value: 'OFF_DUTY', label: 'Off duty' }]} />
            </View>
            {form.id && !isDemo ? (
              <Button title="Remove driver" variant="ghost" onPress={() => setDel(data?.find((d) => d.id === form.id) ?? null)} style={{ alignSelf: 'center' }} />
            ) : null}
          </>
        ) : null}
      </Sheet>

      <ConfirmSheet
        visible={!!del}
        title="Remove driver?"
        message={del ? `${del.fullName} will be removed from the fleet. Past deliveries stay on their orders.` : undefined}
        confirmLabel="Remove"
        tone="danger"
        loading={busy}
        onCancel={() => setDel(null)}
        onConfirm={() => void remove()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  presence: { position: 'absolute', right: 0, bottom: 0, width: 13, height: 13, borderRadius: 7, borderWidth: 2, borderColor: colors.surface },
  statusBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, height: 32, borderRadius: radius.pill, backgroundColor: colors.muted },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
