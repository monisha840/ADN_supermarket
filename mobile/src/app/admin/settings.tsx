// Store settings + delivery slots. Read-only for the public demo account.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Clock, Plus } from 'lucide-react-native';
import { useAuth } from '../../context/auth';
import { api } from '../../lib/api';
import { rupees } from '../../lib/format';
import { colors, radius, space } from '../../theme/tokens';
import { Badge, Button, Card, Input, PressableScale, Row, Skeleton, Text } from '../../components/ui';
import { Header, IconButton, Screen } from '../../components/ui/screen';
import { Appear, ConfirmSheet, DemoNotice, ErrorState, FieldRow, KV, Sheet, Toggle, num, useAdminAction, useAdminData } from '../../components/admin/kit';
import type { SettingsData } from '../../components/admin/types';

type Slot = SettingsData['deliverySlots'][number];
type SlotForm = { id?: string; label: string; startTime: string; endTime: string; max: string; isActive: boolean };

const toText = (p: number | null | undefined) => (p == null ? '' : String(p / 100));

type SettingsForm = {
  storeName: string;
  supportPhone: string;
  supportEmail: string;
  ownerWhatsappPhone: string;
  deliveryFee: string;
  freeThreshold: string;
  codEnabled: boolean;
  codMax: string;
  lowStock: string;
};

function toForm(s: SettingsData['settings']): SettingsForm {
  return {
    storeName: s.storeName,
    supportPhone: s.supportPhone ?? '',
    supportEmail: s.supportEmail ?? '',
    ownerWhatsappPhone: s.ownerWhatsappPhone ?? '',
    deliveryFee: toText(s.deliveryFeePaise),
    freeThreshold: toText(s.freeDeliveryThresholdPaise),
    codEnabled: s.codEnabled,
    codMax: toText(s.codMaxOrderPaise),
    lowStock: String(s.defaultLowStockThreshold),
  };
}

export default function SettingsScreen() {
  const { isDemo, refreshConfig } = useAuth();
  const run = useAdminAction();
  const { data, setData, loading, error, refresh, refreshing, reload } = useAdminData<SettingsData>('/api/v1/admin/settings');
  const [edited, setForm] = useState<SettingsForm | null>(null);
  // Until the owner edits something, the form mirrors the loaded settings.
  const form = edited ?? (data ? toForm(data.settings) : null);
  const [saving, setSaving] = useState(false);
  const [slot, setSlot] = useState<SlotForm | null>(null);
  const [delSlot, setDelSlot] = useState<Slot | null>(null);

  const ro = isDemo;

  const save = async () => {
    if (!form) return;
    const fee = num(form.deliveryFee);
    const free = num(form.freeThreshold);
    if (form.storeName.trim().length < 2 || !Number.isFinite(fee) || !Number.isFinite(free)) {
      return void run(() => Promise.reject(new Error('Store name, delivery fee and free-delivery threshold are required.')));
    }
    setSaving(true);
    const ok = await run(
      () =>
        api('/api/v1/admin/settings', {
          method: 'PATCH',
          body: {
            storeName: form.storeName.trim(),
            supportPhone: form.supportPhone.trim(),
            supportEmail: form.supportEmail.trim(),
            ownerWhatsappPhone: form.ownerWhatsappPhone.trim(),
            deliveryFeeRupees: fee,
            freeDeliveryThresholdRupees: free,
            codEnabled: form.codEnabled,
            codMaxOrderRupees: Number.isFinite(num(form.codMax)) ? num(form.codMax) : null,
            defaultLowStockThreshold: Math.max(0, Math.floor(Number(form.lowStock) || 0)),
          },
        }),
      'Store settings saved',
    );
    setSaving(false);
    if (ok) {
      setForm(null);
      void refreshConfig();
      void reload();
    }
  };

  const toggleSlot = async (s: Slot) => {
    if (!data) return;
    const snapshot = data;
    setData({ ...data, deliverySlots: data.deliverySlots.map((x) => (x.id === s.id ? { ...x, isActive: !x.isActive } : x)) });
    const ok = await run(() => api(`/api/v1/admin/delivery-slots/${s.id}/toggle`, { method: 'PATCH' }), s.isActive ? 'Slot paused' : 'Slot enabled');
    if (!ok) setData(snapshot);
    else void refreshConfig();
  };

  const saveSlot = async () => {
    if (!slot) return;
    if (slot.label.trim().length < 3 || !/^\d{2}:\d{2}$/.test(slot.startTime) || !/^\d{2}:\d{2}$/.test(slot.endTime)) {
      return void run(() => Promise.reject(new Error('Give the slot a label and times in HH:MM format.')));
    }
    setSaving(true);
    const max = Math.floor(Number(slot.max));
    const ok = await run(
      () =>
        api(slot.id ? `/api/v1/admin/delivery-slots/${slot.id}` : '/api/v1/admin/delivery-slots', {
          method: slot.id ? 'PATCH' : 'POST',
          body: { label: slot.label.trim(), startTime: slot.startTime, endTime: slot.endTime, maxOrdersPerDay: max > 0 ? max : null, isActive: slot.isActive },
        }),
      slot.id ? 'Slot updated' : 'Slot added',
    );
    setSaving(false);
    if (ok) {
      setSlot(null);
      void reload();
      void refreshConfig();
    }
  };

  const removeSlot = async () => {
    if (!delSlot) return;
    setSaving(true);
    const ok = await run(() => api(`/api/v1/admin/delivery-slots/${delSlot.id}`, { method: 'DELETE' }), 'Slot deleted');
    setSaving(false);
    setDelSlot(null);
    if (ok) {
      setSlot(null);
      void reload();
    }
  };

  return (
    <Screen
      onRefresh={refresh}
      refreshing={refreshing}
      header={<Header back title="Store Settings" subtitle={ro ? 'Read-only in the demo' : 'Fees, COD and delivery slots'} />}
      footer={!ro && form ? <Button title="Save settings" variant="dark" size="lg" full loading={saving && !slot} onPress={() => void save()} /> : undefined}
    >
      {loading && !data ? (
        <View style={{ gap: space.md }}>
          <Skeleton height={300} radius={radius.xl} />
          <Skeleton height={200} radius={radius.xl} />
        </View>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : data && form ? (
        <View style={{ gap: space.lg }}>
          {ro ? <DemoNotice message="Store settings and delivery slots are read-only in the demo. The store owner edits them here." /> : null}

          <Appear>
            <Card style={{ gap: space.lg }}>
              <Text variant="heading">Store</Text>
              <Input label="Store name" value={form.storeName} editable={!ro} onChangeText={(v) => setForm({ ...form, storeName: v })} />
              <FieldRow>
                <Input label="Support phone" value={form.supportPhone} editable={!ro} onChangeText={(v) => setForm({ ...form, supportPhone: v })} keyboardType="phone-pad" />
                <Input label="Owner WhatsApp" value={ro ? (form.ownerWhatsappPhone ? '••••••••' : '') : form.ownerWhatsappPhone} editable={!ro} onChangeText={(v) => setForm({ ...form, ownerWhatsappPhone: v })} keyboardType="phone-pad" placeholder="Not set" />
              </FieldRow>
              <Input label="Support email" value={form.supportEmail} editable={!ro} onChangeText={(v) => setForm({ ...form, supportEmail: v })} keyboardType="email-address" autoCapitalize="none" />
            </Card>
          </Appear>

          <Appear index={1}>
            <Card style={{ gap: space.lg }}>
              <Text variant="heading">Delivery & payments</Text>
              <FieldRow>
                <Input label="Delivery fee (₹)" value={form.deliveryFee} editable={!ro} onChangeText={(v) => setForm({ ...form, deliveryFee: v })} keyboardType="decimal-pad" />
                <Input label="Free delivery above (₹)" value={form.freeThreshold} editable={!ro} onChangeText={(v) => setForm({ ...form, freeThreshold: v })} keyboardType="decimal-pad" />
              </FieldRow>
              <Row style={{ justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">Cash on delivery</Text>
                  <Text variant="caption" color={colors.textSecondary}>Let customers pay the rider</Text>
                </View>
                <Toggle value={form.codEnabled} disabled={ro} onValueChange={(v) => setForm({ ...form, codEnabled: v })} label="Cash on delivery" />
              </Row>
              <FieldRow>
                <Input label="COD limit (₹)" value={form.codMax} editable={!ro && form.codEnabled} onChangeText={(v) => setForm({ ...form, codMax: v })} keyboardType="decimal-pad" placeholder="No limit" />
                <Input label="Low-stock default" value={form.lowStock} editable={!ro} onChangeText={(v) => setForm({ ...form, lowStock: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
              </FieldRow>
              <Text variant="caption" color={colors.textTertiary}>
                Customers pay {rupees(data.settings.deliveryFeePaise)} delivery below {rupees(data.settings.freeDeliveryThresholdPaise)}.
              </Text>
            </Card>
          </Appear>

          <Appear index={2}>
            <Card style={{ gap: space.sm }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text variant="heading">Delivery slots</Text>
                {!ro ? <IconButton icon={<Plus size={18} color={colors.ink} />} label="Add slot" onPress={() => setSlot({ label: '', startTime: '18:00', endTime: '21:00', max: '25', isActive: true })} /> : null}
              </Row>
              {[...data.deliverySlots]
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((s) => {
                  const body = (
                    <>
                    <View style={styles.clock}>
                      <Clock size={16} color={colors.ink} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text variant="captionStrong" numberOfLines={1}>{s.label}</Text>
                      <Text variant="caption" color={colors.textTertiary}>
                        {s.startTime}–{s.endTime} · {s.maxOrdersPerDay ? `${s.maxOrdersPerDay} orders/day` : 'no cap'}
                      </Text>
                    </View>
                    {ro ? <Badge label={s.isActive ? 'Active' : 'Paused'} tone={s.isActive ? 'success' : 'neutral'} /> : <Toggle value={s.isActive} onValueChange={() => void toggleSlot(s)} label={`Slot ${s.label}`} />}
                    </>
                  );
                  return ro ? (
                    <View key={s.id} style={styles.slot}>{body}</View>
                  ) : (
                    <PressableScale
                      key={s.id}
                      onPress={() => setSlot({ id: s.id, label: s.label, startTime: s.startTime, endTime: s.endTime, max: s.maxOrdersPerDay ? String(s.maxOrdersPerDay) : '', isActive: s.isActive })}
                      scaleTo={0.985}
                      style={styles.slot}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit delivery slot ${s.label}`}
                    >
                      {body}
                    </PressableScale>
                  );
                })}
            </Card>
          </Appear>

          <Appear index={3}>
            <Card style={{ gap: 2 }}>
              <Text variant="heading" style={{ marginBottom: space.xs }}>Integrations</Text>
              <KV label="Razorpay" value={data.integrations.razorpayConfigured ? `Configured · ${data.integrations.razorpayMode}` : 'Not configured'} color={data.integrations.razorpayConfigured ? colors.success : colors.textSecondary} />
              <KV label="WhatsApp" value={`${data.integrations.whatsappMode}${data.integrations.whatsappLiveConfigured ? ' · live' : ' · mock'}`} />
              <KV label="Image storage" value={data.integrations.storageMode} />
            </Card>
          </Appear>
        </View>
      ) : null}

      <Sheet
        visible={!!slot}
        onClose={() => setSlot(null)}
        title={slot?.id ? 'Edit slot' : 'New delivery slot'}
        footer={<Button title={slot?.id ? 'Save slot' : 'Add slot'} variant="dark" size="lg" full loading={saving && !!slot} onPress={() => void saveSlot()} />}
      >
        {slot ? (
          <>
            <Input label="Label" value={slot.label} onChangeText={(v) => setSlot({ ...slot, label: v })} placeholder="Evening · 6:00 PM – 9:00 PM" />
            <FieldRow>
              <Input label="Starts (HH:MM)" value={slot.startTime} onChangeText={(v) => setSlot({ ...slot, startTime: v })} keyboardType="numbers-and-punctuation" maxLength={5} />
              <Input label="Ends (HH:MM)" value={slot.endTime} onChangeText={(v) => setSlot({ ...slot, endTime: v })} keyboardType="numbers-and-punctuation" maxLength={5} />
            </FieldRow>
            <Input label="Max orders per day" value={slot.max} onChangeText={(v) => setSlot({ ...slot, max: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" placeholder="No cap" />
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="bodyStrong">Active</Text>
              <Toggle value={slot.isActive} onValueChange={(v) => setSlot({ ...slot, isActive: v })} label="Slot active" />
            </Row>
            {slot.id ? <Button title="Delete slot" variant="ghost" onPress={() => setDelSlot(data?.deliverySlots.find((s) => s.id === slot.id) ?? null)} style={{ alignSelf: 'center' }} /> : null}
          </>
        ) : null}
      </Sheet>

      <ConfirmSheet
        visible={!!delSlot}
        title="Delete slot?"
        message={delSlot ? `“${delSlot.label}” will no longer be offered at checkout.` : undefined}
        confirmLabel="Delete"
        tone="danger"
        loading={saving}
        onCancel={() => setDelSlot(null)}
        onConfirm={() => void removeSlot()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  slot: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  clock: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
});
