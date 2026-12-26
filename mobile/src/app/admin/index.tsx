// Admin home: overview dashboard + menu to every admin section.
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { AlertTriangle, ArrowUpRight, LogOut, Store } from 'lucide-react-native';
import { useAuth } from '../../context/auth';
import { compactRupees, relativeTime, rupees, titleCase } from '../../lib/format';
import { ORDER_STATUS_LABELS, type OrderStatus } from '../../shared/constants';
import { colors, radius, space } from '../../theme/tokens';
import { Badge, Card, PressableScale, Row, SectionHeader, Skeleton, Text, statusTone } from '../../components/ui';
import { Header, IconButton, Screen } from '../../components/ui/screen';
import { Appear, ConfirmSheet, DemoPill, ErrorState, ProgressBar, useAdminData } from '../../components/admin/kit';
import { BarChart, Donut, Legend, StackedBar } from '../../components/admin/charts';
import { ADMIN_SECTIONS, go, shortDay } from '../../components/admin/nav';
import type { Overview } from '../../components/admin/types';

const STATUS_COLORS: Record<string, string> = {
  PLACED: colors.brand,
  CONFIRMED: '#2563EB',
  PACKED: '#7C3AED',
  OUT_FOR_DELIVERY: '#0EA5E9',
  DELIVERED: colors.success,
  CANCELLED: colors.danger,
  PENDING_PAYMENT: colors.textTertiary,
};

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

function Kpi({ label, value, hint, tone, onPress, index }: { label: string; value: string; hint: string; tone?: string; onPress?: () => void; index: number }) {
  const body = (
    <>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text variant="micro" color={colors.textSecondary}>{label.toUpperCase()}</Text>
        {onPress ? <ArrowUpRight size={14} color={colors.textTertiary} /> : null}
      </Row>
      <Text variant="title" color={tone ?? colors.ink} style={{ fontVariant: ['tabular-nums'] }}>{value}</Text>
      <Text variant="caption" color={colors.textTertiary} numberOfLines={1}>{hint}</Text>
    </>
  );
  return (
    <Appear index={index} style={{ flex: 1 }}>
      {onPress ? (
        <PressableScale onPress={onPress} style={styles.kpi} accessibilityRole="button" accessibilityLabel={`${label}: ${value}`}>
          {body}
        </PressableScale>
      ) : (
        <View style={styles.kpi} accessible accessibilityLabel={`${label}: ${value}`}>
          {body}
        </View>
      )}
    </Appear>
  );
}

function OverviewSkeleton() {
  return (
    <View style={{ gap: space.md }}>
      <Row gap={space.md}>
        <Skeleton height={104} radius={radius.xl} style={{ flex: 1 }} />
        <Skeleton height={104} radius={radius.xl} style={{ flex: 1 }} />
      </Row>
      <Row gap={space.md}>
        <Skeleton height={104} radius={radius.xl} style={{ flex: 1 }} />
        <Skeleton height={104} radius={radius.xl} style={{ flex: 1 }} />
      </Row>
      <Skeleton height={250} radius={radius.xl} />
      <Skeleton height={180} radius={radius.xl} />
    </View>
  );
}

export default function AdminOverview() {
  const { user, isDemo, logout } = useAuth();
  const { data, loading, error, refresh, refreshing } = useAdminData<Overview>('/api/v1/admin/overview');
  const [confirmOut, setConfirmOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    data?.orderStatusCounts.forEach((s) => (m[s.status] = s.count));
    return m;
  }, [data]);

  const badges: Record<string, number | undefined> = {
    '/admin/fulfillment': (counts.PLACED ?? 0) + (counts.CONFIRMED ?? 0) + (counts.PACKED ?? 0) || undefined,
    '/admin/products': data?.lowStockCount || undefined,
    '/admin/support': data?.supportStats.open || undefined,
  };

  const totalOrders = data?.orderStatusCounts.reduce((s, x) => s + x.count, 0) ?? 0;
  const payTotal = data?.paymentBreakdown.reduce((s, x) => s + x.count, 0) ?? 0;

  const groups = ['Operations', 'Catalog', 'People', 'Money & growth', 'System'] as const;

  return (
    <Screen
      onRefresh={refresh}
      refreshing={refreshing}
      header={
        <Header
          large
          title="Overview"
          subtitle={`${greeting()}, ${user?.fullName?.split(' ')[0] ?? 'Admin'}`}
          back={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          right={
            <Row>
              <IconButton icon={<Store size={20} color={colors.ink} />} label="Open the shop" onPress={() => router.replace('/')} />
              <IconButton icon={<LogOut size={19} color={colors.ink} />} label="Sign out" onPress={() => setConfirmOut(true)} />
            </Row>
          }
        />
      }
    >
      {isDemo ? (
        <Appear style={{ marginBottom: space.lg }}>
          <DemoPill />
        </Appear>
      ) : null}

      {loading && !data ? (
        <OverviewSkeleton />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : data ? (
        <View style={{ gap: space.xxl }}>
          {/* KPIs */}
          <View style={{ gap: space.md }}>
            <Row gap={space.md} style={{ alignItems: 'stretch' }}>
              <Kpi index={0} label="Revenue (14d)" value={compactRupees(data.totals.totalRevenuePaise)} hint={`${data.totals.totalOrders} orders`} onPress={() => go('/admin/reports')} />
              <Kpi index={1} label="Avg order value" value={compactRupees(data.totals.avgOrderPaise)} hint="Last 14 days" />
            </Row>
            <Row gap={space.md} style={{ alignItems: 'stretch' }}>
              <Kpi index={2} label="Customers" value={String(data.customerCount)} hint={`${data.totalProductsCount} products live`} onPress={() => go('/admin/customers')} />
              <Kpi
                index={3}
                label="Low stock"
                value={String(data.lowStockCount)}
                hint={`of ${data.totalVariantsCount} SKUs`}
                tone={data.lowStockCount > 0 ? colors.warning : colors.success}
                onPress={() => go('/admin/inventory')}
              />
            </Row>
          </View>

          {/* Revenue chart */}
          <Appear index={4}>
            <Card style={{ gap: space.md }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text variant="heading">Daily revenue</Text>
                <Badge label="14 days" />
              </Row>
              <BarChart
                data={data.timeSeries.map((t) => ({ label: t.period, value: t.revenuePaise, sub: `${t.orderCount}` }))}
                formatValue={rupees}
                formatLabel={(l) => shortDay(l)}
                caption={(d) => `${shortDay(d.label)} · ${d.sub} orders`}
              />
            </Card>
          </Appear>

          {/* Sections */}
          <View style={{ gap: space.lg }}>
            <SectionHeader title="Manage" style={{ marginBottom: 0 }} />
            {groups.map((g, gi) => (
              <View key={g} style={{ gap: space.sm }}>
                <Text variant="micro" color={colors.textTertiary}>{g.toUpperCase()}</Text>
                <View style={styles.grid}>
                  {ADMIN_SECTIONS.filter((s) => s.group === g).map((s, i) => {
                    const Icon = s.icon;
                    const badge = badges[s.route];
                    return (
                      <Appear key={s.route} index={gi + i} style={styles.tileWrap}>
                        <PressableScale onPress={() => go(s.route)} style={styles.tile} accessibilityRole="button" accessibilityLabel={s.label}>
                          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <View style={styles.tileIcon}>
                              <Icon size={19} color={colors.ink} strokeWidth={2} />
                            </View>
                            {badge ? (
                              <View style={styles.tileBadge}>
                                <Text variant="micro" color={colors.ink}>{badge > 99 ? '99+' : badge}</Text>
                              </View>
                            ) : null}
                          </Row>
                          <View style={{ gap: 1 }}>
                            <Text variant="captionStrong" numberOfLines={1}>{s.label}</Text>
                            <Text variant="caption" color={colors.textTertiary} numberOfLines={1} style={{ fontSize: 12 }}>{s.sub}</Text>
                          </View>
                        </PressableScale>
                      </Appear>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>

          {/* Orders by status */}
          <Appear>
            <Card style={{ gap: space.md }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text variant="heading">Orders by status</Text>
                <Text variant="captionStrong" color={colors.textSecondary}>{totalOrders} total</Text>
              </Row>
              <StackedBar segments={data.orderStatusCounts.map((s) => ({ value: s.count, color: STATUS_COLORS[s.status] ?? colors.textTertiary }))} height={12} />
              <View style={styles.statusGrid}>
                {data.orderStatusCounts.map((s) => (
                  <PressableScale key={s.status} onPress={() => go(`/admin/orders?status=${s.status}`)} style={styles.statusCell} accessibilityRole="button" accessibilityLabel={`${s.status} orders`}>
                    <View style={[styles.dot, { backgroundColor: STATUS_COLORS[s.status] ?? colors.textTertiary }]} />
                    <Text variant="caption" color={colors.textSecondary} style={{ flex: 1 }} numberOfLines={1}>
                      {ORDER_STATUS_LABELS[s.status as OrderStatus] ?? titleCase(s.status)}
                    </Text>
                    <Text variant="captionStrong">{s.count}</Text>
                  </PressableScale>
                ))}
              </View>
            </Card>
          </Appear>

          {/* Payment split + fleet */}
          <Appear>
            <Card style={{ gap: space.lg }}>
              <Text variant="heading">Payment split</Text>
              <Row gap={space.xl}>
                <Donut
                  size={120}
                  segments={data.paymentBreakdown.map((p, i) => ({ label: p.method, value: p.count, color: i === 0 ? colors.ink : colors.brand }))}
                  center={String(payTotal)}
                  centerSub="ORDERS"
                />
                <Legend
                  items={data.paymentBreakdown.map((p, i) => ({
                    label: p.method === 'COD' ? 'Cash on delivery' : p.method === 'RAZORPAY' ? 'Razorpay (online)' : titleCase(p.method),
                    value: `${Math.round((p.count / (payTotal || 1)) * 100)}%`,
                    color: i === 0 ? colors.ink : colors.brand,
                  }))}
                />
              </Row>
              <View style={{ gap: space.xs }}>
                {data.paymentBreakdown.map((p) => (
                  <Row key={p.method} style={{ justifyContent: 'space-between' }}>
                    <Text variant="caption" color={colors.textSecondary}>{p.method === 'COD' ? 'COD' : 'Online'} revenue</Text>
                    <Text variant="captionStrong">{rupees(p.revenuePaise)}</Text>
                  </Row>
                ))}
              </View>
            </Card>
          </Appear>

          <Row gap={space.md} style={{ alignItems: 'stretch' }}>
            <Appear style={{ flex: 1 }}>
              <PressableScale onPress={() => go('/admin/drivers')} style={[styles.kpi, { gap: space.sm }]} accessibilityRole="button" accessibilityLabel="Delivery fleet">
                <Text variant="micro" color={colors.textSecondary}>DELIVERY FLEET</Text>
                <Text variant="title">{data.driverStats.total}</Text>
                <StackedBar
                  segments={[
                    { value: data.driverStats.available, color: colors.success },
                    { value: data.driverStats.onDelivery, color: colors.info },
                    { value: data.driverStats.offDuty, color: colors.borderStrong },
                  ]}
                />
                <Text variant="caption" color={colors.textSecondary}>
                  {data.driverStats.available} free · {data.driverStats.onDelivery} riding
                </Text>
              </PressableScale>
            </Appear>
            <Appear style={{ flex: 1 }}>
              <PressableScale onPress={() => go('/admin/support')} style={[styles.kpi, { gap: space.sm }]} accessibilityRole="button" accessibilityLabel="Support">
                <Text variant="micro" color={colors.textSecondary}>SUPPORT</Text>
                <Text variant="title" color={data.supportStats.open > 0 ? colors.warning : colors.success}>{data.supportStats.open} open</Text>
                <ProgressBar value={data.supportStats.resolved / (data.supportStats.total || 1)} color={colors.success} />
                <Text variant="caption" color={colors.textSecondary}>
                  {rupees(data.supportStats.totalRefundedPaise)} refunded
                </Text>
              </PressableScale>
            </Appear>
          </Row>

          {/* Low stock */}
          {data.lowStock.length > 0 ? (
            <Appear>
              <Card style={{ gap: space.xs }}>
                <SectionHeader
                  title="Low-stock alerts"
                  action={
                    <PressableScale onPress={() => go('/admin/inventory')} accessibilityRole="button" accessibilityLabel="See demand planning">
                      <Text variant="captionStrong" color={colors.info}>Reorder plan</Text>
                    </PressableScale>
                  }
                  style={{ marginBottom: space.xs }}
                />
                {data.lowStock.slice(0, 6).map((s) => (
                  <Row key={s.variantId} style={styles.lineRow}>
                    <AlertTriangle size={16} color={s.stockQty === 0 ? colors.danger : colors.warning} />
                    <View style={{ flex: 1 }}>
                      <Text variant="captionStrong" numberOfLines={1}>{s.productName}</Text>
                      <Text variant="caption" color={colors.textTertiary}>{s.variantLabel} · {s.sku}</Text>
                    </View>
                    <Badge label={s.stockQty === 0 ? 'Out' : `${s.stockQty} left`} tone={s.stockQty === 0 ? 'danger' : 'warning'} />
                  </Row>
                ))}
              </Card>
            </Appear>
          ) : null}

          {/* Best sellers */}
          <Appear>
            <Card style={{ gap: space.md }}>
              <Text variant="heading">Best sellers</Text>
              {data.bestSellers.slice(0, 5).map((b, i) => (
                <View key={b.productId} style={{ gap: 6 }}>
                  <Row>
                    <Text variant="captionStrong" color={colors.textTertiary} style={{ width: 18 }}>{i + 1}</Text>
                    <Text variant="captionStrong" style={{ flex: 1 }} numberOfLines={1}>{b.productName}</Text>
                    <Text variant="captionStrong">{compactRupees(b.revenuePaise)}</Text>
                  </Row>
                  <View style={{ paddingLeft: 26, gap: 4 }}>
                    <ProgressBar value={b.unitsSold / (data.bestSellers[0]?.unitsSold || 1)} color={i === 0 ? colors.brand : colors.ink} height={5} />
                    <Text variant="caption" color={colors.textTertiary} style={{ fontSize: 12 }}>{b.unitsSold} sold · {b.categoryName}</Text>
                  </View>
                </View>
              ))}
            </Card>
          </Appear>

          {/* Recent orders */}
          <Appear>
            <Card style={{ gap: space.xs }}>
              <SectionHeader
                title="Recent orders"
                action={
                  <PressableScale onPress={() => go('/admin/orders')} accessibilityRole="button" accessibilityLabel="See all orders">
                    <Text variant="captionStrong" color={colors.info}>See all</Text>
                  </PressableScale>
                }
                style={{ marginBottom: space.xs }}
              />
              {data.recentOrders.slice(0, 6).map((o) => (
                <PressableScale key={o.id} onPress={() => go(`/admin/orders/${o.id}`)} scaleTo={0.985} style={styles.lineRow} accessibilityRole="button" accessibilityLabel={`Order ${o.orderNumber}`}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="captionStrong" numberOfLines={1}>{o.customerSnapshot?.name ?? 'Customer'}</Text>
                    <Text variant="caption" color={colors.textTertiary} numberOfLines={1}>{o.orderNumber} · {relativeTime(o.createdAt)}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text variant="captionStrong">{rupees(o.grandTotalPaise)}</Text>
                    <Badge label={ORDER_STATUS_LABELS[o.orderStatus] ?? o.orderStatus} tone={statusTone(o.orderStatus)} />
                  </View>
                </PressableScale>
              ))}
            </Card>
          </Appear>

          {/* Activity */}
          <Appear>
            <Card style={{ gap: space.xs }}>
              <SectionHeader
                title="Recent activity"
                action={
                  <PressableScale onPress={() => go('/admin/activity')} accessibilityRole="button" accessibilityLabel="See activity log">
                    <Text variant="captionStrong" color={colors.info}>Audit log</Text>
                  </PressableScale>
                }
                style={{ marginBottom: space.xs }}
              />
              {data.recentActivity.slice(0, 6).map((a, i) => (
                <Row key={a.id} style={{ alignItems: 'flex-start', paddingVertical: 6 }}>
                  <View style={{ alignItems: 'center', width: 12, paddingTop: 5 }}>
                    <View style={[styles.dot, { backgroundColor: i === 0 ? colors.brand : colors.borderStrong }]} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="captionStrong">{titleCase(a.action)}</Text>
                    <Text variant="caption" color={colors.textTertiary}>
                      {a.actorName ?? 'System'} · {titleCase(a.entityType)} · {relativeTime(a.createdAt)}
                    </Text>
                  </View>
                </Row>
              ))}
            </Card>
          </Appear>

          <Appear>
            <View style={styles.integrations}>
              <Text variant="micro" color={colors.textTertiary}>INTEGRATIONS</Text>
              <Row style={{ flexWrap: 'wrap' }}>
                <Badge label={data.integrations.razorpayConfigured ? 'Razorpay ready' : 'Razorpay off'} tone={data.integrations.razorpayConfigured ? 'success' : 'neutral'} />
                <Badge label={`WhatsApp · ${data.integrations.whatsappMode}`} tone={data.integrations.whatsappLiveConfigured ? 'success' : 'warning'} />
                <Badge label={`${data.activeCouponsCount} live coupons`} tone="brand" />
              </Row>
            </View>
          </Appear>
        </View>
      ) : null}

      <ConfirmSheet
        visible={confirmOut}
        title="Sign out?"
        message={isDemo ? 'You can sign back in to the demo any time.' : 'You will need to sign in again to manage the store.'}
        confirmLabel="Sign out"
        tone="danger"
        loading={signingOut}
        onCancel={() => setConfirmOut(false)}
        onConfirm={async () => {
          setSigningOut(true);
          await logout();
          setSigningOut(false);
          setConfirmOut(false);
          router.replace('/');
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  kpi: {
    flex: 1,
    gap: 4,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space.xs },
  tileWrap: { width: '50%', padding: space.xs },
  tile: {
    height: 104,
    justifyContent: 'space-between',
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  tileIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  tileBadge: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  statusGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space.xs },
  statusCell: { width: '50%', flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs, paddingVertical: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  lineRow: { paddingVertical: 9, gap: space.md, flexDirection: 'row', alignItems: 'center' },
  integrations: { gap: space.sm, paddingHorizontal: space.xs },
});
