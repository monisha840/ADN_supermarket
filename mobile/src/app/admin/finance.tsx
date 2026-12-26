// Finance & GST: tax slabs (CGST/SGST), gateway fees, refunds and COD cash by rider.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Banknote, CreditCard, Undo2 } from 'lucide-react-native';
import { compactRupees, rupees } from '../../lib/format';
import { colors, radius, space } from '../../theme/tokens';
import { Card, Divider, Row, Skeleton, Text } from '../../components/ui';
import { Header, Screen } from '../../components/ui/screen';
import { Appear, Avatar, ErrorState, IconCircle, KV, ProgressBar, useAdminData } from '../../components/admin/kit';
import { StackedBar, seriesColors } from '../../components/admin/charts';
import type { FinanceData } from '../../components/admin/types';

export default function FinanceScreen() {
  const { data, loading, error, refresh, refreshing } = useAdminData<FinanceData>('/api/v1/admin/finance');
  const t = data?.totals;

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} header={<Header back title="Finance & GST" subtitle="Delivered and paid orders" />}>
      {loading && !data ? (
        <View style={{ gap: space.md }}>
          <Skeleton height={170} radius={radius.xl} />
          <Skeleton height={240} radius={radius.xl} />
          <Skeleton height={200} radius={radius.xl} />
        </View>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : data && t ? (
        <View style={{ gap: space.lg }}>
          <Appear>
            <View style={styles.hero}>
              <Text variant="micro" color="rgba(255,255,255,0.6)">GROSS SALES</Text>
              <Text variant="display" color={colors.white}>{rupees(t.grossPaise)}</Text>
              <Row gap={space.xl} style={{ marginTop: space.sm }}>
                <View>
                  <Text variant="micro" color="rgba(255,255,255,0.6)">TAXABLE VALUE</Text>
                  <Text variant="bodyStrong" color={colors.white}>{compactRupees(t.taxablePaise)}</Text>
                </View>
                <View>
                  <Text variant="micro" color="rgba(255,255,255,0.6)">GST COLLECTED</Text>
                  <Text variant="bodyStrong" color={colors.brand}>{compactRupees(t.totalGstPaise)}</Text>
                </View>
              </Row>
            </View>
          </Appear>

          <Appear index={1}>
            <Card style={{ gap: space.md }}>
              <Text variant="heading">GST by slab</Text>
              <StackedBar segments={data.gstSlabs.map((s, i) => ({ value: s.grossPaise, color: seriesColors[i] }))} />
              {data.gstSlabs.map((s, i) => (
                <View key={s.gstRatePercent} style={styles.slab}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Row gap={6}>
                      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: seriesColors[i] }} />
                      <Text variant="bodyStrong">{s.gstRatePercent}% slab</Text>
                    </Row>
                    <Text variant="captionStrong">{rupees(s.grossPaise)}</Text>
                  </Row>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text variant="caption" color={colors.textTertiary}>{s.unitsSold} units · taxable {rupees(s.taxablePaise)}</Text>
                  </Row>
                  {s.totalGstPaise > 0 ? (
                    <Row gap={space.md}>
                      <Text variant="caption" color={colors.textSecondary}>CGST {rupees(s.cgstPaise)}</Text>
                      <Text variant="caption" color={colors.textSecondary}>SGST {rupees(s.sgstPaise)}</Text>
                      <Text variant="captionStrong" style={{ marginLeft: 'auto' }}>{rupees(s.totalGstPaise)}</Text>
                    </Row>
                  ) : (
                    <Text variant="caption" color={colors.success}>Exempt — no GST</Text>
                  )}
                </View>
              ))}
            </Card>
          </Appear>

          <Appear index={2}>
            <Card style={{ gap: space.md }}>
              <Text variant="heading">Payments & refunds</Text>
              <Row gap={space.md}>
                <IconCircle bg={colors.infoSoft}><CreditCard size={18} color={colors.info} /></IconCircle>
                <View style={{ flex: 1 }}>
                  <Text variant="captionStrong">Razorpay settlements</Text>
                  <Text variant="caption" color={colors.textSecondary}>{t.razorpayOrderCount} orders · est. fee {rupees(t.estGatewayFeePaise)}</Text>
                </View>
                <Text variant="captionStrong">{rupees(t.razorpayGrossPaise)}</Text>
              </Row>
              <Row gap={space.md}>
                <IconCircle bg={colors.dangerSoft}><Undo2 size={18} color={colors.danger} /></IconCircle>
                <View style={{ flex: 1 }}>
                  <Text variant="captionStrong">Refunds</Text>
                  <Text variant="caption" color={colors.textSecondary}>{t.refundsCount} refunds issued</Text>
                </View>
                <Text variant="captionStrong" color={colors.danger}>−{rupees(t.refundsPaise)}</Text>
              </Row>
              <Divider />
              <Row gap={space.md}>
                <IconCircle bg={colors.successSoft}><Banknote size={18} color={colors.success} /></IconCircle>
                <View style={{ flex: 1, gap: 6 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text variant="captionStrong">Cash on delivery</Text>
                    <Text variant="caption" color={colors.textSecondary}>{Math.round((t.codCollectedPaise / ((t.codCollectedPaise + t.codPendingPaise) || 1)) * 100)}% collected</Text>
                  </Row>
                  <ProgressBar value={t.codCollectedPaise / ((t.codCollectedPaise + t.codPendingPaise) || 1)} color={colors.success} />
                </View>
              </Row>
              <KV label="Collected" value={rupees(t.codCollectedPaise)} color={colors.success} />
              <KV label="Pending with riders" value={rupees(t.codPendingPaise)} color={t.codPendingPaise > 0 ? colors.warning : colors.ink} />
            </Card>
          </Appear>

          <Appear index={3}>
            <Card style={{ gap: space.md }}>
              <Text variant="heading">COD cash by rider</Text>
              {data.codByDriver.map((d) => (
                <Row key={d.driverId} gap={space.md}>
                  <Avatar name={d.driverName} size={36} />
                  <View style={{ flex: 1 }}>
                    <Text variant="captionStrong" numberOfLines={1}>{d.driverName}</Text>
                    <Text variant="caption" color={colors.textTertiary} numberOfLines={1}>{d.codOrderCount} COD orders · {d.vehicleNumber}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text variant="captionStrong">{rupees(d.codCollectedPaise)}</Text>
                    {d.codPendingPaise > 0 ? <Text variant="caption" color={colors.warning}>{rupees(d.codPendingPaise)} pending</Text> : <Text variant="caption" color={colors.success}>Settled</Text>}
                  </View>
                </Row>
              ))}
            </Card>
          </Appear>
          <Text variant="caption" color={colors.textTertiary} center>GSTR-1 CSV export is available on the web dashboard.</Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.ink, borderRadius: radius.xl, padding: space.xl, gap: 4 },
  slab: { gap: 4, paddingVertical: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
