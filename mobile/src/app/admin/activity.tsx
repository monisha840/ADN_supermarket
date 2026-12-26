// Activity log: audit trail of admin actions with before/after details.
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { History } from 'lucide-react-native';
import { dateTime, relativeTime, titleCase } from '../../lib/format';
import { colors, fonts, radius, space } from '../../theme/tokens';
import { EmptyState, PressableScale, Row, Text } from '../../components/ui';
import { Header, Screen } from '../../components/ui/screen';
import { Appear, Avatar, ErrorState, FilterChips, KV, LoadingCards, Sheet, useAdminData } from '../../components/admin/kit';
import type { ActivityRow } from '../../components/admin/types';

function Json({ label, value }: { label: string; value: unknown }) {
  if (value == null) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="micro" color={colors.textSecondary}>{label}</Text>
      <View style={styles.code}>
        <Text variant="caption" style={{ fontFamily: fonts.mono, fontSize: 12 }} color={colors.inkSoft}>
          {JSON.stringify(value, null, 2)}
        </Text>
      </View>
    </View>
  );
}

export default function ActivityScreen() {
  const insets = useSafeAreaInsets();
  const { data, loading, error, refresh, refreshing } = useAdminData<ActivityRow[]>('/api/v1/admin/activity-logs');
  const [entity, setEntity] = useState('ALL');
  const [sel, setSel] = useState<ActivityRow | null>(null);

  const entities = useMemo(() => {
    const m = new Map<string, number>();
    (data ?? []).forEach((a) => m.set(a.entityType, (m.get(a.entityType) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [data]);
  const rows = useMemo(() => (data ?? []).filter((a) => entity === 'ALL' || a.entityType === entity), [data, entity]);

  return (
    <Screen scroll={false} header={<Header back title="Activity Log" subtitle={data ? `Last ${data.length} admin actions` : 'Audit trail'} />}>
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <FilterChips value={entity} onChange={setEntity} options={[{ value: 'ALL', label: 'Everything' }, ...entities.map(([e, n]) => ({ value: e, label: titleCase(e), count: n }))]} />
      </View>
      {loading && !data ? (
        <View style={{ padding: space.lg }}>
          <LoadingCards count={6} height={60} />
        </View>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(a) => a.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, paddingBottom: insets.bottom + space.huge }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.ink} colors={[colors.ink]} />}
          initialNumToRender={14}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<EmptyState icon={<History size={26} color={colors.ink} />} title="No activity yet" />}
          renderItem={({ item: a, index }) => (
            <Appear index={index}>
              <PressableScale onPress={() => setSel(a)} scaleTo={0.985} style={styles.row} accessibilityRole="button" accessibilityLabel={`${titleCase(a.action)} by ${a.actorName ?? 'System'}`}>
                <View style={{ alignItems: 'center', alignSelf: 'stretch' }}>
                  <View style={[styles.dot, index === 0 && { backgroundColor: colors.brand, borderColor: colors.brand }]} />
                  {index < rows.length - 1 ? <View style={styles.line} /> : null}
                </View>
                <View style={{ flex: 1, paddingBottom: space.lg, gap: 2 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text variant="captionStrong" style={{ flex: 1 }} numberOfLines={1}>{titleCase(a.action)}</Text>
                    <Text variant="caption" color={colors.textTertiary}>{relativeTime(a.createdAt)}</Text>
                  </Row>
                  <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>
                    {a.actorName ?? 'System'} · {titleCase(a.entityType)}
                  </Text>
                </View>
              </PressableScale>
            </Appear>
          )}
        />
      )}

      <Sheet visible={!!sel} onClose={() => setSel(null)} title={sel ? titleCase(sel.action) : undefined} subtitle={sel ? dateTime(sel.createdAt) : undefined}>
        {sel ? (
          <>
            <Row gap={space.md}>
              <Avatar name={sel.actorName ?? 'System'} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{sel.actorName ?? 'System'}</Text>
                {sel.actorEmail ? <Text variant="caption" color={colors.textSecondary}>{sel.actorEmail}</Text> : null}
              </View>
            </Row>
            <View>
              <KV label="Entity" value={titleCase(sel.entityType)} />
              {sel.entityId ? <KV label="ID" value={sel.entityId.slice(0, 18)} mono /> : null}
            </View>
            <Json label="BEFORE" value={sel.beforeJson} />
            <Json label="AFTER" value={sel.afterJson} />
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md },
  dot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.borderStrong, backgroundColor: colors.surface, marginTop: 3 },
  line: { width: 2, flex: 1, backgroundColor: colors.border, marginTop: 2 },
  code: { backgroundColor: colors.muted, borderRadius: radius.md, padding: space.md },
});
