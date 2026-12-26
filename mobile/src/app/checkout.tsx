// Checkout: address, delivery date + slot, delivery preferences, rider tip, payment (COD or Razorpay)
// and place order. Request bodies match the website's CheckoutPage exactly.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Banknote, CalendarClock, Check, CreditCard, HeartHandshake, MapPin, Plus, ShieldCheck, ShoppingBag, Sparkles, StickyNote } from 'lucide-react-native';
import { Button, Card, Chip, EmptyState, PressableScale, Skeleton, Text, haptic } from '../components/ui';
import { Header, useToast } from '../components/ui/screen';
import { colors, fonts, radius, shadow, space } from '../theme/tokens';
import { api, errorMessage } from '../lib/api';
import { rupees } from '../lib/format';
import { pickBestCoupon } from '../shared/pricing';
import type { Address, CartSummary, OrderRecord, PublicCoupon } from '../lib/types';
import { useAuth } from '../context/auth';
import { useCart } from '../context/cart';
import { invalidate, useQuery } from '../components/shop/data';
import { Sheet } from '../components/shop/kit';
import { AddressCard, AddressSheet } from '../components/shop/address';
import { SlotPicker } from '../components/shop/SlotPicker';
import { BillDetails } from '../components/shop/bill';
import { RazorpaySheet, type RazorpayOptions, type RazorpaySuccess } from '../components/shop/RazorpaySheet';
import { useGutter } from '../lib/layout';

const INSTRUCTIONS = ['Leave at door', "Don't ring doorbell", 'Call on arrival', 'No plastic bag (eco)'];
const SUBSTITUTIONS = ['Call me to replace', 'Replace with similar item', 'Refund unavailable item'];
const TIPS = [0, 10, 20, 30, 50];

type PlaceOrderResponse = {
  order: OrderRecord;
  payment: { providerOrderId: string | null; amountPaise: number } | null;
  razorpayKeyId: string | null;
};

const newKey = () => `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

function Section({ icon, title, action, children, delay = 0 }: { icon: React.ReactNode; title: string; action?: React.ReactNode; children: React.ReactNode; delay?: number }) {
  return (
    <Animated.View entering={FadeInDown.delay(delay).springify().damping(18)}>
      <Card style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={styles.sectionIcon}>{icon}</View>
          <Text variant="heading" style={{ flex: 1 }}>{title}</Text>
          {action}
        </View>
        {children}
      </Card>
    </Animated.View>
  );
}

export default function CheckoutScreen() {
  const insets = useSafeAreaInsets();
  const gutter = useGutter();
  const toast = useToast();
  const { user, config, booting } = useAuth();
  const { cart, flush, refresh, replace, deliveryDate, setDeliveryDate, slotId, setSlotId, applyCoupon, ready } = useCart();

  const addresses = useQuery<Address[]>(user ? '/api/v1/account/addresses' : null);
  const coupons = useQuery<PublicCoupon[]>('/api/v1/coupons/active');
  const [addressId, setAddressId] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [instructions, setInstructions] = useState<string[]>([]);
  const [substitution, setSubstitution] = useState(SUBSTITUTIONS[0]);
  const [note, setNote] = useState('');
  const [tip, setTip] = useState(0);
  const [customTip, setCustomTip] = useState(false);
  const [chosenMethod, setMethod] = useState<'COD' | 'RAZORPAY'>('COD');
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [applyingBest, setApplyingBest] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rzp, setRzp] = useState<RazorpayOptions | null>(null);
  const pendingOrder = useRef<OrderRecord | null>(null);
  const idemKey = useRef(newKey());

  // Signed-out shoppers sign in first, then come back here.
  useEffect(() => {
    if (!booting && !user) router.replace('/login?next=/checkout');
  }, [booting, user]);

  const codEnabled = Boolean(config?.codEnabled ?? cart.codEnabled);
  const codMax = config?.codMaxOrderPaise ?? cart.codMaxOrderPaise;
  const codBlocked = !codEnabled || (codMax != null && cart.grandTotalPaise > codMax);
  const razorpayOn = Boolean(config?.razorpayConfigured && config?.razorpayKeyId);

  // COD over the store limit (or disabled) falls back to online payment when it is available.
  const method: 'COD' | 'RAZORPAY' = codBlocked && razorpayOn ? 'RAZORPAY' : !razorpayOn ? 'COD' : chosenMethod;

  const slots = config?.deliverySlots ?? [];
  const addressRows = addresses.data ?? [];
  const selectedAddress = addressRows.find((a) => a.id === addressId) ?? addressRows.find((a) => a.isDefault) ?? addressRows[0];
  const best = pickBestCoupon(coupons.data ?? [], cart.subtotalSellingPaise);
  const showBest = best && (!cart.coupon?.valid || best.savingsPaise > cart.couponDiscountPaise);

  const combinedNote = useMemo(() => {
    const parts: string[] = [];
    if (instructions.length) parts.push(`Delivery: ${instructions.join(', ')}`);
    if (substitution) parts.push(`If OOS: ${substitution}`);
    if (tip > 0) parts.push(`Rider tip: Rs.${tip} (on delivery)`);
    if (note.trim()) parts.push(note.trim());
    return parts.join(' | ').slice(0, 300);
  }, [instructions, substitution, tip, note]);

  const finishSuccess = async (order: OrderRecord, paid: boolean) => {
    setPlaced(true);
    invalidate('/api/v1/orders');
    await refresh();
    haptic.success();
    router.replace(`/order-success?id=${order.id}&number=${encodeURIComponent(order.orderNumber)}&method=${paid ? 'RAZORPAY' : 'COD'}`);
  };

  const abandon = async (message: string) => {
    const order = pendingOrder.current;
    setRzp(null);
    pendingOrder.current = null;
    idemKey.current = newKey();
    if (!order) return;
    try {
      const out = await api<{ cancelled: boolean }>('/api/v1/payments/razorpay/abandon', { method: 'POST', body: { orderId: order.id } });
      if (out.cancelled) {
        const again = await api<{ cart?: CartSummary }>(`/api/v1/orders/${order.id}/buy-again`, { method: 'POST' }).catch(() => null);
        if (again?.cart) replace(again.cart);
        else await refresh();
        toast(message, 'info');
        invalidate('/api/v1/orders');
        router.replace('/cart');
        return;
      }
    } catch {
      // the server also expires unpaid orders after 30 minutes
    }
    await refresh();
    router.replace(`/order/${order.id}`);
  };

  const onPaid = async (r: RazorpaySuccess) => {
    const order = pendingOrder.current;
    setRzp(null);
    if (!order) return;
    setPlacing(true);
    try {
      await api('/api/v1/payments/razorpay/verify', {
        method: 'POST',
        body: {
          orderId: order.id,
          razorpayOrderId: r.razorpay_order_id,
          razorpayPaymentId: r.razorpay_payment_id,
          razorpaySignature: r.razorpay_signature,
        },
      });
      await finishSuccess(order, true);
    } catch (err) {
      toast(errorMessage(err, 'Payment received; confirmation is pending. Check the order page shortly.'), 'info');
      setPlaced(true);
      await refresh();
      router.replace(`/order/${order.id}`);
    } finally {
      setPlacing(false);
    }
  };

  const placeOrder = async () => {
    if (!selectedAddress) {
      setError('Please select or add a delivery address.');
      haptic.error();
      return;
    }
    if (slots.length > 0 && !slotId) {
      setError('Please choose a delivery slot.');
      haptic.error();
      return;
    }
    setPlacing(true);
    setError(null);
    try {
      await flush();
      const res = await api<PlaceOrderResponse>('/api/v1/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': idemKey.current },
        body: {
          addressId: selectedAddress.id,
          paymentMethod: method,
          deliverySlotId: slotId || null,
          deliveryDate,
          customerNote: combinedNote || undefined,
        },
      });

      if (method === 'RAZORPAY') {
        if (res.order.orderStatus !== 'PENDING_PAYMENT') {
          // Replayed request for an order that is already paid or cancelled: never reopen payment.
          setPlaced(true);
          await refresh();
          router.replace(`/order/${res.order.id}`);
          return;
        }
        const keyId = res.razorpayKeyId ?? config?.razorpayKeyId ?? null;
        if (!res.payment?.providerOrderId || !keyId) {
          pendingOrder.current = res.order;
          await abandon('Online payment is unavailable right now. Your items are back in your cart.');
          return;
        }
        pendingOrder.current = res.order;
        setRzp({
          key: keyId,
          amount: res.payment.amountPaise,
          currency: 'INR',
          name: config?.storeName ?? 'YelloMart',
          description: `Order ${res.order.orderNumber}`,
          order_id: res.payment.providerOrderId,
          prefill: { name: user?.fullName ?? '', email: user?.email ?? '', contact: selectedAddress.phone || user?.phone || '' },
          notes: { orderNumber: res.order.orderNumber },
        });
        return;
      }

      toast(`Order ${res.order.orderNumber} placed.`);
      await finishSuccess(res.order, false);
    } catch (err) {
      haptic.error();
      setError(errorMessage(err, 'Unable to place order.'));
    } finally {
      setPlacing(false);
    }
  };

  const applyBest = async () => {
    if (!best) return;
    setApplyingBest(true);
    const r = await applyCoupon(best.coupon.code);
    setApplyingBest(false);
    toast(r.ok ? `Applied ${best.coupon.code} — saved ${rupees(best.savingsPaise)}!` : r.message, r.ok ? 'success' : 'error');
  };

  if (!user) return <View style={{ flex: 1, backgroundColor: colors.page }} />;

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        <Header back title="Checkout" />
        <View style={{ padding: space.lg, gap: space.lg }}>
          <Skeleton height={120} radius={radius.xl} />
          <Skeleton height={220} radius={radius.xl} />
          <Skeleton height={160} radius={radius.xl} />
        </View>
      </View>
    );
  }

  if (cart.items.length === 0 && !placed && !rzp) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page }}>
        <Header back title="Checkout" />
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <EmptyState
            icon={<ShoppingBag size={26} color={colors.ink} />}
            title="Your cart is empty"
            message="Add products before starting checkout."
            action={<Button title="Browse products" onPress={() => router.replace('/')} />}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Header back title="Checkout" subtitle={`${cart.itemCount} item${cart.itemCount === 1 ? '' : 's'} · ${rupees(cart.grandTotalPaise)}`} />
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space.lg, paddingHorizontal: gutter, paddingTop: space.xs, gap: space.lg, paddingBottom: space.xxl }}>
        {/* Address */}
        <Section
          icon={<MapPin size={16} color={colors.ink} />}
          title="Deliver to"
          action={
            (addresses.data?.length ?? 0) > 0 ? (
              <PressableScale onPress={() => setPickerOpen(true)} accessibilityRole="button" accessibilityLabel="Change address" hitSlop={8}>
                <Text variant="captionStrong" style={styles.link}>Change</Text>
              </PressableScale>
            ) : undefined
          }
        >
          {addresses.loading && !addresses.data ? (
            <Skeleton height={86} radius={radius.xl} />
          ) : selectedAddress ? (
            <AddressCard address={selectedAddress} right={<View />} />
          ) : (
            <PressableScale onPress={() => setFormOpen(true)} style={styles.addAddress} accessibilityRole="button" accessibilityLabel="Add delivery address">
              <Plus size={18} color={colors.ink} />
              <Text variant="bodyStrong">Add a delivery address</Text>
            </PressableScale>
          )}
        </Section>

        {/* Slot */}
        {slots.length > 0 ? (
          <Section icon={<CalendarClock size={16} color={colors.ink} />} title="Delivery slot" delay={40}>
            <SlotPicker slots={slots} date={deliveryDate} onDate={setDeliveryDate} slotId={slotId} onSlot={setSlotId} />
          </Section>
        ) : null}

        {/* Preferences */}
        <Section icon={<StickyNote size={16} color={colors.ink} />} title="Delivery preferences" delay={80}>
          <Text variant="captionStrong" color={colors.textSecondary}>Instructions</Text>
          <View style={styles.wrap}>
            {INSTRUCTIONS.map((i) => (
              <Chip key={i} label={i} active={instructions.includes(i)} onPress={() => setInstructions((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))} />
            ))}
          </View>
          <Text variant="captionStrong" color={colors.textSecondary}>If an item is out of stock</Text>
          <View style={styles.wrap}>
            {SUBSTITUTIONS.map((s) => (
              <Chip key={s} label={s} active={substitution === s} onPress={() => setSubstitution(s)} />
            ))}
          </View>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Gate code, landmark hint, preferred floor… (optional)"
            placeholderTextColor={colors.textTertiary}
            maxLength={200}
            multiline
            style={styles.note}
            accessibilityLabel="Additional note"
          />
        </Section>

        {/* Tip */}
        <Section icon={<HeartHandshake size={16} color={colors.ink} />} title="Tip your delivery partner" delay={120}>
          <Text variant="caption" color={colors.textSecondary} style={{ marginTop: -space.sm }}>100% goes to your rider, paid on delivery.</Text>
          <View style={styles.wrap}>
            {TIPS.map((t) => (
              <Chip key={t} label={t === 0 ? 'None' : `₹${t}`} active={!customTip && tip === t} onPress={() => { setCustomTip(false); setTip(t); }} />
            ))}
            <Chip label="Custom" active={customTip} onPress={() => setCustomTip(true)} />
          </View>
          {customTip ? (
            <TextInput
              value={tip ? String(tip) : ''}
              onChangeText={(v) => setTip(Math.max(0, Math.min(500, Math.floor(Number(v.replace(/[^0-9]/g, '')) || 0))))}
              keyboardType="number-pad"
              placeholder="Amount in ₹ (0–500)"
              placeholderTextColor={colors.textTertiary}
              style={[styles.note, { minHeight: 46 }]}
              accessibilityLabel="Custom tip amount"
            />
          ) : null}
        </Section>

        {/* Payment */}
        <Section icon={<ShieldCheck size={16} color={colors.ink} />} title="Payment method" delay={160}>
          <PaymentOption
            icon={<Banknote size={20} color={colors.ink} />}
            title="Cash on delivery"
            subtitle={!codEnabled ? 'Currently disabled by the store.' : codBlocked ? `Available for orders up to ${rupees(codMax ?? 0)}.` : 'Pay with cash or UPI when your order arrives.'}
            selected={method === 'COD'}
            disabled={codBlocked}
            onPress={() => setMethod('COD')}
          />
          {razorpayOn ? (
            <PaymentOption
              icon={<CreditCard size={20} color={colors.ink} />}
              title="Pay online"
              subtitle="UPI, cards, net banking and wallets via Razorpay."
              selected={method === 'RAZORPAY'}
              onPress={() => setMethod('RAZORPAY')}
            />
          ) : null}
        </Section>

        {/* Bill */}
        <Animated.View entering={FadeInDown.delay(200).springify().damping(18)}>
          <Card style={{ gap: space.md }}>
            <Text variant="heading">Bill summary</Text>
            {showBest && best ? (
              <View style={styles.best}>
                <Sparkles size={16} color={colors.success} />
                <View style={{ flex: 1 }}>
                  <Text variant="captionStrong" color={colors.success}>{best.coupon.code} saves you {rupees(best.savingsPaise)}</Text>
                  <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>{best.coupon.title}</Text>
                </View>
                <Button title="Apply" size="sm" variant="dark" loading={applyingBest} onPress={applyBest} />
              </View>
            ) : null}
            <BillDetails
              mrp={cart.subtotalMrpPaise}
              productDiscount={cart.productDiscountPaise}
              subtotal={cart.subtotalSellingPaise}
              couponDiscount={cart.couponDiscountPaise}
              couponCode={cart.coupon?.valid ? cart.coupon.code : null}
              deliveryFee={cart.deliveryFeePaise}
              total={cart.grandTotalPaise}
              tipRupees={tip}
            />
          </Card>
        </Animated.View>

        {error ? (
          <View style={styles.error}>
            <Text variant="captionStrong" color={colors.danger}>{error}</Text>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
        <View style={{ flex: 1 }}>
          <Text variant="caption" color={colors.textSecondary}>{method === 'COD' ? 'Pay on delivery' : 'Pay now'}</Text>
          <Text variant="title" style={{ fontSize: 20 }}>{rupees(cart.grandTotalPaise)}</Text>
        </View>
        <Button
          title={method === 'COD' ? 'Place order' : 'Pay & place order'}
          size="lg"
          loading={placing}
          disabled={cart.hasIssues || !selectedAddress || (method === 'COD' && codBlocked)}
          onPress={placeOrder}
          style={{ flex: 1.4 }}
        />
      </View>

      <Sheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Choose address"
        footer={<Button title="Add new address" variant="outline" size="lg" full icon={<Plus size={18} color={colors.ink} />} onPress={() => { setPickerOpen(false); setFormOpen(true); }} />}
      >
        <View style={{ gap: space.md }}>
          {(addresses.data ?? []).map((a) => (
            <AddressCard
              key={a.id}
              address={a}
              selected={a.id === selectedAddress?.id}
              onPress={() => {
                setAddressId(a.id);
                setPickerOpen(false);
              }}
            />
          ))}
        </View>
      </Sheet>

      <AddressSheet
        visible={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={(a) => {
          addresses.setData((prev) => [a, ...(prev ?? []).map((x) => (a.isDefault ? { ...x, isDefault: false } : x))]);
          setAddressId(a.id);
        }}
      />

      <RazorpaySheet
        options={rzp}
        onSuccess={(r) => void onPaid(r)}
        onDismiss={() => void abandon('Payment was not completed. The order was cancelled and your items are back in your cart.')}
        onError={(m) => void abandon(`${m} Your items are back in your cart; please try again.`)}
        onFailedAttempt={(m) => toast(m, 'error')}
      />
    </View>
  );
}

function PaymentOption({
  icon,
  title,
  subtitle,
  selected,
  disabled,
  onPress,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={title}
      style={[styles.payment, selected && styles.paymentOn]}
    >
      <View style={styles.payIcon}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" color={colors.textSecondary}>{subtitle}</Text>
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <Check size={12} color={colors.white} strokeWidth={3} /> : null}</View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  sectionIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  link: { textDecorationLine: 'underline', textDecorationColor: colors.brand },
  addAddress: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    height: 56,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  note: {
    minHeight: 64,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.text,
    textAlignVertical: 'top',
  },
  payment: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  paymentOn: { borderColor: colors.ink, backgroundColor: colors.page },
  payIcon: { width: 40, height: 40, borderRadius: radius.md, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  best: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.successSoft },
  error: { backgroundColor: colors.dangerSoft, borderRadius: radius.lg, padding: space.md },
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
});
