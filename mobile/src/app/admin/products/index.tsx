// Products & stock: search, filters, active toggle, quick stock adjustment, create.
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { PackageSearch, Plus, Star } from 'lucide-react-native';
import { api, imageUrl } from '../../../lib/api';
import { rupees } from '../../../lib/format';
import { colors, radius, space } from '../../../theme/tokens';
import { Badge, Button, EmptyState, PressableScale, Row, Text } from '../../../components/ui';
import { Header, Screen } from '../../../components/ui/screen';
import { Appear, ErrorState, FilterChips, LoadingCards, SearchBar, Toggle, useAdminAction, useAdminData } from '../../../components/admin/kit';
import { StockSheet, type StockTarget } from '../../../components/admin/StockSheet';
import { productCache } from '../../../components/admin/cache';
import { go } from '../../../components/admin/nav';
import type { AdminCategory, AdminProduct } from '../../../components/admin/types';

type StatusFilter = 'ALL' | 'ACTIVE' | 'HIDDEN' | 'LOW' | 'FEATURED';

function ProductRow({ p, index, onToggle, onStock }: { p: AdminProduct; index: number; onToggle: () => void; onStock: (t: StockTarget) => void }) {
  const prices = p.variants.map((v) => v.sellingPricePaise);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const stock = p.variants.reduce((s, v) => s + v.stockQty, 0);
  const low = p.variants.filter((v) => v.isActive && v.stockQty <= v.lowStockThreshold);
  return (
    <Appear index={index}>
      <View style={[styles.card, !p.isActive && { opacity: 0.7 }]}>
        <PressableScale
          onPress={() => {
            productCache.set(p.id, p);
            go(`/admin/products/${p.id}`);
          }}
          scaleTo={0.985}
          style={styles.top}
          accessibilityRole="button"
          accessibilityLabel={`Edit ${p.name}`}
        >
          <View style={styles.thumb}>
            {p.imageUrl ? <Image source={{ uri: imageUrl(p.imageUrl) }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} /> : null}
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Row gap={4}>
              {p.isFeatured ? <Star size={12} color={colors.brandPressed} fill={colors.brand} /> : null}
              <Text variant="caption" color={colors.textTertiary} numberOfLines={1}>{p.categoryName}</Text>
            </Row>
            <Text variant="bodyStrong" numberOfLines={2}>{p.name}</Text>
            <Text variant="captionStrong" color={colors.inkSoft}>
              {min === max ? rupees(min) : `${rupees(min)} – ${rupees(max)}`}
              <Text variant="caption" color={colors.textTertiary}>  ·  {p.variants.length} sizes · {p.soldCount} sold</Text>
            </Text>
          </View>
          <Toggle value={p.isActive} onValueChange={onToggle} label={p.isActive ? `Hide ${p.name}` : `Show ${p.name}`} />
        </PressableScale>
        <View style={styles.variants}>
          {p.variants.map((v) => {
            const isLow = v.stockQty <= v.lowStockThreshold;
            return (
              <PressableScale
                key={v.id}
                onPress={() => onStock({ variantId: v.id, productName: p.name, label: v.label, sku: v.sku, stockQty: v.stockQty })}
                scaleTo={0.97}
                style={[styles.variant, isLow && { borderColor: v.stockQty === 0 ? '#FCA5A5' : '#FCD34D', backgroundColor: v.stockQty === 0 ? colors.dangerSoft : colors.warningSoft }]}
                accessibilityRole="button"
                accessibilityLabel={`Adjust stock for ${v.label}, ${v.stockQty} in stock`}
              >
                <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>{v.label}</Text>
                <Text variant="captionStrong" color={v.stockQty === 0 ? colors.danger : isLow ? colors.warning : colors.ink}>
                  {v.stockQty} in stock
                </Text>
              </PressableScale>
            );
          })}
        </View>
        {low.length === 0 && stock > 0 ? null : (
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
            <Badge label={stock === 0 ? 'Out of stock' : `${low.length} low-stock size${low.length > 1 ? 's' : ''}`} tone={stock === 0 ? 'danger' : 'warning'} />
          </View>
        )}
      </View>
    </Appear>
  );
}

export default function ProductsScreen() {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('ALL');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [stockTarget, setStockTarget] = useState<StockTarget | null>(null);
  const run = useAdminAction();
  const { data, setData, loading, error, refresh, refreshing, reload } = useAdminData<AdminProduct[]>(`/api/v1/admin/products${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
  const cats = useAdminData<AdminCategory[]>('/api/v1/admin/categories');

  const list = useMemo(() => {
    let rows = data ?? [];
    if (cat !== 'ALL') rows = rows.filter((p) => p.categoryId === cat);
    if (status === 'ACTIVE') rows = rows.filter((p) => p.isActive);
    if (status === 'HIDDEN') rows = rows.filter((p) => !p.isActive);
    if (status === 'FEATURED') rows = rows.filter((p) => p.isFeatured);
    if (status === 'LOW') rows = rows.filter((p) => p.variants.some((v) => v.stockQty <= v.lowStockThreshold));
    return rows;
  }, [data, cat, status]);

  const lowCount = (data ?? []).filter((p) => p.variants.some((v) => v.stockQty <= v.lowStockThreshold)).length;

  const toggle = async (p: AdminProduct) => {
    if (!data) return;
    const snapshot = data;
    setData(data.map((x) => (x.id === p.id ? { ...x, isActive: !x.isActive } : x)));
    const ok = await run(() => api(`/api/v1/admin/products/${p.id}/toggle`, { method: 'PATCH' }), p.isActive ? `${p.name} hidden from the shop` : `${p.name} is live`);
    if (!ok) setData(snapshot);
  };

  const onStockDone = (variantId: string, stockQty: number) => {
    setData((rows) => rows?.map((p) => ({ ...p, variants: p.variants.map((v) => (v.id === variantId ? { ...v, stockQty } : v)) })) ?? rows);
    void reload();
  };

  return (
    <Screen
      scroll={false}
      header={
        <Header
          back
          title="Products & Stock"
          subtitle={data ? `${data.length} products · ${data.reduce((s, p) => s + p.variants.length, 0)} SKUs` : 'Loading…'}
        />
      }
    >
      <View style={{ paddingHorizontal: space.lg, gap: space.sm, paddingBottom: space.sm }}>
        <SearchBar value={text} onChangeText={setText} onSubmit={() => setQ(text)} placeholder="Search products or categories" />
        <FilterChips<StatusFilter>
          value={status}
          onChange={setStatus}
          options={[
            { value: 'ALL', label: 'All' },
            { value: 'LOW', label: 'Low stock', count: lowCount },
            { value: 'ACTIVE', label: 'Live' },
            { value: 'HIDDEN', label: 'Hidden' },
            { value: 'FEATURED', label: 'Featured' },
          ]}
        />
        <FilterChips value={cat} onChange={setCat} options={[{ value: 'ALL', label: 'All categories' }, ...(cats.data ?? []).map((c) => ({ value: c.id, label: c.name }))]} />
      </View>
      {loading && !data ? (
        <View style={{ padding: space.lg }}>
          <LoadingCards count={4} />
        </View>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(p) => p.id}
          renderItem={({ item, index }) => <ProductRow p={item} index={index} onToggle={() => void toggle(item)} onStock={setStockTarget} />}
          contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, paddingBottom: insets.bottom + 100, gap: space.md }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.ink} colors={[colors.ink]} />}
          initialNumToRender={6}
          windowSize={7}
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<EmptyState icon={<PackageSearch size={26} color={colors.ink} />} title="No products found" message="Try another search or filter." />}
        />
      )}
      <View style={[styles.fab, { bottom: insets.bottom + space.lg }]} pointerEvents="box-none">
        <Button title="New product" icon={<Plus size={18} color={colors.ink} />} onPress={() => go('/admin/products/new')} style={{ paddingHorizontal: space.xxl }} />
      </View>
      <StockSheet target={stockTarget} onClose={() => setStockTarget(null)} onDone={onStockDone} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  thumb: { width: 60, height: 60, borderRadius: 14, backgroundColor: colors.muted, overflow: 'hidden' },
  variants: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingHorizontal: space.lg, paddingBottom: space.md },
  variant: { paddingHorizontal: space.md, paddingVertical: 8, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, gap: 1, minWidth: 104 },
  fab: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
});
