// Coupons: usage overview, activate/deactivate, create.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Plus, Tag } from 'lucide-react-native';
import { api } from '../../lib/api';
import { dateOnly, rupees } from '../../lib/format';
import { colors, fonts, radius, space } from '../../theme/tokens';
import { Badge, Button, EmptyState, Input, Row, Text } from '../../components/ui';
import { Header, IconButton, Screen } from '../../components/ui/screen';
import { Appear, ErrorState, FieldRow, LoadingCards, ProgressBar, Segmented, Sheet, StatStrip, Toggle, num, useAdminAction, useAdminData } from '../../components/admin/kit';
import type { Coupon } from '../../components/admin/types';

const today = () => new Date().toISOString().slice(0, 10);
const blank = { code: '', title: '', description: '', discountType: 'PERCENTAGE' as 'PERCENTAGE' | 'FIXED', value: '10', maxDiscount: '', minOrder: '0', limitTotal: '', limitUser: '1', startsAt: today(), expiresAt: '' };

function couponValue(c: Coupon) {
  return c.discountType === 'PERCENTAGE' ? `${c.discountValue}% off` : `${rupees(c.discountValue)} off`;
}

export default function CouponsScreen() {
  const run = useAdminAction();
  const { data, setData, loading, error, refresh, refreshing, reload } = useAdminData<Coupon[]>('/api/v1/admin/coupons');
  const [form, setForm] = useState<typeof blank | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = async (c: Coupon) => {
    if (!data) return;
    const snapshot = data;
    setData(data.map((x) => (x.id === c.id ? { ...x, isActive: !x.isActive } : x)));
    const ok = await run(() => api(`/api/v1/admin/coupons/${c.id}/toggle`, { method: 'PATCH' }), c.isActive ? `${c.code} paused` : `${c.code} is live`);
    if (!ok) setData(snapshot);
  };

  const save = async () => {
    if (!form) return;
    const value = num(form.value);
    if (form.code.trim().length < 2 || form.title.trim().length < 2) return void run(() => Promise.reject(new Error('Code and title are required.')));
    if (!(value > 0)) return void run(() => Promise.reject(new Error('Discount value must be greater than 0.')));
    if (form.discountType === 'PERCENTAGE' && value > 100) return void run(() => Promise.reject(new Error('A percentage discount cannot exceed 100%.')));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.startsAt) || (form.expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(form.expiresAt))) {
      return void run(() => Promise.reject(new Error('Dates must look like 2026-12-31.')));
    }
    const optional = (v: string) => (Number.isFinite(num(v)) && num(v) > 0 ? num(v) : null);
    setBusy(true);
    const ok = await run(
      () =>
        api('/api/v1/admin/coupons', {
          method: 'POST',
          body: {
            code: form.code.trim().toUpperCase(),
            title: form.title.trim(),
            description: form.description.trim(),
            discountType: form.discountType,
            discountValue: value,
            maxDiscountRupees: form.discountType === 'PERCENTAGE' ? optional(form.maxDiscount) : null,
            minOrderRupees: Number.isFinite(num(form.minOrder)) ? num(form.minOrder) : 0,
            usageLimitTotal: optional(form.limitTotal),
            usageLimitPerUser: optional(form.limitUser),
            startsAt: new Date(`${form.startsAt}T00:00:00`).toISOString(),
            expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59`).toISOString() : null,
            isActive: true,
          },
        }),
      'Coupon created',
    );
    setBusy(false);
    if (ok) {
      setForm(null);
      void reload();
    }
  };

  const live = (data ?? []).filter((c) => c.isActive).length;
  const uses = (data ?? []).reduce((s, c) => s + c.usedCount, 0);

  return (
    <Screen
      onRefresh={refresh}
      refreshing={refreshing}
      header={<Header back title="Coupons" subtitle="Offers customers can apply at checkout" right={<IconButton icon={<Plus size={20} color={colors.ink} />} label="New coupon" onPress={() => setForm({ ...blank, startsAt: today() })} />} />}
    >
      <View style={{ gap: space.md }}>
        <StatStrip items={[{ label: 'Live coupons', value: live, color: colors.success }, { label: 'Total redemptions', value: uses }, { label: 'All coupons', value: data?.length ?? 0 }]} />
        {loading && !data ? (
          <LoadingCards count={4} />
        ) : error && !data ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : (data ?? []).length === 0 ? (
          <EmptyState icon={<Tag size={26} color={colors.ink} />} title="No coupons yet" action={<Button title="Create coupon" variant="dark" size="sm" onPress={() => setForm({ ...blank })} />} />
        ) : (
          (data ?? []).map((c, i) => {
            const expired = !!c.expiresAt && new Date(c.expiresAt) < new Date();
            return (
              <Appear key={c.id} index={i}>
                <View style={[styles.ticket, !c.isActive && { opacity: 0.65 }]}>
                  <View style={[styles.stub, { backgroundColor: c.isActive && !expired ? colors.brand : colors.muted }]}>
                    <Text variant="heading" center>{c.discountType === 'PERCENTAGE' ? `${c.discountValue}%` : `₹${c.discountValue / 100}`}</Text>
                    <Text variant="micro" color={colors.inkSoft}>OFF</Text>
                  </View>
                  <View style={styles.notchTop} />
                  <View style={styles.notchBottom} />
                  <View style={{ flex: 1, padding: space.lg, gap: 6 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text variant="bodyStrong" style={{ fontFamily: fonts.mono, letterSpacing: 1 }}>{c.code}</Text>
                      <Toggle value={c.isActive} onValueChange={() => void toggle(c)} label={c.isActive ? `Pause ${c.code}` : `Activate ${c.code}`} />
                    </Row>
                    <Text variant="caption" color={colors.textSecondary} numberOfLines={2}>{c.title}</Text>
                    <Row gap={6} style={{ flexWrap: 'wrap' }}>
                      {c.minOrderPaise > 0 ? <Badge label={`Min ${rupees(c.minOrderPaise)}`} /> : null}
                      {c.maxDiscountPaise ? <Badge label={`Up to ${rupees(c.maxDiscountPaise)}`} /> : null}
                      {expired ? <Badge label="Expired" tone="danger" /> : c.expiresAt ? <Badge label={`Till ${dateOnly(c.expiresAt)}`} /> : null}
                    </Row>
                    <View style={{ gap: 4, marginTop: 2 }}>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <Text variant="caption" color={colors.textTertiary}>{couponValue(c)}</Text>
                        <Text variant="caption" color={colors.textTertiary}>{c.usedCount}{c.usageLimitTotal ? ` / ${c.usageLimitTotal}` : ''} used</Text>
                      </Row>
                      {c.usageLimitTotal ? <ProgressBar value={c.usedCount / c.usageLimitTotal} height={4} /> : null}
                    </View>
                  </View>
                </View>
              </Appear>
            );
          })
        )}
      </View>

      <Sheet visible={!!form} onClose={() => setForm(null)} title="New coupon" footer={<Button title="Create coupon" variant="dark" size="lg" full loading={busy} onPress={() => void save()} />}>
        {form ? (
          <>
            <Input label="Code" value={form.code} onChangeText={(v) => setForm({ ...form, code: v.toUpperCase().replace(/\s/g, '') })} autoCapitalize="characters" placeholder="WEEKEND15" maxLength={40} />
            <Input label="Title" value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} placeholder="15% off your weekend basket" maxLength={100} />
            <Input label="Description" value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} placeholder="Optional" maxLength={240} />
            <Segmented<'PERCENTAGE' | 'FIXED'> value={form.discountType} onChange={(v) => setForm({ ...form, discountType: v })} options={[{ value: 'PERCENTAGE', label: 'Percentage' }, { value: 'FIXED', label: 'Flat ₹' }]} />
            <FieldRow>
              <Input label={form.discountType === 'PERCENTAGE' ? 'Discount (%)' : 'Discount (₹)'} value={form.value} onChangeText={(v) => setForm({ ...form, value: v })} keyboardType="decimal-pad" />
              {form.discountType === 'PERCENTAGE' ? <Input label="Max discount (₹)" value={form.maxDiscount} onChangeText={(v) => setForm({ ...form, maxDiscount: v })} keyboardType="decimal-pad" placeholder="No cap" /> : null}
            </FieldRow>
            <FieldRow>
              <Input label="Min order (₹)" value={form.minOrder} onChangeText={(v) => setForm({ ...form, minOrder: v })} keyboardType="decimal-pad" />
              <Input label="Uses per customer" value={form.limitUser} onChangeText={(v) => setForm({ ...form, limitUser: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" placeholder="Unlimited" />
            </FieldRow>
            <Input label="Total uses" value={form.limitTotal} onChangeText={(v) => setForm({ ...form, limitTotal: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" placeholder="Unlimited" />
            <FieldRow>
              <Input label="Starts (YYYY-MM-DD)" value={form.startsAt} onChangeText={(v) => setForm({ ...form, startsAt: v })} keyboardType="numbers-and-punctuation" />
              <Input label="Expires (optional)" value={form.expiresAt} onChangeText={(v) => setForm({ ...form, expiresAt: v })} keyboardType="numbers-and-punctuation" placeholder="2027-03-31" />
            </FieldRow>
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  ticket: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  stub: { width: 84, alignItems: 'center', justifyContent: 'center', gap: 2, borderRightWidth: 1, borderRightColor: colors.border, borderStyle: 'dashed' },
  notchTop: { position: 'absolute', left: 74, top: -10, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.page },
  notchBottom: { position: 'absolute', left: 74, bottom: -10, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.page },
});
