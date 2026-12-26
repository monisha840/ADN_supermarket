// Sales reports: daily / weekly / monthly trend, category mix, best sellers, payment split.
import React, { useState } from 'react';
import { View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { ExternalLink } from 'lucide-react-native';
import { API_BASE } from '../../lib/api';
import { compactRupees, dateOnly, rupees } from '../../lib/format';
import { colors, radius, space } from '../../theme/tokens';
import { Button, Card, Row, Skeleton, Text } from '../../components/ui';
import { Header, Screen } from '../../components/ui/screen';
import { Appear, ErrorState, ProgressBar, Segmented, StatStrip, useAdminData } from '../../components/admin/kit';
import { BarChart, Donut, Legend, seriesColors } from '../../components/admin/charts';
import { shortDay } from '../../components/admin/nav';
import type { SalesReport } from '../../components/admin/types';

type Range = 'daily' | 'weekly' | 'monthly';

function periodLabel(range: Range, p: string) {
  if (range === 'monthly') {
    const [y, m] = p.split('-').map(Number);
    return new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-IN', { month: 'short' });
  }
  return shortDay(p);
}

export default function ReportsScreen() {
  const [range, setRange] = useState<Range>('daily');
  const [metric, setMetric] = useState<'revenue' | 'orders'>('revenue');
  const { data, loading, error, refresh, refreshing } = useAdminData<SalesReport>(`/api/v1/admin/reports/sales?range=${range}`);

  const catTotal = data?.byCategory.reduce((s, c) => s + c.revenuePaise, 0) ?? 0;
  const topCats = (data?.byCategory ?? []).slice(0, 5);
  const otherCats = catTotal - topCats.reduce((s, c) => s + c.revenuePaise, 0);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} header={<Header back title="Reports" subtitle={data ? `${dateOnly(data.from)} – ${dateOnly(data.to)}` : 'Sales trends'} />}>
      <View style={{ gap: space.lg }}>
        <Segmented<Range> value={range} onChange={setRange} options={[{ value: 'daily', label: 'Daily · 14d' }, { value: 'weekly', label: 'Weekly · 12w' }, { value: 'monthly', label: 'Monthly · 12m' }]} />

        {loading && !data ? (
          <View style={{ gap: space.md }}>
            <Skeleton height={80} radius={radius.lg} />
            <Skeleton height={260} radius={radius.xl} />
            <Skeleton height={200} radius={radius.xl} />
          </View>
        ) : error && !data ? (
          <ErrorState message={error} onRetry={refresh} />
        ) : data ? (
          <>
            <StatStrip
              items={[
                { label: 'Revenue', value: compactRupees(data.totals.totalRevenuePaise) },
                { label: 'Orders', value: data.totals.totalOrders },
                { label: 'Avg order', value: rupees(data.totals.avgOrderPaise) },
                { label: 'Customers', value: data.customerCount },
              ]}
            />

            <Appear>
              <Card style={{ gap: space.md }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text variant="heading">Trend</Text>
                  <View style={{ width: 170 }}>
                    <Segmented<'revenue' | 'orders'> value={metric} onChange={setMetric} options={[{ value: 'revenue', label: 'Revenue' }, { value: 'orders', label: 'Orders' }]} />
                  </View>
                </Row>
                <BarChart
                  key={`${range}-${metric}`}
                  data={data.timeSeries.map((t) => ({ label: t.period, value: metric === 'revenue' ? t.revenuePaise : t.orderCount, sub: metric === 'revenue' ? `${t.orderCount} orders` : rupees(t.revenuePaise) }))}
                  formatValue={(v) => (metric === 'revenue' ? rupees(v) : `${v} orders`)}
                  formatLabel={(l) => periodLabel(range, l)}
                  caption={(d) => `${range === 'weekly' ? 'Week of ' : ''}${periodLabel(range, d.label)} · ${d.sub}`}
                  height={170}
                />
              </Card>
            </Appear>

            <Appear index={1}>
              <Card style={{ gap: space.lg }}>
                <Text variant="heading">Revenue by category</Text>
                <Row gap={space.xl}>
                  <Donut
                    size={124}
                    segments={[...topCats.map((c, i) => ({ label: c.categoryName, value: c.revenuePaise, color: seriesColors[i] })), ...(otherCats > 0 ? [{ label: 'Other', value: otherCats, color: colors.borderStrong }] : [])]}
                    center={compactRupees(catTotal)}
                    centerSub="TOTAL"
                  />
                  <Legend
                    items={[
                      ...topCats.map((c, i) => ({ label: c.categoryName, value: `${Math.round((c.revenuePaise / (catTotal || 1)) * 100)}%`, color: seriesColors[i] })),
                      ...(otherCats > 0 ? [{ label: 'Other', value: `${Math.round((otherCats / (catTotal || 1)) * 100)}%`, color: colors.borderStrong }] : []),
                    ]}
                  />
                </Row>
              </Card>
            </Appear>

            <Appear index={2}>
              <Card style={{ gap: space.md }}>
                <Text variant="heading">Best sellers</Text>
                {data.bestSellers.map((b, i) => (
                  <View key={b.productId} style={{ gap: 5 }}>
                    <Row>
                      <Text variant="captionStrong" color={colors.textTertiary} style={{ width: 20 }}>{i + 1}</Text>
                      <Text variant="captionStrong" style={{ flex: 1 }} numberOfLines={1}>{b.productName}</Text>
                      <Text variant="captionStrong">{rupees(b.revenuePaise)}</Text>
                    </Row>
                    <View style={{ paddingLeft: 28, gap: 3 }}>
                      <ProgressBar value={b.revenuePaise / (data.bestSellers[0]?.revenuePaise || 1)} color={i < 3 ? colors.brand : colors.ink} height={5} />
                      <Text variant="caption" color={colors.textTertiary} style={{ fontSize: 12 }}>{b.unitsSold} units · {b.categoryName}</Text>
                    </View>
                  </View>
                ))}
              </Card>
            </Appear>

            <Appear index={3}>
              <Card style={{ gap: space.sm }}>
                <Text variant="heading">Payment methods</Text>
                {data.paymentBreakdown.map((p) => (
                  <Row key={p.method} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                    <Text variant="caption" color={colors.textSecondary}>{p.method === 'COD' ? 'Cash on delivery' : 'Razorpay (online)'} · {p.count} orders</Text>
                    <Text variant="captionStrong">{rupees(p.revenuePaise)}</Text>
                  </Row>
                ))}
              </Card>
            </Appear>

            {data.lowStock.length ? (
              <Appear index={4}>
                <Card style={{ gap: space.sm }}>
                  <Text variant="heading">Low stock at report time</Text>
                  {data.lowStock.slice(0, 8).map((s) => (
                    <Row key={s.variantId} style={{ justifyContent: 'space-between', paddingVertical: 3 }}>
                      <Text variant="caption" style={{ flex: 1 }} numberOfLines={1}>{s.productName} · {s.variantLabel}</Text>
                      <Text variant="captionStrong" color={s.stockQty === 0 ? colors.danger : colors.warning}>{s.stockQty} / {s.lowStockThreshold}</Text>
                    </Row>
                  ))}
                </Card>
              </Appear>
            ) : null}

            <Card style={{ gap: space.sm, backgroundColor: colors.muted, borderWidth: 0 }}>
              <Text variant="bodyStrong">Need a spreadsheet?</Text>
              <Text variant="caption" color={colors.textSecondary}>Excel and PDF exports of this report are available on the web dashboard.</Text>
              <Button
                title="Open web dashboard"
                variant="outline"
                size="sm"
                iconRight={<ExternalLink size={14} color={colors.ink} />}
                onPress={() => void WebBrowser.openBrowserAsync(`${API_BASE}/admin/reports`)}
                style={{ alignSelf: 'flex-start', marginTop: space.xs }}
              />
            </Card>
          </>
        ) : null}
      </View>
    </Screen>
  );
}
