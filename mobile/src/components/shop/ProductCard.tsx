// Product card (grid + rails) and compact product row (search, wishlist), each with an inline
// add-to-cart stepper and pack-size switcher, like the website's ProductCard.
import React, { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Heart } from 'lucide-react-native';
import { PressableScale, Text, haptic } from '../ui';
import { colors, radius, space } from '../../theme/tokens';
import { useCart } from '../../context/cart';
import { computeUnitPrice } from '../../shared/pricing';
import type { ProductSummary } from '../../lib/types';
import { DiscountTag, Price, ProductImage, QtyControl } from './kit';

function defaultIndex(p: ProductSummary) {
  const i = p.variants.findIndex((v) => v.isDefault && v.stockQty > 0);
  if (i >= 0) return i;
  const inStock = p.variants.findIndex((v) => v.stockQty > 0);
  return inStock >= 0 ? inStock : 0;
}

function useProductCart(product: ProductSummary) {
  const { quantityOf, add, setQuantity, wishlistIds, toggleWishlist } = useCart();
  const [idx, setIdx] = useState(() => defaultIndex(product));
  const variant = product.variants[idx] ?? product.variants[0];
  return {
    idx,
    setIdx,
    variant,
    qty: variant ? quantityOf(variant.id) : 0,
    add: () => (variant ? void add(product, variant, 1) : undefined),
    change: (n: number) => (variant ? setQuantity(variant.id, n) : undefined),
    wished: wishlistIds.has(product.id),
    toggleWish: () => void toggleWishlist(product.id),
  };
}

const openProduct = (slug: string) => router.push(`/product/${slug}`);

export const ProductCard = memo(function ProductCard({ product, width }: { product: ProductSummary; width: number }) {
  const c = useProductCart(product);
  const v = c.variant;
  if (!v) return null;
  const out = v.stockQty <= 0;
  const low = !out && v.stockQty <= v.lowStockThreshold;
  const unit = computeUnitPrice(v.sellingPricePaise, v.label);
  const imgH = Math.round(width * 0.82);

  return (
    <View style={[styles.card, { width }]}>
      <PressableScale scaleTo={0.98} onPress={() => openProduct(product.slug)} accessibilityRole="button" accessibilityLabel={`${product.name}, ${v.label}`}>
        <View style={{ height: imgH, borderRadius: radius.lg, overflow: 'hidden' }}>
          <ProductImage src={product.imageUrl} style={{ width: '100%', height: '100%', opacity: out ? 0.55 : 1 }} label={product.name} />
          <DiscountTag percent={v.discountPercent} style={styles.tagPos} />
          <PressableScale
            onPress={c.toggleWish}
            hapticOnPress={false}
            accessibilityRole="button"
            accessibilityLabel={c.wished ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
            hitSlop={8}
            style={styles.heart}
          >
            <Heart size={16} color={c.wished ? colors.danger : colors.ink} fill={c.wished ? colors.danger : 'transparent'} strokeWidth={2} />
          </PressableScale>
        </View>
        <View style={{ paddingTop: space.sm, gap: 2 }}>
          <Text variant="captionStrong" numberOfLines={2} style={{ minHeight: 36 }}>{product.name}</Text>
          <Text variant="caption" color={out ? colors.danger : low ? colors.warning : colors.textTertiary} numberOfLines={1}>
            {out ? 'Out of stock' : low ? `Only ${v.stockQty} left` : unit ? `${v.label} · ${unit.label}` : v.label}
          </Text>
        </View>
      </PressableScale>

      {product.variants.length > 1 ? (
        <View style={styles.variants}>
          {product.variants.slice(0, 3).map((pv, i) => {
            const active = i === c.idx;
            return (
              <PressableScale
                key={pv.id}
                hapticOnPress={false}
                onPress={() => {
                  haptic.select();
                  c.setIdx(i);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Pack ${pv.label}`}
                style={[styles.variantChip, active && styles.variantChipActive]}
              >
                <Text variant="micro" color={active ? colors.white : colors.textSecondary} style={{ letterSpacing: 0 }}>{pv.label}</Text>
              </PressableScale>
            );
          })}
        </View>
      ) : null}

      <View style={styles.bottom}>
        <View style={{ flex: 1 }}>
          <Price selling={v.sellingPricePaise} mrp={v.mrpPaise} size="sm" />
        </View>
        <QtyControl quantity={c.qty} onAdd={c.add} onChange={c.change} disabled={out} max={v.stockQty} size="sm" name={product.name} soldOutLabel="Sold" />
      </View>
    </View>
  );
});

export const ProductRow = memo(function ProductRow({ product, trailing }: { product: ProductSummary; trailing?: React.ReactNode }) {
  const c = useProductCart(product);
  const v = c.variant;
  if (!v) return null;
  const out = v.stockQty <= 0;
  return (
    <PressableScale scaleTo={0.985} onPress={() => openProduct(product.slug)} style={styles.row} accessibilityRole="button" accessibilityLabel={product.name}>
      <View style={{ width: 72, height: 72, borderRadius: radius.md, overflow: 'hidden' }}>
        <ProductImage src={product.imageUrl} style={{ width: '100%', height: '100%' }} label={product.name} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="captionStrong" numberOfLines={2}>{product.name}</Text>
        <Text variant="caption" color={colors.textTertiary} numberOfLines={1}>
          {product.categoryName} · {v.label}
        </Text>
        <Price selling={v.sellingPricePaise} mrp={v.mrpPaise} size="sm" />
      </View>
      <View style={{ alignItems: 'flex-end', gap: space.sm }}>
        {trailing}
        <QtyControl quantity={c.qty} onAdd={c.add} onChange={c.change} disabled={out} max={v.stockQty} size="sm" name={product.name} soldOutLabel="Sold" />
      </View>
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  tagPos: { position: 'absolute', top: 8, left: 8 },
  heart: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  variants: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 },
  variantChip: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.sm,
    backgroundColor: colors.muted,
  },
  variantChipActive: { backgroundColor: colors.ink },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
});
