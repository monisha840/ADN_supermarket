// Product listing: category, search query and filters map 1:1 to GET /api/v1/products
// (q, category, sort, inStock, minDiscount, maxPrice), same as the website catalogue.
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { PackageSearch, Search, SlidersHorizontal } from 'lucide-react-native';
import { Button, Chip, EmptyState, PressableScale, Text, haptic } from '../components/ui';
import { Header, IconButton } from '../components/ui/screen';
import { colors, radius, space } from '../theme/tokens';
import type { Category, ProductSummary } from '../lib/types';
import { AISLE_SUBCATEGORIES, useQuery } from '../components/shop/data';
import { ErrorState, GridSkeleton, Sheet } from '../components/shop/kit';
import { ProductCard } from '../components/shop/ProductCard';
import { gridColumns, tileWidth } from '../lib/layout';

const SORTS = [
  { id: 'popular', label: 'Popular' },
  { id: 'price_asc', label: 'Price: low to high' },
  { id: 'price_desc', label: 'Price: high to low' },
  { id: 'newest', label: 'Newest' },
];
const DISCOUNTS = ['', '10', '15', '20'];
const PRICES = ['', '100', '250', '500', '1000'];

type Params = { category?: string; q?: string; sort?: string; minDiscount?: string; maxPrice?: string; inStock?: string; title?: string };

export default function CatalogScreen() {
  const params = useLocalSearchParams<Params>();
  const { width } = useWindowDimensions();
  const cols = gridColumns(width, 168);
  const colW = tileWidth(width, cols);

  const [category, setCategory] = useState(params.category ?? 'all');
  const [sort, setSort] = useState(params.sort ?? 'popular');
  const [minDiscount, setMinDiscount] = useState(params.minDiscount ?? '');
  const [maxPrice, setMaxPrice] = useState(params.maxPrice ?? '');
  const [inStock, setInStock] = useState(params.inStock === 'true');
  const [sub, setSub] = useState('All');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const q = params.q ?? '';

  const categories = useQuery<Category[]>('/api/v1/categories');
  const path = useMemo(() => {
    const parts: string[] = [];
    const set = (k: string, v: string) => parts.push(`${k}=${encodeURIComponent(v)}`);
    if (q) set('q', q);
    if (category && category !== 'all') set('category', category);
    if (sort) set('sort', sort);
    if (inStock) set('inStock', 'true');
    if (minDiscount) set('minDiscount', minDiscount);
    if (maxPrice) set('maxPrice', maxPrice);
    return `/api/v1/products?${parts.join('&')}`;
  }, [q, category, sort, inStock, minDiscount, maxPrice]);
  const products = useQuery<ProductSummary[]>(path);

  const subs = useMemo(() => AISLE_SUBCATEGORIES[category] ?? [], [category]);
  const shown = useMemo(() => {
    const rows = products.data ?? [];
    const def = subs.find((s) => s.label === sub);
    if (sub === 'All' || !def) return rows;
    return rows.filter((p) => {
      const hay = `${p.name} ${p.shortDescription ?? ''} ${p.description ?? ''}`.toLowerCase();
      return def.keywords.some((k) => hay.includes(k));
    });
  }, [products.data, sub, subs]);

  const activeCat = (categories.data ?? []).find((c) => c.slug === category);
  const title = q ? `“${q}”` : params.title ?? (category === 'all' ? 'All products' : activeCat?.name ?? 'Products');
  const filterCount = (sort !== 'popular' ? 1 : 0) + (minDiscount ? 1 : 0) + (maxPrice ? 1 : 0) + (inStock ? 1 : 0);

  const selectCategory = (slug: string) => {
    setCategory(slug);
    setSub('All');
  };
  const reset = () => {
    setSort('popular');
    setMinDiscount('');
    setMaxPrice('');
    setInStock(false);
  };

  const listHeader = (
    <View style={{ marginHorizontal: -space.lg, paddingBottom: space.md }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm }}>
        <Chip label="All" active={category === 'all'} onPress={() => selectCategory('all')} />
        {(categories.data ?? []).map((c) => (
          <Chip key={c.id} label={c.name} active={category === c.slug} onPress={() => selectCategory(c.slug)} />
        ))}
      </ScrollView>
      {subs.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.sm, marginTop: space.sm }}>
          {['All', ...subs.map((s) => s.label)].map((label) => (
            <PressableScale
              key={label}
              hapticOnPress={false}
              onPress={() => {
                haptic.select();
                setSub(label);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: sub === label }}
              style={[styles.subChip, sub === label && styles.subChipActive]}
            >
              <Text variant="caption" color={sub === label ? colors.ink : colors.textSecondary} style={sub === label ? { fontFamily: 'PlusJakartaSans_700Bold' } : undefined}>
                {label}
              </Text>
            </PressableScale>
          ))}
        </ScrollView>
      ) : null}
      <View style={styles.resultRow}>
        <Text variant="caption" color={colors.textSecondary}>
          {products.loading && !products.data ? 'Loading…' : `${shown.length} ${shown.length === 1 ? 'item' : 'items'}`}
        </Text>
        <PressableScale onPress={() => setFiltersOpen(true)} accessibilityRole="button" accessibilityLabel="Sort and filter" style={styles.filterBtn}>
          <SlidersHorizontal size={14} color={colors.ink} />
          <Text variant="captionStrong">Sort & filter{filterCount ? ` · ${filterCount}` : ''}</Text>
        </PressableScale>
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Header
        back
        title={title}
        subtitle={q && category !== 'all' ? activeCat?.name : undefined}
        right={<IconButton icon={<Search size={20} color={colors.ink} />} label="Search products" onPress={() => router.push('/search')} />}
      />
      <FlatList
        data={products.loading && !products.data ? [] : shown}
        keyExtractor={(p) => p.id}
        key={`grid-${cols}`}
        numColumns={cols}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.huge, gap: space.md }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={listHeader}
        initialNumToRender={6}
        windowSize={7}
        refreshControl={<RefreshControl refreshing={products.refreshing} onRefresh={products.refresh} tintColor={colors.ink} colors={[colors.ink]} />}
        ListEmptyComponent={
          products.loading ? (
            <GridSkeleton columnWidth={colW} />
          ) : products.error ? (
            <ErrorState message={products.error} offline={products.offline} onRetry={products.refresh} />
          ) : (
            <EmptyState
              icon={<PackageSearch size={26} color={colors.ink} />}
              title="Nothing here yet"
              message={q ? `We couldn’t find products for “${q}”. Try a different word or clear filters.` : 'Try another aisle or clear your filters.'}
              action={filterCount || sub !== 'All' ? <Button title="Clear filters" variant="dark" size="sm" onPress={() => { reset(); setSub('All'); }} /> : undefined}
            />
          )
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={index < 8 ? FadeInDown.delay(index * 35).springify().damping(18) : undefined}>
            <ProductCard product={item} width={colW} />
          </Animated.View>
        )}
      />

      <Sheet
        visible={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Sort & filter"
        footer={
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Button title="Reset" variant="outline" onPress={reset} style={{ flex: 1 }} />
            <Button title="Show results" variant="dark" onPress={() => setFiltersOpen(false)} style={{ flex: 2 }} />
          </View>
        }
      >
        <Text variant="captionStrong" color={colors.textSecondary} style={styles.sheetLabel}>SORT BY</Text>
        <View style={styles.wrap}>
          {SORTS.map((s) => (
            <Chip key={s.id} label={s.label} active={sort === s.id} onPress={() => setSort(s.id)} />
          ))}
        </View>
        <Text variant="captionStrong" color={colors.textSecondary} style={styles.sheetLabel}>DISCOUNT</Text>
        <View style={styles.wrap}>
          {DISCOUNTS.map((d) => (
            <Chip key={d || 'any'} label={d ? `${d}% off or more` : 'Any'} active={minDiscount === d} onPress={() => setMinDiscount(d)} />
          ))}
        </View>
        <Text variant="captionStrong" color={colors.textSecondary} style={styles.sheetLabel}>PRICE</Text>
        <View style={styles.wrap}>
          {PRICES.map((p) => (
            <Chip key={p || 'any'} label={p ? `Under ₹${Number(p).toLocaleString('en-IN')}` : 'Any'} active={maxPrice === p} onPress={() => setMaxPrice(p)} />
          ))}
        </View>
        <Text variant="captionStrong" color={colors.textSecondary} style={styles.sheetLabel}>AVAILABILITY</Text>
        <View style={styles.wrap}>
          <Chip label="All items" active={!inStock} onPress={() => setInStock(false)} />
          <Chip label="In stock only" active={inStock} onPress={() => setInStock(true)} />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  subChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.muted },
  subChipActive: { backgroundColor: colors.brandSoft },
  resultRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, marginTop: space.md },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  sheetLabel: { marginTop: space.lg, marginBottom: space.sm, letterSpacing: 0.6 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
