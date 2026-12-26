// Product detail: gallery, pack sizes with unit price + best value, stock, wishlist, details,
// verified reviews (write one when the API says canReview) and related products.
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, TextInput, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeInDown, LinearTransition } from 'react-native-reanimated';
import { ChevronDown, ChevronLeft, Heart, ShieldCheck, ShoppingBag, Star, Truck, Leaf } from 'lucide-react-native';
import { Badge, Button, PressableScale, Skeleton, Text, haptic } from '../../components/ui';
import { useToast } from '../../components/ui/screen';
import { colors, fonts, radius, shadow, space } from '../../theme/tokens';
import { api, errorMessage } from '../../lib/api';
import { dateOnly, rupees } from '../../lib/format';
import { computeUnitPrice } from '../../shared/pricing';
import type { ProductDetail } from '../../lib/types';
import { useAuth } from '../../context/auth';
import { useCart } from '../../context/cart';
import { useQuery } from '../../components/shop/data';
import { DiscountTag, ErrorState, Price, ProductImage, QtyControl, Sheet } from '../../components/shop/kit';
import { ProductRail } from '../../components/shop/sections';

function Stars({ value, size = 14 }: { value: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} size={size} color={colors.brandPressed} fill={i <= Math.round(value) ? colors.brand : 'transparent'} />
      ))}
    </View>
  );
}

function Accordion({ title, body, initiallyOpen }: { title: string; body: string; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(Boolean(initiallyOpen));
  return (
    <Animated.View layout={LinearTransition.springify().damping(20)} style={styles.accItem}>
      <PressableScale scaleTo={0.99} hapticOnPress={false} onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={styles.accHead}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>{title}</Text>
        <ChevronDown size={18} color={colors.textSecondary} style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
      </PressableScale>
      {open ? (
        <Animated.View entering={FadeIn.duration(180)}>
          <Text variant="caption" color={colors.textSecondary} style={{ paddingBottom: space.md }}>{body}</Text>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

export default function ProductScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const toast = useToast();
  const { user } = useAuth();
  const { quantityOf, add, setQuantity, wishlistIds, toggleWishlist, recordView, itemCount } = useCart();
  const q = useQuery<ProductDetail>(slug ? `/api/v1/products/${slug}` : null);
  const p = q.data;

  const [picked, setPicked] = useState<{ productId: string; idx: number } | null>(null);
  const [imageIdx, setImageIdx] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewText, setReviewText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const viewedSlug = p?.slug;
  useEffect(() => {
    if (viewedSlug) recordView(viewedSlug);
  }, [viewedSlug, recordView]);

  const defaultIdx = useMemo(() => {
    if (!p) return 0;
    const i = p.variants.findIndex((v) => v.isDefault && v.stockQty > 0);
    return i >= 0 ? i : Math.max(0, p.variants.findIndex((v) => v.stockQty > 0));
  }, [p]);
  const variantIdx = p && picked?.productId === p.id ? picked.idx : defaultIdx;
  const setVariantIdx = (idx: number) => {
    if (p) setPicked({ productId: p.id, idx });
  };

  const gallery = useMemo(() => {
    if (!p) return [];
    if (p.images?.length) return p.images.map((im) => ({ id: im.id, url: im.url }));
    return p.imageUrl ? [{ id: 'primary', url: p.imageUrl }] : [];
  }, [p]);

  const bestValueIdx = useMemo(() => {
    if (!p || p.variants.length < 2) return -1;
    const infos = p.variants.map((v) => computeUnitPrice(v.sellingPricePaise, v.label));
    const units = new Set(infos.filter(Boolean).map((u) => u!.baseUnit));
    if (units.size !== 1 || infos.some((u) => !u)) return -1;
    let min = Infinity;
    let idx = -1;
    infos.forEach((u, i) => {
      if (u && u.pricePerBasePaise < min) {
        min = u.pricePerBasePaise;
        idx = i;
      }
    });
    return idx;
  }, [p]);

  // Square-ish photo on phones; capped in landscape so the details stay on screen.
  const heroH = Math.round(Math.min(width * 0.92, height * 0.6));

  if (!p) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        <View style={[styles.topBar, { top: insets.top + space.sm }]}>
          <PressableScale onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back" style={styles.roundBtn}>
            <ChevronLeft size={22} color={colors.ink} />
          </PressableScale>
        </View>
        {q.error ? (
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <ErrorState message={q.error} offline={q.offline} onRetry={q.refresh} />
          </View>
        ) : (
          <View>
            <Skeleton height={heroH} radius={0} />
            <View style={{ padding: space.lg, gap: space.md }}>
              <Skeleton width="30%" height={12} />
              <Skeleton width="80%" height={24} />
              <Skeleton width="40%" height={28} />
              <Skeleton height={80} />
            </View>
          </View>
        )}
      </View>
    );
  }

  const variant = p.variants[variantIdx] ?? p.variants[0];
  // The detail payload carries images[] rather than imageUrl; the cart line needs a thumbnail.
  const cartProduct = { ...p, imageUrl: p.imageUrl ?? gallery[0]?.url ?? null };
  const qty = variant ? quantityOf(variant.id) : 0;
  const out = !variant || variant.stockQty <= 0;
  const low = !!variant && !out && variant.stockQty <= variant.lowStockThreshold;
  const unit = variant ? computeUnitPrice(variant.sellingPricePaise, variant.label) : null;
  const wished = wishlistIds.has(p.id);
  const storage =
    p.categorySlug === 'vegetables' || p.categorySlug === 'fruits'
      ? 'Best enjoyed within 2–4 days of delivery. Store leafy greens wrapped loosely in a damp cloth in your vegetable crisper; keep fruits away from direct sunlight.'
      : p.categorySlug === 'dairy'
        ? 'Refrigerate immediately at 2–4°C upon delivery and consume before the printed use-by date on the pack.'
        : 'Store in a cool, dry place away from moisture and direct sunlight. Reseal tightly after opening to preserve aroma and freshness.';

  const onGalleryScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setImageIdx(Math.round(e.nativeEvent.contentOffset.x / width));
  };

  const submitReview = async () => {
    if (!user) {
      router.push(`/login?next=/product/${p.slug}`);
      return;
    }
    if (reviewText.trim().length < 4) {
      toast('Please write a short review.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await api(`/api/v1/products/${p.id}/reviews`, { method: 'POST', body: { rating, title: reviewTitle.trim(), comment: reviewText.trim() } });
      toast('Thank you for your review.');
      setReviewOpen(false);
      setReviewTitle('');
      setReviewText('');
      await q.refresh();
    } catch (err) {
      toast(errorMessage(err, 'Unable to submit review.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.xxl }}>
        {/* Gallery */}
        <View style={{ height: heroH, backgroundColor: colors.surface }}>
          <FlatList
            horizontal
            pagingEnabled
            data={gallery}
            keyExtractor={(g) => g.id}
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onGalleryScroll}
            renderItem={({ item }) => <ProductImage src={item.url} style={{ width, height: heroH }} label={p.name} />}
            ListEmptyComponent={<ProductImage src={null} style={{ width, height: heroH }} />}
          />
          {gallery.length > 1 ? (
            <View style={styles.galleryDots}>
              {gallery.map((g, i) => (
                <View key={g.id} style={[styles.gDot, i === imageIdx && styles.gDotActive]} />
              ))}
            </View>
          ) : null}
          {variant ? <DiscountTag percent={variant.discountPercent} style={{ position: 'absolute', left: space.lg, bottom: space.xl + space.md }} /> : null}
        </View>

        <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.body}>
          <PressableScale onPress={() => router.push(`/catalog?category=${p.categorySlug}`)} hapticOnPress={false} accessibilityRole="link" style={{ alignSelf: 'flex-start' }}>
            <Text variant="micro" color={colors.textSecondary}>{p.categoryName.toUpperCase()}</Text>
          </PressableScale>
          <Text variant="title" style={{ marginTop: 6 }}>{p.name}</Text>
          {p.avgRating ? (
            <View style={styles.ratingRow}>
              <Stars value={p.avgRating} />
              <Text variant="captionStrong">{p.avgRating.toFixed(1)}</Text>
              <Text variant="caption" color={colors.textSecondary}>({p.reviews.length} review{p.reviews.length === 1 ? '' : 's'})</Text>
            </View>
          ) : null}
          {p.shortDescription ? <Text variant="body" color={colors.textSecondary} style={{ marginTop: space.sm }}>{p.shortDescription}</Text> : null}

          {variant ? (
            <View style={styles.priceRow}>
              <View style={{ flex: 1 }}>
                <Price selling={variant.sellingPricePaise} mrp={variant.mrpPaise} size="lg" />
                <Text variant="caption" color={colors.textTertiary}>
                  {unit ? `${unit.label} · ` : ''}Inclusive of all taxes
                </Text>
              </View>
              {out ? <Badge label="Out of stock" tone="danger" /> : low ? <Badge label={`Only ${variant.stockQty} left`} tone="warning" /> : <Badge label="In stock" tone="success" />}
            </View>
          ) : null}

          {/* Pack sizes */}
          {p.variants.length > 0 ? (
            <View style={{ marginTop: space.xl }}>
              <Text variant="captionStrong" color={colors.textSecondary} style={{ marginBottom: space.sm }}>Pack size</Text>
              <View style={styles.variantGrid}>
                {p.variants.map((v, i) => {
                  const active = i === variantIdx;
                  const u = computeUnitPrice(v.sellingPricePaise, v.label);
                  return (
                    <PressableScale
                      key={v.id}
                      hapticOnPress={false}
                      onPress={() => {
                        haptic.select();
                        setVariantIdx(i);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${v.label}, ${rupees(v.sellingPricePaise)}`}
                      style={[styles.variantCard, active && styles.variantCardActive, v.stockQty <= 0 && { opacity: 0.5 }]}
                    >
                      {i === bestValueIdx ? (
                        <View style={styles.bestValue}>
                          <Text variant="micro" color={colors.ink} style={{ fontSize: 9 }}>BEST VALUE</Text>
                        </View>
                      ) : null}
                      <Text variant="bodyStrong">{v.label}</Text>
                      <Text variant="captionStrong">{rupees(v.sellingPricePaise)}</Text>
                      {v.mrpPaise > v.sellingPricePaise ? (
                        <Text variant="caption" color={colors.textTertiary} style={{ textDecorationLine: 'line-through', fontSize: 11 }}>{rupees(v.mrpPaise)}</Text>
                      ) : null}
                      {u ? <Text variant="caption" color={colors.textSecondary} style={{ fontSize: 11 }}>{u.label}</Text> : null}
                    </PressableScale>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Promises */}
          <View style={styles.promises}>
            {[
              { icon: <Truck size={18} color={colors.ink} />, text: 'Delivered in your slot' },
              { icon: <ShieldCheck size={18} color={colors.ink} />, text: 'Quality checked' },
              { icon: <Leaf size={18} color={colors.ink} />, text: '24h easy returns' },
            ].map((x) => (
              <View key={x.text} style={styles.promise}>
                {x.icon}
                <Text variant="caption" center style={{ fontSize: 11 }}>{x.text}</Text>
              </View>
            ))}
          </View>

          {/* About */}
          {p.description ? (
            <View style={{ marginTop: space.xxl }}>
              <Text variant="heading">About this product</Text>
              <Text variant="body" color={colors.textSecondary} style={{ marginTop: space.sm }}>{p.description}</Text>
              {p.benefits?.length ? (
                <View style={{ marginTop: space.md, gap: 8 }}>
                  {p.benefits.map((b) => (
                    <View key={b} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
                      <View style={styles.bullet} />
                      <Text variant="body" style={{ flex: 1 }}>{b}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={styles.accordion}>
            <Accordion title="Shelf life & storage" body={storage} initiallyOpen />
            <Accordion title="Sourcing & quality check" body="Selected directly from trusted regional distributors and farms. Every batch is inspected for packaging seal integrity, freshness, and batch expiry before dispatch." />
            <Accordion title="Delivery & 24h returns" body="Delivered in your chosen slot between 7:00 AM and 8:30 PM. If an item arrives damaged or below freshness expectations, contact support within 24 hours for a replacement or refund." />
          </View>

          {/* Reviews */}
          <View style={{ marginTop: space.xxl }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text variant="heading">Reviews ({p.reviews.length})</Text>
              {p.canReview ? <Button title="Write a review" size="sm" variant="outline" onPress={() => setReviewOpen(true)} /> : null}
            </View>
            {p.reviews.length === 0 ? (
              <Text variant="caption" color={colors.textSecondary} style={{ marginTop: space.sm }}>
                No reviews yet. Verified buyers can share a review after delivery.
              </Text>
            ) : (
              <View style={{ marginTop: space.md, gap: space.md }}>
                {p.reviews.slice(0, 6).map((r) => (
                  <View key={r.id} style={styles.review}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                      <Stars value={r.rating} size={12} />
                      {r.title ? <Text variant="captionStrong" numberOfLines={1} style={{ flex: 1 }}>{r.title}</Text> : null}
                    </View>
                    <Text variant="body" style={{ marginTop: 6 }}>{r.comment}</Text>
                    <Text variant="caption" color={colors.textTertiary} style={{ marginTop: 6 }}>
                      {r.reviewerName} · Verified purchase · {dateOnly(r.createdAt)}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </Animated.View>

        <ProductRail title="You may also like" products={p.related ?? []} />
      </ScrollView>

      {/* Floating top bar */}
      <View style={[styles.topBar, { top: insets.top + space.sm }]} pointerEvents="box-none">
        <PressableScale onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back" style={styles.roundBtn}>
          <ChevronLeft size={22} color={colors.ink} />
        </PressableScale>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <PressableScale
            onPress={() => void toggleWishlist(p.id)}
            hapticOnPress={false}
            accessibilityRole="button"
            accessibilityLabel={wished ? 'Remove from wishlist' : 'Save to wishlist'}
            style={styles.roundBtn}
          >
            <Heart size={20} color={wished ? colors.danger : colors.ink} fill={wished ? colors.danger : 'transparent'} />
          </PressableScale>
          <PressableScale onPress={() => router.push('/cart')} accessibilityRole="button" accessibilityLabel={`Cart, ${itemCount} items`} style={styles.roundBtn}>
            <ShoppingBag size={20} color={colors.ink} />
            {itemCount > 0 ? (
              <View style={styles.cartDot}>
                <Text variant="micro" color={colors.white} style={{ fontSize: 10, letterSpacing: 0 }}>{itemCount > 99 ? '99+' : itemCount}</Text>
              </View>
            ) : null}
          </PressableScale>
        </View>
      </View>

      {/* Sticky add-to-cart */}
      {variant ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
          {qty > 0 ? (
            <>
              <QtyControl quantity={qty} onAdd={() => void add(cartProduct, variant, 1)} onChange={(n) => setQuantity(variant.id, n)} max={variant.stockQty} size="lg" name={p.name} />
              <Button title="View cart" variant="dark" size="lg" style={{ flex: 1 }} onPress={() => router.push('/cart')} />
            </>
          ) : (
            <>
              <View style={{ flex: 1 }}>
                <Text variant="caption" color={colors.textSecondary}>{variant.label}</Text>
                <Text variant="price">{rupees(variant.sellingPricePaise)}</Text>
              </View>
              <Button
                title={out ? 'Out of stock' : 'Add to cart'}
                size="lg"
                disabled={out}
                style={{ flex: 1.4 }}
                icon={!out ? <ShoppingBag size={18} color={colors.ink} /> : undefined}
                onPress={() => void add(cartProduct, variant, 1)}
              />
            </>
          )}
        </View>
      ) : null}

      <Sheet
        visible={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Write a verified review"
        footer={<Button title="Submit review" variant="dark" size="lg" full loading={submitting} onPress={submitReview} />}
      >
        <Text variant="captionStrong" color={colors.textSecondary}>Your rating</Text>
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm, marginBottom: space.lg }}>
          {[1, 2, 3, 4, 5].map((i) => (
            <PressableScale key={i} onPress={() => setRating(i)} accessibilityRole="button" accessibilityLabel={`${i} star${i > 1 ? 's' : ''}`} hitSlop={4}>
              <Star size={32} color={colors.brandPressed} fill={i <= rating ? colors.brand : 'transparent'} />
            </PressableScale>
          ))}
        </View>
        <Text variant="captionStrong" color={colors.textSecondary}>Title (optional)</Text>
        <TextInput value={reviewTitle} onChangeText={setReviewTitle} placeholder="Short summary" placeholderTextColor={colors.textTertiary} maxLength={100} style={styles.textField} />
        <Text variant="captionStrong" color={colors.textSecondary} style={{ marginTop: space.md }}>Review</Text>
        <TextInput
          value={reviewText}
          onChangeText={setReviewText}
          placeholder="What did you like? How was the freshness?"
          placeholderTextColor={colors.textTertiary}
          multiline
          maxLength={800}
          style={[styles.textField, { height: 110, textAlignVertical: 'top', paddingTop: 12 }]}
        />
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { position: 'absolute', left: space.lg, right: space.lg, flexDirection: 'row', justifyContent: 'space-between' },
  roundBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.card,
  },
  cartDot: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryDots: { position: 'absolute', bottom: space.xl + space.md, alignSelf: 'center', flexDirection: 'row', gap: 6 },
  gDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(23,23,23,0.25)' },
  gDotActive: { width: 18, backgroundColor: colors.ink },
  body: {
    marginTop: -space.xl,
    backgroundColor: colors.page,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    padding: space.lg,
    paddingTop: space.xl,
  },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.sm },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.lg },
  variantGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  variantCard: {
    minWidth: 96,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 2,
  },
  variantCardActive: { borderColor: colors.ink, backgroundColor: colors.brandSoft },
  bestValue: {
    position: 'absolute',
    top: -9,
    right: 8,
    backgroundColor: colors.brand,
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  promises: {
    flexDirection: 'row',
    marginTop: space.xl,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingVertical: space.md,
  },
  promise: { flex: 1, alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  bullet: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand },
  accordion: {
    marginTop: space.xl,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
  },
  accItem: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  accHead: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14 },
  review: {
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    ...shadow.floating,
  },
  textField: {
    marginTop: 6,
    minHeight: 48,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.text,
  },
});
