// Home building blocks: product rail, promo carousel, category tile, coupon ticket.
import React, { useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import Animated, { FadeInDown, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { ArrowRight, Check, ChevronRight, Copy } from 'lucide-react-native';
import { PressableScale, Skeleton, Text } from '../ui';
import { useToast } from '../ui/screen';
import { colors, radius, space } from '../../theme/tokens';
import { rupees } from '../../lib/format';
import type { Category, ProductSummary, PublicCoupon } from '../../lib/types';
import { ProductCard } from './ProductCard';
import { ProductImage } from './kit';
import { appHrefFromWeb, type PromoBanner } from './data';

// ---------------------------------------------------------------- section title
export function SectionTitle({ title, subtitle, onSeeAll }: { title: string; subtitle?: string; onSeeAll?: () => void }) {
  return (
    <View style={styles.sectionTitle}>
      <View style={{ flex: 1 }}>
        <Text variant="heading">{title}</Text>
        {subtitle ? <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {onSeeAll ? (
        <PressableScale onPress={onSeeAll} accessibilityRole="button" accessibilityLabel={`See all ${title}`} hitSlop={8} style={styles.seeAll}>
          <Text variant="captionStrong">See all</Text>
          <ChevronRight size={14} color={colors.ink} />
        </PressableScale>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- product rail
const RAIL_CARD = 150;
export function ProductRail({
  title,
  subtitle,
  products,
  loading,
  onSeeAll,
}: {
  title: string;
  subtitle?: string;
  products: ProductSummary[];
  loading?: boolean;
  onSeeAll?: () => void;
}) {
  if (!loading && products.length === 0) return null;
  return (
    <View style={{ marginTop: space.xxl }}>
      <View style={{ paddingHorizontal: space.lg }}>
        <SectionTitle title={title} subtitle={subtitle} onSeeAll={onSeeAll} />
      </View>
      {loading && products.length === 0 ? (
        <View style={{ flexDirection: 'row', gap: space.md, paddingHorizontal: space.lg }}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ width: RAIL_CARD, gap: 8 }}>
              <Skeleton height={RAIL_CARD * 0.82} radius={radius.lg} />
              <Skeleton width="80%" height={14} />
              <Skeleton width="45%" height={18} />
            </View>
          ))}
        </View>
      ) : (
        <FlatList
          horizontal
          data={products}
          keyExtractor={(p) => p.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}
          initialNumToRender={4}
          windowSize={5}
          renderItem={({ item }) => <ProductCard product={item} width={RAIL_CARD} />}
        />
      )}
    </View>
  );
}

// ---------------------------------------------------------------- promo carousel
type Slide = { id: string; eyebrow: string; title: string; subtitle: string; cta: string; href: string; coupon: string | null; theme: string };

const THEMES: Record<string, { bg: [string, string]; fg: string; sub: string; pill: string; pillFg: string }> = {
  amber: { bg: ['#FACC15', '#FDE68A'], fg: colors.ink, sub: 'rgba(23,23,23,0.72)', pill: colors.ink, pillFg: colors.brand },
  ink: { bg: ['#171717', '#2A2A2A'], fg: colors.white, sub: 'rgba(255,255,255,0.7)', pill: colors.brand, pillFg: colors.ink },
  emerald: { bg: ['#064E3B', '#0F3D30'], fg: colors.white, sub: 'rgba(255,255,255,0.72)', pill: colors.brand, pillFg: colors.ink },
  crimson: { bg: ['#9A3412', '#5B1E0B'], fg: colors.white, sub: 'rgba(255,255,255,0.72)', pill: colors.brand, pillFg: colors.ink },
};

export function bannersToSlides(banners: PromoBanner[] | undefined, fallback: Slide[]): Slide[] {
  if (!banners || banners.length === 0) return fallback;
  return banners.map((b) => ({
    id: b.id,
    eyebrow: b.badge,
    title: b.title,
    subtitle: b.subtitle,
    cta: b.ctaLabel || 'Shop now',
    href: appHrefFromWeb(b.ctaHref),
    coupon: b.couponCode,
    theme: THEMES[b.theme] ? b.theme : 'ink',
  }));
}

export type { Slide as PromoSlide };

export function PromoCarousel({ slides }: { slides: Slide[] }) {
  const { width } = useWindowDimensions();
  // One banner per screen on phones; two side by side on wide screens (tablets, landscape).
  const itemW = width >= 900 ? Math.floor((width - space.lg * 2 - space.md) / 2) : width - space.lg * 2;
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  const listRef = useRef<FlatList<Slide>>(null);
  const dragging = useRef(false);
  const toast = useToast();

  useEffect(() => {
    if (slides.length < 2) return;
    const t = setInterval(() => {
      if (dragging.current) return;
      const next = (indexRef.current + 1) % slides.length;
      indexRef.current = next;
      listRef.current?.scrollToOffset({ offset: next * (itemW + space.md), animated: true });
      setIndex(next);
    }, 5000);
    return () => clearInterval(t);
  }, [slides.length, itemW]);

  // Re-snap to the current banner when the width changes (rotation, split screen), otherwise the
  // list keeps the old scroll offset and the banners end up off-centre.
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: indexRef.current * (itemW + space.md), animated: false });
  }, [itemW]);

  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    dragging.current = false;
    const i = Math.max(0, Math.min(slides.length - 1, Math.round(e.nativeEvent.contentOffset.x / (itemW + space.md))));
    indexRef.current = i;
    setIndex(i);
  };

  return (
    <View>
      <FlatList
        ref={listRef}
        horizontal
        data={slides}
        keyExtractor={(s) => s.id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={itemW + space.md}
        decelerationRate="fast"
        disableIntervalMomentum
        contentContainerStyle={{ paddingHorizontal: space.lg, gap: space.md }}
        onScrollBeginDrag={() => {
          dragging.current = true;
        }}
        onMomentumScrollEnd={onEnd}
        renderItem={({ item }) => {
          const t = THEMES[item.theme] ?? THEMES.ink;
          return (
            <PressableScale scaleTo={0.985} onPress={() => router.push(item.href as never)} accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.cta}`}>
              <LinearGradient colors={t.bg} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.slide, { width: itemW }]}>
                <View style={[styles.eyebrow, { backgroundColor: t.pill }]}>
                  <Text variant="micro" color={t.pillFg} numberOfLines={1}>{item.eyebrow.toUpperCase()}</Text>
                </View>
                <Text variant="title" color={t.fg} numberOfLines={2} style={{ marginTop: space.md }}>{item.title}</Text>
                <Text variant="caption" color={t.sub} numberOfLines={2} style={{ marginTop: 4 }}>{item.subtitle}</Text>
                <View style={styles.slideBottom}>
                  <View style={styles.cta}>
                    <Text variant="captionStrong" color={t.fg}>{item.cta}</Text>
                    <ArrowRight size={14} color={t.fg} />
                  </View>
                  {item.coupon ? (
                    <PressableScale
                      onPress={() => {
                        void Clipboard.setStringAsync(item.coupon ?? '').catch(() => {});
                        toast(`Copied ${item.coupon} — apply it in your cart.`);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Copy coupon ${item.coupon}`}
                      style={[styles.couponPill, { borderColor: t.sub }]}
                    >
                      <Copy size={12} color={t.fg} />
                      <Text variant="captionStrong" color={t.fg} style={{ fontVariant: ['tabular-nums'] }}>{item.coupon}</Text>
                    </PressableScale>
                  ) : null}
                </View>
              </LinearGradient>
            </PressableScale>
          );
        }}
      />
      {slides.length > 1 ? (
        <View style={styles.dots}>
          {slides.map((s, i) => (
            <Dot key={s.id} active={i === index} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Dot({ active }: { active: boolean }) {
  const style = useAnimatedStyle(() => ({
    width: withTiming(active ? 18 : 6, { duration: 220 }),
    backgroundColor: active ? colors.ink : colors.borderStrong,
  }));
  return <Animated.View style={[styles.dot, style]} />;
}

// ---------------------------------------------------------------- category tile
export function CategoryTile({ category, width, index = 0 }: { category: Category; width: number; index?: number }) {
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 30).springify().damping(18)} style={{ width }}>
      <PressableScale
        onPress={() => router.push(`/catalog?category=${category.slug}`)}
        accessibilityRole="button"
        accessibilityLabel={`${category.name}, ${category.productCount} items`}
        style={{ alignItems: 'center', gap: 6 }}
      >
        <View style={[styles.catImage, { width, height: width }]}>
          <ProductImage src={category.imageUrl} style={{ width: '100%', height: '100%' }} label={category.name} />
        </View>
        <Text variant="caption" numberOfLines={2} center style={{ fontSize: 12, lineHeight: 15 }}>{category.name}</Text>
      </PressableScale>
    </Animated.View>
  );
}

// ---------------------------------------------------------------- coupon ticket
export function CouponTicket({ coupon }: { coupon: PublicCoupon }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void Clipboard.setStringAsync(coupon.code).catch(() => {});
    setCopied(true);
    toast(`Copied ${coupon.code} — apply it in your cart.`);
    setTimeout(() => setCopied(false), 1800);
  };
  const headline = coupon.discountType === 'PERCENTAGE' ? `${coupon.discountValue}% OFF` : `${rupees(coupon.discountValue)} OFF`;
  return (
    <View style={styles.ticket}>
      <View style={styles.ticketLeft}>
        <Text variant="title" color={colors.brand} style={{ fontSize: 20 }}>{headline}</Text>
        <Text variant="caption" color="rgba(255,255,255,0.75)" numberOfLines={2}>{coupon.title}</Text>
        <Text variant="micro" color="rgba(255,255,255,0.5)" style={{ marginTop: 4, letterSpacing: 0 }}>
          Min {rupees(coupon.minOrderPaise)}
          {coupon.maxDiscountPaise ? ` · up to ${rupees(coupon.maxDiscountPaise)}` : ''}
        </Text>
      </View>
      <View style={styles.ticketDivider} />
      <PressableScale onPress={copy} accessibilityRole="button" accessibilityLabel={`Copy coupon ${coupon.code}`} style={styles.ticketRight}>
        {copied ? <Check size={16} color={colors.ink} /> : <Copy size={16} color={colors.ink} />}
        <Text variant="micro" color={colors.ink} numberOfLines={1} style={{ letterSpacing: 0.6 }}>{coupon.code}</Text>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, marginBottom: space.md },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 4 },
  slide: { borderRadius: radius.xxl, padding: space.xl, minHeight: 184, overflow: 'hidden' },
  eyebrow: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, maxWidth: '90%' },
  slideBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: space.lg },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  couponPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.md },
  dot: { height: 6, borderRadius: 3 },
  catImage: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.muted },
  ticket: { width: 270, flexDirection: 'row', backgroundColor: colors.ink, borderRadius: radius.xl, overflow: 'hidden' },
  ticketLeft: { flex: 1, padding: space.lg, gap: 2 },
  ticketDivider: { width: 1, marginVertical: space.md, borderLeftWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.25)' },
  ticketRight: { width: 84, alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.brand, paddingHorizontal: 6 },
});
