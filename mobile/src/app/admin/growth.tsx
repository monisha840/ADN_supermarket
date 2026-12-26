// Growth & merchandising: RFM segments, abandoned carts, home banners, roles & permissions.
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Check, Minus, Plus, ShoppingCart, Sparkles } from 'lucide-react-native';
import { useAuth } from '../../context/auth';
import { api } from '../../lib/api';
import { dateOnly, relativeTime, rupees, titleCase } from '../../lib/format';
import { colors, radius, space } from '../../theme/tokens';
import { Badge, Button, Card, EmptyState, Input, PressableScale, Row, Skeleton, Text } from '../../components/ui';
import { Header, IconButton, Screen } from '../../components/ui/screen';
import { Appear, Avatar, ConfirmSheet, ErrorState, FieldRow, FilterChips, Segmented, Sheet, StatStrip, Toggle, useAdminAction, useAdminData } from '../../components/admin/kit';
import type { AbandonedData, Banner, BannerTheme, RbacData, RfmData } from '../../components/admin/types';

type Tab = 'rfm' | 'carts' | 'banners' | 'roles';
const SEGMENT: Record<string, { label: string; tone: 'brand' | 'success' | 'danger' | 'info' }> = {
  VIP: { label: 'VIP', tone: 'brand' },
  LOYAL: { label: 'Loyal', tone: 'success' },
  AT_RISK: { label: 'At risk', tone: 'danger' },
  NEW: { label: 'New', tone: 'info' },
};
const THEMES: Record<BannerTheme, { bg: string; fg: string; sub: string }> = {
  amber: { bg: colors.brand, fg: colors.ink, sub: colors.inkSoft },
  ink: { bg: colors.ink, fg: colors.white, sub: 'rgba(255,255,255,0.7)' },
  emerald: { bg: '#047857', fg: colors.white, sub: 'rgba(255,255,255,0.8)' },
  crimson: { bg: '#B91C1C', fg: colors.white, sub: 'rgba(255,255,255,0.8)' },
};
const PERMS = ['catalog', 'orders', 'fulfillment', 'suppliers', 'finance', 'support', 'growth', 'settings'];
const blankBanner = { badge: 'Limited offer', title: '', subtitle: '', ctaLabel: 'Shop Now', ctaHref: '/catalog', couponCode: '', theme: 'amber' as BannerTheme, sortOrder: '10', endsAt: '' };

function BannerPreview({ b }: { b: Pick<Banner, 'badge' | 'title' | 'subtitle' | 'ctaLabel' | 'couponCode' | 'theme'> }) {
  const t = THEMES[b.theme] ?? THEMES.amber;
  return (
    <View style={[styles.banner, { backgroundColor: t.bg }]}>
      <View style={[styles.bannerBadge, { backgroundColor: b.theme === 'amber' ? colors.ink : colors.brand }]}>
        <Text variant="micro" color={b.theme === 'amber' ? colors.brand : colors.ink}>{(b.badge || 'Badge').toUpperCase()}</Text>
      </View>
      <Text variant="heading" color={t.fg} numberOfLines={2}>{b.title || 'Banner headline'}</Text>
      <Text variant="caption" color={t.sub} numberOfLines={2}>{b.subtitle || 'Supporting line for the offer'}</Text>
      <Row style={{ marginTop: space.xs }}>
        <View style={[styles.cta, { backgroundColor: b.theme === 'amber' ? colors.ink : colors.white }]}>
          <Text variant="captionStrong" color={b.theme === 'amber' ? colors.white : colors.ink}>{b.ctaLabel || 'Shop Now'}</Text>
        </View>
        {b.couponCode ? <Text variant="captionStrong" color={t.fg}>Code {b.couponCode}</Text> : null}
      </Row>
    </View>
  );
}

export default function GrowthScreen() {
  const { isDemo } = useAuth();
  const run = useAdminAction();
  const [tab, setTab] = useState<Tab>('rfm');
  const [segment, setSegment] = useState('ALL');
  const rfm = useAdminData<RfmData>('/api/v1/admin/growth/rfm');
  const carts = useAdminData<AbandonedData>('/api/v1/admin/growth/abandoned-carts');
  const banners = useAdminData<Banner[]>('/api/v1/admin/banners');
  const rbac = useAdminData<RbacData>('/api/v1/admin/rbac/matrix');
  const [form, setForm] = useState<typeof blankBanner | null>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<Banner | null>(null);

  const rfmRows = useMemo(() => (rfm.data?.customers ?? []).filter((c) => segment === 'ALL' || c.segment === segment), [rfm.data, segment]);
  const current = { rfm, carts, banners, roles: rbac }[tab];

  const toggleBanner = async (b: Banner) => {
    const snapshot = banners.data;
    banners.setData((rows) => rows?.map((x) => (x.id === b.id ? { ...x, isActive: !x.isActive } : x)) ?? rows);
    const ok = await run(() => api(`/api/v1/admin/banners/${b.id}`, { method: 'PATCH', body: { isActive: !b.isActive } }), b.isActive ? 'Banner hidden from homepage' : 'Banner live on homepage');
    if (!ok) banners.setData(snapshot);
  };

  const saveBanner = async () => {
    if (!form) return;
    if (form.badge.trim().length < 2 || form.title.trim().length < 4 || form.subtitle.trim().length < 4) {
      return void run(() => Promise.reject(new Error('Badge, a 4+ character title and subtitle are required.')));
    }
    if (form.endsAt && !/^\d{4}-\d{2}-\d{2}$/.test(form.endsAt)) return void run(() => Promise.reject(new Error('End date must look like 2026-12-31.')));
    setBusy(true);
    const ok = await run(
      () =>
        api('/api/v1/admin/banners', {
          method: 'POST',
          body: {
            badge: form.badge.trim(),
            title: form.title.trim(),
            subtitle: form.subtitle.trim(),
            ctaLabel: form.ctaLabel.trim() || 'Shop Now',
            ctaHref: form.ctaHref.trim() || '/catalog',
            couponCode: form.couponCode.trim() || null,
            theme: form.theme,
            sortOrder: Math.min(100, Math.max(0, Number(form.sortOrder) || 0)),
            isActive: true,
            endsAt: form.endsAt ? new Date(`${form.endsAt}T23:59:59`).toISOString() : null,
          },
        }),
      'Homepage banner published',
    );
    setBusy(false);
    if (ok) {
      setForm(null);
      void banners.reload();
    }
  };

  const removeBanner = async () => {
    if (!del) return;
    setBusy(true);
    const ok = await run(() => api(`/api/v1/admin/banners/${del.id}`, { method: 'DELETE' }), 'Banner deleted');
    setBusy(false);
    setDel(null);
    if (ok) void banners.reload();
  };

  return (
    <Screen
      onRefresh={current.refresh}
      refreshing={current.refreshing}
      header={
        <Header
          back
          title="Growth & Merch"
          subtitle="Segments, carts, banners & roles"
          right={tab === 'banners' ? <IconButton icon={<Plus size={20} color={colors.ink} />} label="New banner" onPress={() => setForm({ ...blankBanner })} /> : undefined}
        />
      }
    >
      <View style={{ gap: space.lg }}>
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'rfm', label: 'Segments' }, { value: 'carts', label: 'Carts' }, { value: 'banners', label: 'Banners' }, { value: 'roles', label: 'Roles' }]} />

        {current.loading && !current.data ? (
          <View style={{ gap: space.md }}>
            <Skeleton height={80} radius={radius.lg} />
            <Skeleton height={120} radius={radius.xl} />
            <Skeleton height={120} radius={radius.xl} />
          </View>
        ) : current.error && !current.data ? (
          <ErrorState message={current.error} onRetry={current.refresh} />
        ) : tab === 'rfm' && rfm.data ? (
          <>
            <StatStrip
              items={[
                { label: 'VIP', value: rfm.data.summary.vip, color: colors.brandPressed },
                { label: 'Loyal', value: rfm.data.summary.loyal, color: colors.success },
                { label: 'At risk', value: rfm.data.summary.atRisk, color: colors.danger },
                { label: 'New', value: rfm.data.summary.new, color: colors.info },
              ]}
            />
            <FilterChips value={segment} onChange={setSegment} options={[{ value: 'ALL', label: 'Everyone' }, ...Object.entries(SEGMENT).map(([k, v]) => ({ value: k, label: v.label }))]} />
            <Card padded={false}>
              {rfmRows.map((c, i) => (
                <Row key={c.id} gap={space.md} style={[styles.listRow, i > 0 && styles.rowBorder]}>
                  <Avatar name={c.fullName} size={38} />
                  <View style={{ flex: 1 }}>
                    <Text variant="captionStrong" numberOfLines={1}>{c.fullName}</Text>
                    <Text variant="caption" color={colors.textTertiary} numberOfLines={1}>
                      {c.orderCount} orders · {c.recencyDays == null ? 'never ordered' : c.recencyDays === 0 ? 'ordered today' : `last ${c.recencyDays}d ago`}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text variant="captionStrong">{rupees(c.totalSpentPaise)}</Text>
                    <Badge label={SEGMENT[c.segment]?.label ?? titleCase(c.segment)} tone={SEGMENT[c.segment]?.tone ?? 'neutral'} />
                  </View>
                </Row>
              ))}
              {rfmRows.length === 0 ? <EmptyState title="No customers in this segment" /> : null}
            </Card>
          </>
        ) : tab === 'carts' && carts.data ? (
          <>
            <Card style={{ backgroundColor: colors.ink, borderWidth: 0, gap: 4 }}>
              <Text variant="micro" color="rgba(255,255,255,0.6)">REVENUE LEFT IN CARTS</Text>
              <Text variant="display" color={colors.brand}>{rupees(carts.data.totalAbandonedValuePaise)}</Text>
              <Text variant="caption" color="rgba(255,255,255,0.7)">{carts.data.carts.length} carts idle for over an hour</Text>
            </Card>
            {carts.data.carts.length === 0 ? (
              <EmptyState icon={<ShoppingCart size={26} color={colors.ink} />} title="No abandoned carts" />
            ) : (
              carts.data.carts.map((c, i) => (
                <Appear key={c.cartId} index={i}>
                  <Card style={{ gap: space.sm }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyStrong" numberOfLines={1}>{c.customerName}</Text>
                        <Text variant="caption" color={colors.textTertiary} numberOfLines={1}>{c.customerEmail}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text variant="price">{rupees(c.valuePaise)}</Text>
                        <Text variant="caption" color={c.idleHours > 24 ? colors.danger : colors.warning}>idle {c.idleHours}h</Text>
                      </View>
                    </Row>
                    <Text variant="caption" color={colors.textSecondary} numberOfLines={2}>
                      {c.items.map((it) => `${it.quantity}× ${it.productName} (${it.variantLabel})`).join(' · ')}
                    </Text>
                    <Row gap={6}>
                      <Badge label={`${c.itemCount} items`} />
                      {c.couponCode ? <Badge label={`Coupon ${c.couponCode}`} tone="brand" /> : null}
                      <Text variant="caption" color={colors.textTertiary} style={{ marginLeft: 'auto' }}>{relativeTime(c.updatedAt)}</Text>
                    </Row>
                  </Card>
                </Appear>
              ))
            )}
          </>
        ) : tab === 'banners' && banners.data ? (
          <>
            {banners.data.length === 0 ? (
              <EmptyState icon={<Sparkles size={26} color={colors.ink} />} title="No banners" action={<Button title="New banner" variant="dark" size="sm" onPress={() => setForm({ ...blankBanner })} />} />
            ) : (
              [...banners.data]
                .sort((a, b) => a.sortOrder - b.sortOrder)
                .map((b, i) => (
                  <Appear key={b.id} index={i}>
                    <Card style={{ gap: space.md }}>
                      <View style={{ opacity: b.isActive ? 1 : 0.5 }}>
                        <BannerPreview b={b} />
                      </View>
                      <Row style={{ justifyContent: 'space-between' }}>
                        <View style={{ flex: 1 }}>
                          <Text variant="captionStrong">{b.isActive ? 'Live on homepage' : 'Hidden'}</Text>
                          <Text variant="caption" color={colors.textTertiary}>
                            Slot #{b.sortOrder} · {b.ctaHref}{b.endsAt ? ` · ends ${dateOnly(b.endsAt)}` : ''}
                          </Text>
                        </View>
                        {!isDemo ? (
                          <PressableScale onPress={() => setDel(b)} accessibilityRole="button" accessibilityLabel="Delete banner" style={{ paddingHorizontal: space.sm }}>
                            <Text variant="captionStrong" color={colors.danger}>Delete</Text>
                          </PressableScale>
                        ) : null}
                        <Toggle value={b.isActive} onValueChange={() => void toggleBanner(b)} label={b.isActive ? 'Hide banner' : 'Show banner'} />
                      </Row>
                    </Card>
                  </Appear>
                ))
            )}
          </>
        ) : tab === 'roles' && rbac.data ? (
          <>
            <Card padded={false} style={{ overflow: 'hidden' }}>
              <View style={[styles.matrixRow, { backgroundColor: colors.muted }]}>
                <Text variant="micro" color={colors.textSecondary} style={styles.roleCol}>ROLE</Text>
                {PERMS.map((p) => (
                  <Text key={p} variant="micro" color={colors.textSecondary} style={styles.permCol} numberOfLines={1}>
                    {p.slice(0, 3).toUpperCase()}
                  </Text>
                ))}
              </View>
              {rbac.data.matrix.map((m, i) => (
                <View key={String(m.role)} style={[styles.matrixRow, i > 0 && styles.rowBorder]}>
                  <Text variant="captionStrong" style={styles.roleCol} numberOfLines={2}>{String(m.label)}</Text>
                  {PERMS.map((p) => (
                    <View key={p} style={styles.permCol}>
                      {m[p] ? (
                        <View style={styles.yes}>
                          <Check size={11} color={colors.success} strokeWidth={3} />
                        </View>
                      ) : (
                        <Minus size={12} color={colors.borderStrong} />
                      )}
                    </View>
                  ))}
                </View>
              ))}
            </Card>
            <Text variant="caption" color={colors.textTertiary}>
              {PERMS.map((p) => `${p.slice(0, 3).toUpperCase()} = ${titleCase(p)}`).join(' · ')}
            </Text>
            <Text variant="heading">Staff accounts</Text>
            <Card padded={false}>
              {rbac.data.staffUsers.map((u, i) => (
                <Row key={u.id} gap={space.md} style={[styles.listRow, i > 0 && styles.rowBorder]}>
                  <Avatar name={u.fullName} size={38} />
                  <View style={{ flex: 1 }}>
                    <Text variant="captionStrong" numberOfLines={1}>{u.fullName}</Text>
                    <Text variant="caption" color={colors.textTertiary} numberOfLines={1}>{u.email}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Badge label={titleCase(u.roleCode)} tone={u.roleCode === 'OWNER_ADMIN' ? 'dark' : 'neutral'} />
                    <Text variant="caption" color={colors.textTertiary}>{u.lastLoginAt ? relativeTime(u.lastLoginAt) : 'never'}</Text>
                  </View>
                </Row>
              ))}
            </Card>
          </>
        ) : null}
      </View>

      <Sheet visible={!!form} onClose={() => setForm(null)} title="New homepage banner" footer={<Button title="Publish banner" variant="dark" size="lg" full loading={busy} onPress={() => void saveBanner()} />}>
        {form ? (
          <>
            <BannerPreview b={{ ...form, couponCode: form.couponCode || null }} />
            <View style={{ gap: 6 }}>
              <Text variant="captionStrong" color={colors.textSecondary}>Theme</Text>
              <Segmented<BannerTheme> value={form.theme} onChange={(v) => setForm({ ...form, theme: v })} options={[{ value: 'amber', label: 'Amber' }, { value: 'ink', label: 'Ink' }, { value: 'emerald', label: 'Emerald' }, { value: 'crimson', label: 'Crimson' }]} />
            </View>
            <Input label="Badge" value={form.badge} onChangeText={(v) => setForm({ ...form, badge: v })} maxLength={40} />
            <Input label="Title" value={form.title} onChangeText={(v) => setForm({ ...form, title: v })} placeholder="Weekend Fresh Sale — up to 30% off" maxLength={120} />
            <Input label="Subtitle" value={form.subtitle} onChangeText={(v) => setForm({ ...form, subtitle: v })} maxLength={240} multiline />
            <FieldRow>
              <Input label="Button label" value={form.ctaLabel} onChangeText={(v) => setForm({ ...form, ctaLabel: v })} maxLength={40} />
              <Input label="Link" value={form.ctaHref} onChangeText={(v) => setForm({ ...form, ctaHref: v })} autoCapitalize="none" maxLength={200} />
            </FieldRow>
            <FieldRow>
              <Input label="Coupon code" value={form.couponCode} onChangeText={(v) => setForm({ ...form, couponCode: v.toUpperCase() })} autoCapitalize="characters" placeholder="Optional" maxLength={30} />
              <Input label="Slot (0–100)" value={form.sortOrder} onChangeText={(v) => setForm({ ...form, sortOrder: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
            </FieldRow>
            <Input label="Ends on (YYYY-MM-DD)" value={form.endsAt} onChangeText={(v) => setForm({ ...form, endsAt: v })} keyboardType="numbers-and-punctuation" placeholder="Optional" />
          </>
        ) : null}
      </Sheet>

      <ConfirmSheet
        visible={!!del}
        title="Delete banner?"
        message={del ? `“${del.title}” will be removed from the homepage permanently.` : undefined}
        confirmLabel="Delete"
        tone="danger"
        loading={busy}
        onCancel={() => setDel(null)}
        onConfirm={() => void removeBanner()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  listRow: { paddingHorizontal: space.lg, paddingVertical: space.md },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  banner: { borderRadius: radius.lg, padding: space.lg, gap: 6 },
  bannerBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  cta: { paddingHorizontal: space.md, paddingVertical: 7, borderRadius: radius.md },
  matrixRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.md, paddingVertical: space.md },
  roleCol: { flex: 1, paddingRight: space.sm },
  permCol: { width: 30, alignItems: 'center', textAlign: 'center' },
  yes: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' },
});
