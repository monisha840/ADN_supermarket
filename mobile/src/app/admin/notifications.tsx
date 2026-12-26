// WhatsApp notification log (outbox) + connection panel (owner) or explanation (demo).
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BellOff, RotateCw, Smartphone } from 'lucide-react-native';
import { useAuth } from '../../context/auth';
import { api } from '../../lib/api';
import { dateTime, titleCase } from '../../lib/format';
import { colors, fonts, radius, space } from '../../theme/tokens';
import { Badge, Button, Card, EmptyState, PressableScale, Row, Text } from '../../components/ui';
import { Header, Screen } from '../../components/ui/screen';
import { Appear, Callout, ErrorState, FilterChips, LoadingCards, Sheet, StatStrip, useAdminAction, useAdminData, KV } from '../../components/admin/kit';
import { WhatsAppPanel } from '../../components/admin/WhatsAppPanel';
import { go } from '../../components/admin/nav';
import type { NotificationEvent, NotificationsData } from '../../components/admin/types';

const EVENT_LABEL: Record<string, string> = {
  ORDER_PLACED_OWNER: 'New order → owner',
  ORDER_CONFIRMED_CUSTOMER: 'Order confirmed → customer',
  ORDER_STATUS_UPDATED_CUSTOMER: 'Status update → customer',
};

function statusBadge(s: string) {
  if (s === 'SENT') return { label: 'Sent', tone: 'success' as const };
  if (s === 'MOCK_LOGGED') return { label: 'Mock — not sent', tone: 'warning' as const };
  if (s === 'PENDING') return { label: 'Pending', tone: 'info' as const };
  return { label: titleCase(s), tone: 'danger' as const };
}

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const { isDemo } = useAuth();
  const run = useAdminAction();
  const { data, loading, error, refresh, refreshing, reload } = useAdminData<NotificationsData>('/api/v1/admin/notifications');
  const [filter, setFilter] = useState<'ALL' | 'SENT' | 'MOCK_LOGGED' | 'FAILED'>('ALL');
  const [sel, setSel] = useState<NotificationEvent | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const rows = useMemo(() => {
    const ev = data?.events ?? [];
    if (filter === 'ALL') return ev;
    if (filter === 'FAILED') return ev.filter((e) => e.status !== 'SENT' && e.status !== 'MOCK_LOGGED');
    return ev.filter((e) => e.status === filter);
  }, [data, filter]);

  const count = (fn: (e: NotificationEvent) => boolean) => (data?.events ?? []).filter(fn).length;

  const retry = async (e: NotificationEvent) => {
    setBusy(e.id);
    const ok = await run(() => api(`/api/v1/admin/notifications/${e.id}/retry`, { method: 'POST' }), 'Notification retry dispatched');
    setBusy(null);
    if (ok) {
      setSel(null);
      void reload();
    }
  };

  const header = (
    <View style={{ gap: space.md, marginBottom: space.xs }}>
      {isDemo ? (
        <Card style={{ gap: space.sm }}>
          <Row gap={6}>
            <Smartphone size={16} color={colors.ink} />
            <Text variant="heading">WhatsApp connection (Evolution Go)</Text>
          </Row>
          <Text variant="caption" color={colors.textSecondary}>
            The store owner links the shop’s WhatsApp number here by scanning a QR code; order confirmations and status updates are then sent from that number through a self-hosted Evolution Go server.
            Connecting, unlinking and test messages are hidden in the demo. Messages to sample customers are logged below as “Mock — not sent”.
          </Text>
        </Card>
      ) : (
        <WhatsAppPanel />
      )}
      {data && !data.liveConfigured ? (
        <Callout
          title="Mock adapter active"
          message="No live WhatsApp provider is configured. Events are safely recorded with status MOCK_LOGGED and are never falsely marked as delivered."
        />
      ) : null}
      <StatStrip
        items={[
          { label: 'Sent', value: count((e) => e.status === 'SENT'), color: colors.success },
          { label: 'Mock (sample numbers)', value: count((e) => e.status === 'MOCK_LOGGED'), color: colors.warning },
          { label: 'Failed', value: count((e) => e.status !== 'SENT' && e.status !== 'MOCK_LOGGED'), color: colors.danger },
        ]}
      />
      <FilterChips
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'ALL', label: 'All', count: data?.events.length },
          { value: 'SENT', label: 'Sent' },
          { value: 'MOCK_LOGGED', label: 'Mock' },
          { value: 'FAILED', label: 'Failed' },
        ]}
      />
    </View>
  );

  return (
    <Screen scroll={false} header={<Header back title="WhatsApp Log" subtitle={data ? `Mode: ${data.mode}` : 'Notification outbox'} />}>
      {loading && !data ? (
        <View style={{ padding: space.lg }}>
          <LoadingCards count={5} height={60} />
        </View>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(e) => e.id}
          ListHeaderComponent={header}
          contentContainerStyle={{ padding: space.lg, paddingTop: 0, paddingBottom: insets.bottom + space.huge, gap: space.sm }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.ink} colors={[colors.ink]} />}
          initialNumToRender={10}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<EmptyState icon={<BellOff size={26} color={colors.ink} />} title="No notification events" message="Placing or updating an order creates outbox entries automatically." />}
          renderItem={({ item: e, index }) => {
            const b = statusBadge(e.status);
            return (
              <Appear index={index}>
                <PressableScale onPress={() => setSel(e)} scaleTo={0.985} style={styles.row} accessibilityRole="button" accessibilityLabel={`${EVENT_LABEL[e.eventType] ?? e.eventType}, ${b.label}`}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text variant="captionStrong" numberOfLines={1}>{EVENT_LABEL[e.eventType] ?? titleCase(e.eventType)}</Text>
                    <Text variant="caption" color={colors.textTertiary} numberOfLines={1}>
                      <Text variant="caption" color={colors.textSecondary} style={{ fontFamily: fonts.mono }}>{e.recipientPhone}</Text> · {e.adapterMode} · {dateTime(e.createdAt)}
                    </Text>
                  </View>
                  <Badge label={b.label} tone={b.tone} />
                </PressableScale>
              </Appear>
            );
          }}
        />
      )}

      <Sheet visible={!!sel} onClose={() => setSel(null)} title={sel ? (EVENT_LABEL[sel.eventType] ?? titleCase(sel.eventType)) : undefined} subtitle={sel ? dateTime(sel.createdAt) : undefined}>
        {sel ? (
          <>
            {sel.templatePayload?.text ? (
              <View style={styles.bubble}>
                <Text variant="caption">{sel.templatePayload.text}</Text>
              </View>
            ) : null}
            <View>
              <KV label="Status" value={statusBadge(sel.status).label} />
              <KV label="Recipient" value={sel.recipientPhone} mono />
              <KV label="Adapter" value={sel.adapterMode} />
              <KV label="Template" value={sel.templateName} mono />
              <KV label="Attempts" value={String(sel.attemptCount)} />
              {sel.lastError ? <KV label="Note" value={sel.lastError} /> : null}
            </View>
            <Row>
              {sel.orderId ? (
                <Button
                  title="Open order"
                  variant="outline"
                  onPress={() => {
                    const id = sel.orderId;
                    setSel(null);
                    go(`/admin/orders/${id}`);
                  }}
                  style={{ flex: 1 }}
                />
              ) : null}
              {sel.status !== 'SENT' && !isDemo ? (
                <Button title="Retry" variant="dark" icon={<RotateCw size={16} color={colors.white} />} loading={busy === sel.id} onPress={() => void retry(sel)} style={{ flex: 1 }} />
              ) : null}
            </Row>
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  bubble: { alignSelf: 'flex-start', backgroundColor: '#DCF8C6', padding: space.md, borderRadius: radius.md, borderTopLeftRadius: 4, maxWidth: '92%' },
});
