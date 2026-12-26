// Customers: searchable list with order count and lifetime spend.
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Users } from 'lucide-react-native';
import { dateOnly, rupees } from '../../../lib/format';
import { colors, radius, space } from '../../../theme/tokens';
import { EmptyState, PressableScale, Text } from '../../../components/ui';
import { Header, Screen } from '../../../components/ui/screen';
import { Appear, Avatar, ErrorState, FilterChips, LoadingCards, SearchBar, useAdminData } from '../../../components/admin/kit';
import { customerCache } from '../../../components/admin/cache';
import { go } from '../../../components/admin/nav';
import type { CustomerRow } from '../../../components/admin/types';

type Sort = 'RECENT' | 'SPEND' | 'ORDERS';

export default function CustomersScreen() {
  const insets = useSafeAreaInsets();
  const { data, loading, error, refresh, refreshing } = useAdminData<CustomerRow[]>('/api/v1/admin/customers');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('SPEND');

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const base = (data ?? []).filter((c) => !t || `${c.fullName} ${c.email} ${c.phone ?? ''}`.toLowerCase().includes(t));
    return [...base].sort((a, b) =>
      sort === 'SPEND' ? b.totalSpentPaise - a.totalSpentPaise : sort === 'ORDERS' ? b.orderCount - a.orderCount : +new Date(b.createdAt) - +new Date(a.createdAt),
    );
  }, [data, q, sort]);

  return (
    <Screen scroll={false} header={<Header back title="Customers" subtitle={data ? `${data.length} accounts` : undefined} />}>
      <View style={{ paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.sm }}>
        <SearchBar value={q} onChangeText={setQ} placeholder="Name, email or phone" />
        <FilterChips<Sort> value={sort} onChange={setSort} options={[{ value: 'SPEND', label: 'Top spend' }, { value: 'ORDERS', label: 'Most orders' }, { value: 'RECENT', label: 'Newest' }]} />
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
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, paddingBottom: insets.bottom + space.huge, gap: space.sm }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.ink} colors={[colors.ink]} />}
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<EmptyState icon={<Users size={26} color={colors.ink} />} title="No customers found" />}
          renderItem={({ item: c, index }) => (
            <Appear index={index}>
              <PressableScale
                onPress={() => {
                  customerCache.set(c.id, c);
                  go(`/admin/customers/${c.id}`);
                }}
                scaleTo={0.985}
                style={styles.row}
                accessibilityRole="button"
                accessibilityLabel={`${c.fullName}, ${c.orderCount} orders`}
              >
                <Avatar name={c.fullName} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>{c.fullName}</Text>
                  <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>{c.email}</Text>
                  <Text variant="caption" color={colors.textTertiary}>Joined {dateOnly(c.createdAt)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text variant="captionStrong">{rupees(c.totalSpentPaise)}</Text>
                  <Text variant="caption" color={colors.textSecondary}>{c.orderCount} orders</Text>
                </View>
              </PressableScale>
            </Appear>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
