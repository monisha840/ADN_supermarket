// Cart: works for guests (device cart) and signed-in shoppers (server cart). Steppers, coupons,
// best-offer suggestion, free-delivery progress, bill details and a sticky checkout bar.
import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { ArrowRight, HelpCircle, ShoppingBag, Sparkles, Tag, X } from 'lucide-react-native';
import { Button, Card, EmptyState, PressableScale, Text } from '../../components/ui';
import { colors, fonts, radius, shadow, space } from '../../theme/tokens';
import { useAuth } from '../../context/auth';
import { useCart } from '../../context/cart';
import { rupees } from '../../lib/format';
import { pickBestCoupon } from '../../shared/pricing';
import type { CartItem, PublicCoupon } from '../../lib/types';
import { useQuery } from '../../components/shop/data';
import { ProductImage, QtyControl, RowSkeleton } from '../../components/shop/kit';
import { BillDetails, FreeDeliveryProgress } from '../../components/shop/bill';
import { useGutter } from '../../lib/layout';

function CartLine({ item, last }: { item: CartItem; last?: boolean }) {
  const { setQuantity } = useCart();
  return (
    <Animated.View layout={LinearTransition.springify().damping(20)} exiting={FadeOut.duration(160)} style={[styles.line, last && { borderBottomWidth: 0 }]}>
      <PressableScale onPress={() => router.push(`/product/${item.productSlug}`)} scaleTo={0.97} accessibilityRole="button" accessibilityLabel={item.productName}>
        <View style={styles.lineImage}>
          <ProductImage src={item.imageUrl} style={{ width: '100%', height: '100%' }} label={item.productName} />
        </View>
      </PressableScale>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="captionStrong" numberOfLines={2}>{item.productName}</Text>
        <Text variant="caption" color={colors.textTertiary}>{item.variantLabel}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 }}>
          <Text variant="bodyStrong">{rupees(item.lineTotalPaise)}</Text>
          {item.mrpPaise > item.unitPricePaise ? (
            <Text variant="caption" color={colors.textTertiary} style={{ textDecorationLine: 'line-through', fontSize: 12 }}>
              {rupees(item.mrpPaise * item.quantity)}
            </Text>
          ) : null}
        </View>
        {item.issue ? <Text variant="caption" color={colors.danger}>{item.issue}</Text> : null}
      </View>
      <QtyControl quantity={item.quantity} onAdd={() => setQuantity(item.variantId, 1)} onChange={(n) => setQuantity(item.variantId, n)} max={item.stockQty} size="sm" name={item.productName} />
    </Animated.View>
  );
}

export default function CartScreen() {
  const insets = useSafeAreaInsets();
  const gutter = useGutter();
  const { user } = useAuth();
  const { cart, isGuest, applyCoupon, removeCoupon, refresh, syncing, ready } = useCart();
  const coupons = useQuery<PublicCoupon[]>('/api/v1/coupons/active');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const apply = async (c: string) => {
    setBusy(c || 'input');
    setFeedback(null);
    const res = await applyCoupon(c);
    setBusy(null);
    if (res.ok) setCode('');
    if (user) setFeedback({ ok: res.ok, text: res.message });
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refresh(), coupons.refresh()]);
    setRefreshing(false);
  };

  const checkout = () => router.push(user ? '/checkout' : '/login?next=/checkout');
  const active = coupons.data ?? [];
  const best = pickBestCoupon(active, cart.subtotalSellingPaise);
  const showBest = best && (!cart.coupon?.valid || best.savingsPaise > cart.couponDiscountPaise);

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + space.md, paddingHorizontal: space.lg, gap: space.xl }}>
        <Text variant="display">Cart</Text>
        <RowSkeleton count={4} />
      </View>
    );
  }

  if (cart.items.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, paddingTop: insets.top + space.md }}>
        <View style={{ paddingHorizontal: space.lg }}>
          <Text variant="display">Cart</Text>
        </View>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <EmptyState
            icon={<ShoppingBag size={28} color={colors.ink} />}
            title="Your cart is empty"
            message="Fresh vegetables, fruits, spices, dairy, snacks and home essentials are a tap away."
            action={<Button title="Start shopping" onPress={() => router.push('/')} iconRight={<ArrowRight size={16} color={colors.ink} />} />}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: gutter, paddingBottom: space.xxl, gap: space.lg }}
        refreshControl={user ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} colors={[colors.ink]} /> : undefined}
      >
        <View>
          <Text variant="display">Cart</Text>
          <Text variant="caption" color={colors.textSecondary}>
            {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'}
            {isGuest ? ' · Syncs to your account when you sign in' : ''}
          </Text>
        </View>

        <FreeDeliveryProgress threshold={cart.freeDeliveryThresholdPaise} remaining={cart.amountForFreeDeliveryPaise} />

        <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.lines}>
          {cart.items.map((it, i) => (
            <CartLine key={it.variantId} item={it} last={i === cart.items.length - 1} />
          ))}
        </Animated.View>

        {/* Offers */}
        <Card style={{ gap: space.md }}>
          <Text variant="heading">Offers & coupons</Text>
          {showBest && best ? (
            <View style={styles.best}>
              <Sparkles size={16} color={colors.success} />
              <View style={{ flex: 1 }}>
                <Text variant="captionStrong" color={colors.success}>Best offer: {best.coupon.code}</Text>
                <Text variant="caption">Save {rupees(best.savingsPaise)} on this basket</Text>
              </View>
              <Button title={user ? 'Apply' : 'Copy'} size="sm" variant="dark" loading={busy === best.coupon.code} onPress={() => void apply(best.coupon.code)} />
            </View>
          ) : null}

          {cart.coupon ? (
            <View style={[styles.applied, !cart.coupon.valid && { backgroundColor: colors.dangerSoft }]}>
              <Tag size={16} color={cart.coupon.valid ? colors.success : colors.danger} />
              <View style={{ flex: 1 }}>
                <Text variant="captionStrong" color={cart.coupon.valid ? colors.success : colors.danger}>{cart.coupon.code}</Text>
                <Text variant="caption" color={colors.textSecondary}>{cart.coupon.message}</Text>
              </View>
              <PressableScale onPress={() => void removeCoupon()} accessibilityRole="button" accessibilityLabel="Remove coupon" hitSlop={8} style={styles.removeBtn}>
                <X size={14} color={colors.ink} />
              </PressableScale>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <View style={styles.codeInput}>
                <Tag size={16} color={colors.textSecondary} />
                <TextInput
                  value={code}
                  onChangeText={(t) => setCode(t.toUpperCase())}
                  placeholder="Enter coupon code"
                  placeholderTextColor={colors.textTertiary}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  returnKeyType="done"
                  onSubmitEditing={() => void apply(code)}
                  style={styles.codeText}
                  accessibilityLabel="Coupon code"
                />
              </View>
              <Button title="Apply" variant="dark" loading={busy === 'input'} disabled={!code.trim()} onPress={() => void apply(code)} />
            </View>
          )}
          {feedback && !cart.coupon ? (
            <Text variant="caption" color={feedback.ok ? colors.success : colors.danger}>{feedback.text}</Text>
          ) : null}

          {active.length > 0 ? (
            <View style={{ gap: space.sm }}>
              <Text variant="micro" color={colors.textSecondary}>AVAILABLE OFFERS</Text>
              {active.map((c) => {
                const eligible = cart.subtotalSellingPaise >= c.minOrderPaise;
                const applied = cart.coupon?.code === c.code;
                return (
                  <View key={c.code} style={styles.offer}>
                    <View style={{ flex: 1 }}>
                      <Text variant="captionStrong" style={{ letterSpacing: 0.6 }}>{c.code}</Text>
                      <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>{c.title}</Text>
                      {!eligible ? (
                        <Text variant="caption" color={colors.warning} style={{ fontSize: 12 }}>
                          Add {rupees(c.minOrderPaise - cart.subtotalSellingPaise)} more to unlock
                        </Text>
                      ) : null}
                    </View>
                    {applied ? (
                      <Text variant="captionStrong" color={colors.success}>Applied</Text>
                    ) : (
                      <Button
                        title={user ? 'Apply' : 'Copy'}
                        size="sm"
                        variant="outline"
                        disabled={Boolean(user) && !eligible}
                        loading={busy === c.code}
                        onPress={() => void apply(c.code)}
                      />
                    )}
                  </View>
                );
              })}
            </View>
          ) : null}
        </Card>

        <Card>
          <Text variant="heading" style={{ marginBottom: space.md }}>Bill details</Text>
          <BillDetails
            mrp={cart.subtotalMrpPaise}
            productDiscount={cart.productDiscountPaise}
            subtotal={cart.subtotalSellingPaise}
            couponDiscount={cart.couponDiscountPaise}
            couponCode={cart.coupon?.valid ? cart.coupon.code : null}
            deliveryFee={cart.deliveryFeePaise}
            total={cart.grandTotalPaise}
          />
        </Card>

        <PressableScale onPress={() => router.push('/support')} style={styles.help} accessibilityRole="button" accessibilityLabel="Questions or refund help">
          <HelpCircle size={16} color={colors.textSecondary} />
          <Text variant="captionStrong" color={colors.textSecondary}>Questions or refund help?</Text>
        </PressableScale>
      </ScrollView>

      {cart.hasIssues ? (
        <View style={styles.issueBanner}>
          <Text variant="caption" color={colors.danger} center>Please fix the stock issues above before checking out.</Text>
        </View>
      ) : null}
      {/* Sticky checkout bar */}
      <View style={styles.bar}>
        <View style={{ flex: 1 }}>
          <Text variant="caption" color={colors.textSecondary}>{syncing ? 'Updating…' : 'To pay'}</Text>
          <Text variant="title" style={{ fontSize: 20 }}>{rupees(cart.grandTotalPaise)}</Text>
        </View>
        <Button
          title={user ? 'Checkout' : 'Sign in to checkout'}
          size="lg"
          disabled={cart.hasIssues || cart.items.length === 0}
          onPress={checkout}
          iconRight={<ArrowRight size={18} color={colors.ink} />}
          style={{ flex: 1.3 }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  lines: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: space.md,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  lineImage: { width: 60, height: 60, borderRadius: radius.md, overflow: 'hidden' },
  best: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.successSoft,
  },
  applied: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.successSoft,
  },
  removeBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  codeInput: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 46,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: space.md,
  },
  codeText: { flex: 1, fontFamily: fonts.semibold, fontSize: 14, color: colors.text, letterSpacing: 1, paddingVertical: 0 },
  offer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
  },
  help: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: space.sm },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    ...shadow.floating,
  },
  issueBanner: { backgroundColor: colors.dangerSoft, paddingVertical: 6, paddingHorizontal: space.lg },
});
