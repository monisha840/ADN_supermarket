// Home, server-driven: GET /api/v1/app/layout decides which sections appear, their order, titles and
// which aisles each product rail shows (see components/shop/layout.ts). Product, banner, coupon and
// category data comes live from the same API as the website.
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Clock, Search, Zap } from 'lucide-react-native';
import { PressableScale, Text } from '../../components/ui';
import { colors, radius, space } from '../../theme/tokens';
import { useAuth } from '../../context/auth';
import { useCart } from '../../context/cart';
import { rupees } from '../../lib/format';
import type { Category, OrderRecord, ProductSummary, PublicCoupon } from '../../lib/types';
import { appHrefFromWeb, nextDeliveryBadge, useQuery, type PromoBanner } from '../../components/shop/data';
import { CategoryTile, CouponTicket, ProductRail, PromoCarousel, SectionTitle, bannersToSlides, type PromoSlide } from '../../components/shop/sections';
import { ErrorState } from '../../components/shop/kit';
import { useHomeLayout, type HomeSection, type RailSource } from '../../components/shop/layout';

function greeting(now: Date) {
  const h = now.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user, config } = useAuth();
  const { recentSlugs } = useCart();
  const [now] = useState(() => new Date());
  const { layout, refresh: refreshLayout } = useHomeLayout();

  const products = useQuery<ProductSummary[]>('/api/v1/products?limit=100');
  const categories = useQuery<Category[]>('/api/v1/categories');
  const coupons = useQuery<PublicCoupon[]>('/api/v1/coupons/active');
  const banners = useQuery<PromoBanner[]>('/api/v1/banners');
  const orders = useQuery<OrderRecord[]>(user ? '/api/v1/orders' : null);

  const all = useMemo(() => products.data ?? [], [products.data]);
  const loading = products.loading;

  const deals = useMemo(
    () => [...all].filter((p) => p.maxDiscountPercent > 0).sort((a, b) => b.maxDiscountPercent - a.maxDiscountPercent),
    [all],
  );

  const buyAgain = useMemo(() => {
    if (!user || !orders.data) return [];
    const byId = new Map(all.map((p) => [p.id, p]));
    const seen = new Set<string>();
    const out: ProductSummary[] = [];
    for (const o of orders.data) {
      for (const it of o.items ?? []) {
        if (seen.has(it.productId)) continue;
        seen.add(it.productId);
        const p = byId.get(it.productId);
        if (p) out.push(p);
      }
    }
    return out.slice(0, 12);
  }, [user, orders.data, all]);

  const recent = useMemo(() => {
    const bySlug = new Map(all.map((p) => [p.slug, p]));
    return recentSlugs.map((s) => bySlug.get(s)).filter((p): p is ProductSummary => Boolean(p)).slice(0, 10);
  }, [all, recentSlugs]);

  const fallbackSlides = useMemo<PromoSlide[]>(() => {
    const top = deals[0];
    const c = coupons.data ?? [];
    return [
      {
        id: 'deal',
        eyebrow: 'Deal of the Day',
        title: top ? `${top.name} — up to ${top.maxDiscountPercent}% off` : 'Fresh markdowns every morning',
        subtitle: 'Hand-picked daily price drops from our live inventory.',
        cta: top ? 'Grab today’s deal' : 'Explore deals',
        href: top ? `/product/${top.slug}` : '/catalog?minDiscount=15',
        coupon: c[1]?.code ?? null,
        theme: 'amber',
      },
      {
        id: 'free',
        eyebrow: 'Best Offers',
        title: `Free delivery above ${rupees(config?.freeDeliveryThresholdPaise ?? 49900)}`,
        subtitle: 'Stack MRP discounts with verified checkout promo codes.',
        cta: 'Shop pantry & grains',
        href: '/catalog?category=rice-grains',
        coupon: c[0]?.code ?? null,
        theme: 'ink',
      },
      {
        id: 'steal',
        eyebrow: 'Steal Deals',
        title: 'Pocket-friendly essentials under ₹250',
        subtitle: 'Everyday snacks, juices, spices and household staples.',
        cta: 'Shop under ₹250',
        href: '/catalog?maxPrice=250',
        coupon: null,
        theme: 'crimson',
      },
    ];
  }, [deals, coupons.data, config?.freeDeliveryThresholdPaise]);

  const layoutBanners = useMemo(() => {
    const sec = layout.sections.find((x) => x.type === 'banner_carousel');
    return sec && sec.type === 'banner_carousel' && sec.items?.length ? sec.items : undefined;
  }, [layout]);
  const slides = useMemo(() => bannersToSlides(layoutBanners ?? banners.data, fallbackSlides), [layoutBanners, banners.data, fallbackSlides]);
  const badge = nextDeliveryBadge(config?.deliverySlots, now);

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshLayout(), products.refresh(), categories.refresh(), coupons.refresh(), banners.refresh(), user ? orders.refresh() : Promise.resolve()]);
    setRefreshing(false);
  }, [refreshLayout, products, categories, coupons, banners, orders, user]);

  // 4 category tiles per row on phones, 6 on small tablets, 8 (one row) on large tablets.
  const catCols = width >= 900 ? 8 : width >= 600 ? 6 : 4;
  const catW = Math.floor((width - space.lg * 2 - space.md * (catCols - 1)) / catCols);
  const cats = categories.data ?? [];
  const firstName = user?.fullName?.split(' ')[0];

  const railProducts = (src: RailSource): ProductSummary[] => {
    switch (src.kind) {
      case 'buy_again':
        return buyAgain;
      case 'recent':
        return recent;
      case 'deals':
        return deals.slice(0, src.limit ?? 10);
      case 'categories':
        return all.filter((p) => src.slugs.includes(p.categorySlug));
      default:
        return [];
    }
  };

  const renderSection = (sec: HomeSection, index: number) => {
    const delay = Math.min(index, 4) * 40;
    switch (sec.type) {
      case 'greeting':
        return (
          <Animated.View key={sec.id} entering={FadeInDown.delay(delay).springify().damping(18)} style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text variant="caption" color={colors.textSecondary}>
                {greeting(now)}
                {firstName ? `, ${firstName}` : ''}
              </Text>
              <Text variant="title" style={{ marginTop: 2 }}>{sec.title ?? 'What do you need today?'}</Text>
            </View>
          </Animated.View>
        );
      case 'delivery_badge':
        return (
          <Animated.View key={sec.id} entering={FadeInDown.delay(delay).springify().damping(18)} style={styles.deliveryRow}>
            <View style={[styles.deliveryBadge, badge.sameDay ? { backgroundColor: colors.brand } : { backgroundColor: colors.ink }]}>
              {badge.sameDay ? <Zap size={14} color={colors.ink} fill={colors.ink} /> : <Clock size={14} color={colors.brand} />}
              <Text variant="captionStrong" color={badge.sameDay ? colors.ink : colors.white}>{badge.title}</Text>
            </View>
            <Text variant="caption" color={colors.textSecondary} numberOfLines={1} style={{ flex: 1 }}>
              {badge.window}
            </Text>
          </Animated.View>
        );
      case 'search':
        return (
          <Animated.View key={sec.id} entering={FadeInDown.delay(delay).springify().damping(18)} style={{ paddingHorizontal: space.lg, marginTop: space.lg }}>
            <PressableScale onPress={() => router.push('/search')} scaleTo={0.985} accessibilityRole="search" accessibilityLabel="Search products" style={styles.search}>
              <Search size={18} color={colors.textSecondary} />
              <Text variant="body" color={colors.textTertiary}>{sec.placeholder ?? 'Search “paneer”, “basmati”, “chips”…'}</Text>
            </PressableScale>
          </Animated.View>
        );
      case 'banner_carousel':
        return (
          <React.Fragment key={sec.id}>
            <Animated.View entering={FadeInDown.delay(delay).springify().damping(18)} style={{ marginTop: space.xl }}>
              <PromoCarousel slides={slides} />
            </Animated.View>
            {products.error && !all.length ? <ErrorState message={products.error} offline={products.offline} onRetry={onRefresh} /> : null}
          </React.Fragment>
        );
      case 'category_grid':
        return (
          <View key={sec.id} style={{ paddingHorizontal: space.lg, marginTop: space.xxl }}>
            <SectionTitle title={sec.title ?? 'Shop by category'} onSeeAll={() => router.push('/categories')} />
            <View style={styles.catGrid}>
              {cats.length === 0
                ? Array.from({ length: 8 }).map((_, i) => <View key={i} style={{ width: catW, height: catW + 22, borderRadius: radius.xl, backgroundColor: colors.muted }} />)
                : cats.slice(0, sec.limit ?? 8).map((c, i) => <CategoryTile key={c.id} category={c} width={catW} index={i} />)}
            </View>
          </View>
        );
      case 'product_rail': {
        const items = railProducts(sec.source);
        const personal = sec.source.kind === 'buy_again' || sec.source.kind === 'recent';
        // Personal rails only appear when they have something; catalogue rails show skeletons while loading.
        if (personal ? items.length === 0 : !loading && items.length === 0) return null;
        const seeAll = sec.seeAll;
        return (
          <ProductRail
            key={sec.id}
            title={sec.title}
            subtitle={sec.subtitle || undefined}
            products={items}
            loading={personal ? false : loading}
            onSeeAll={seeAll ? () => router.push((seeAll === '/orders' ? '/orders' : appHrefFromWeb(seeAll)) as Href) : undefined}
          />
        );
      }
      case 'coupon_strip':
        return (coupons.data?.length ?? 0) > 0 ? (
          <View key={sec.id} style={{ marginTop: space.xxl }}>
            <View style={{ paddingHorizontal: space.lg }}>
              <SectionTitle title={sec.title ?? 'Offers for you'} subtitle={sec.subtitle} />
            </View>
            <FlatList
              horizontal
              data={coupons.data}
              keyExtractor={(c) => c.code}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}
              renderItem={({ item }) => <CouponTicket coupon={item} />}
            />
          </View>
        ) : null;
      case 'footer_note':
        return (
          <View key={sec.id} style={styles.footerNote}>
            <Text variant="caption" color={colors.textTertiary} center>
              Free delivery above {rupees(config?.freeDeliveryThresholdPaise ?? 49900)} · Cash on delivery available
            </Text>
          </View>
        );
      default:
        return null;
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + space.md, paddingBottom: space.huge }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} colors={[colors.ink]} />}
      >
        {layout.sections.map(renderSection)}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg },
  deliveryRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, marginTop: space.md },
  deliveryBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 50,
    paddingHorizontal: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md, rowGap: space.lg },
  footerNote: { marginTop: space.huge, paddingHorizontal: space.xl },
});
