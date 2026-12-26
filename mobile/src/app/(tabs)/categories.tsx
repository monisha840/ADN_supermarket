// All departments, as large photo cards.
import React from 'react';
import { FlatList, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { ChevronRight, LayoutGrid, Search } from 'lucide-react-native';
import { PressableScale, Skeleton, Text } from '../../components/ui';
import { IconButton } from '../../components/ui/screen';
import { colors, radius, space } from '../../theme/tokens';
import type { Category } from '../../lib/types';
import { useQuery } from '../../components/shop/data';
import { ErrorState, ProductImage } from '../../components/shop/kit';
import { gridColumns, tileWidth } from '../../lib/layout';

export default function CategoriesScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const q = useQuery<Category[]>('/api/v1/categories');
  const cols = gridColumns(width, 150);
  const colW = tileWidth(width, cols);
  const total = (q.data ?? []).reduce((s, c) => s + c.productCount, 0);

  const header = (
    <View style={{ paddingTop: insets.top + space.md, paddingBottom: space.lg }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1 }}>
          <Text variant="display">Categories</Text>
          <Text variant="caption" color={colors.textSecondary}>
            {q.data ? `${q.data.length} departments · ${total} products` : 'Fresh, pantry and home essentials'}
          </Text>
        </View>
        <IconButton icon={<Search size={20} color={colors.ink} />} label="Search products" onPress={() => router.push('/search')} />
      </View>
      <PressableScale onPress={() => router.push('/catalog')} style={styles.allCard} accessibilityRole="button" accessibilityLabel="Browse all products">
        <View style={styles.allIcon}>
          <LayoutGrid size={20} color={colors.brand} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">All products</Text>
          <Text variant="caption" color={colors.textSecondary}>Browse every aisle with filters</Text>
        </View>
        <ChevronRight size={18} color={colors.textTertiary} />
      </PressableScale>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <FlatList
        data={q.data ?? []}
        keyExtractor={(c) => c.id}
        key={`grid-${cols}`}
        numColumns={cols}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.huge, gap: space.md }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refresh} tintColor={colors.ink} colors={[colors.ink]} />}
        ListEmptyComponent={
          q.loading ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} width={colW} height={colW * 0.95} radius={radius.xl} />
              ))}
            </View>
          ) : q.error ? (
            <ErrorState message={q.error} offline={q.offline} onRetry={q.refresh} />
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 35).springify().damping(18)} style={{ width: colW }}>
            <PressableScale
              onPress={() => router.push(`/catalog?category=${item.slug}`)}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.productCount} items`}
              style={styles.card}
            >
              <View style={{ height: colW * 0.72 }}>
                <ProductImage src={item.imageUrl} style={{ width: '100%', height: '100%' }} label={item.name} />
              </View>
              <View style={{ padding: space.md }}>
                <Text variant="bodyStrong" numberOfLines={1}>{item.name}</Text>
                <Text variant="caption" color={colors.textSecondary}>
                  {item.productCount} {item.productCount === 1 ? 'item' : 'items'}
                </Text>
              </View>
            </PressableScale>
          </Animated.View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  allCard: {
    marginTop: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  allIcon: { width: 42, height: 42, borderRadius: radius.md, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
});
