// Shop building blocks: product image, add-to-cart stepper, price block, states and sheets.
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  FadeIn,
  FadeOut,
  LinearTransition,
  SlideInDown,
  SlideOutDown,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Minus, Plus, ShoppingBasket, Trash2, WifiOff, X, AlertCircle } from 'lucide-react-native';
import { Button, EmptyState, PressableScale, Skeleton, Text } from '../ui';
import { colors, radius, shadow, space } from '../../theme/tokens';
import { imageUrl } from '../../lib/api';
import { rupees } from '../../lib/format';

// ---------------------------------------------------------------- image
const BLUR_PLACEHOLDER = { blurhash: 'L6Pj0^jE.AyE_3t7t7R**0o#DgR4' };

export function ProductImage({
  src,
  style,
  contentFit = 'cover',
  label,
}: {
  src: string | null | undefined;
  style?: StyleProp<ViewStyle>;
  contentFit?: 'cover' | 'contain';
  label?: string;
}) {
  const uri = imageUrl(src);
  const [failed, setFailed] = useState(false);
  if (!uri || failed) {
    return (
      <View style={[styles.imageFallback, style]} accessibilityLabel={label}>
        <ShoppingBasket size={22} color={colors.textTertiary} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={[{ backgroundColor: colors.muted }, style] as never}
      contentFit={contentFit}
      placeholder={BLUR_PLACEHOLDER}
      transition={220}
      cachePolicy="memory-disk"
      recyclingKey={uri}
      accessibilityLabel={label}
      onError={() => setFailed(true)}
    />
  );
}

// ---------------------------------------------------------------- price
export function Price({ selling, mrp, size = 'md' }: { selling: number; mrp?: number; size?: 'sm' | 'md' | 'lg' }) {
  const showMrp = mrp !== undefined && mrp > selling;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
      <Text variant={size === 'lg' ? 'title' : 'price'} style={size === 'sm' ? { fontSize: 14 } : undefined}>
        {rupees(selling)}
      </Text>
      {showMrp ? (
        <Text variant="caption" color={colors.textTertiary} style={{ textDecorationLine: 'line-through', fontSize: size === 'lg' ? 15 : 12 }}>
          {rupees(mrp)}
        </Text>
      ) : null}
    </View>
  );
}

export function DiscountTag({ percent, style }: { percent: number; style?: StyleProp<ViewStyle> }) {
  if (percent <= 0) return null;
  return (
    <View style={[styles.discountTag, style]}>
      <Text variant="micro" color={colors.brand}>{percent}% OFF</Text>
    </View>
  );
}

// ---------------------------------------------------------------- add / stepper
/**
 * "Add" pill that morphs into a − qty + stepper. Purely visual: the caller wires the cart.
 */
export function QtyControl({
  quantity,
  onAdd,
  onChange,
  disabled,
  max,
  size = 'md',
  label = 'Add',
  soldOutLabel = 'Sold out',
  name,
}: {
  quantity: number;
  onAdd: () => void;
  onChange: (next: number) => void;
  disabled?: boolean;
  max?: number;
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  soldOutLabel?: string;
  name?: string;
}) {
  const h = size === 'lg' ? 50 : size === 'sm' ? 32 : 36;
  const minW = size === 'lg' ? 132 : size === 'sm' ? 72 : 84;
  const pop = useSharedValue(1);
  useEffect(() => {
    if (quantity > 0) pop.value = withSequence(withSpring(1.12, { damping: 10, stiffness: 400 }), withSpring(1, { damping: 14, stiffness: 300 }));
  }, [quantity, pop]);
  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));

  if (quantity <= 0) {
    return (
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={disabled ? `${name ?? 'Item'} is sold out` : `Add ${name ?? 'item'} to cart`}
        disabled={disabled}
        hapticOnPress={false}
        onPress={onAdd}
        style={[
          styles.addBtn,
          { height: h, minWidth: minW },
          disabled && { backgroundColor: colors.muted, borderColor: colors.border },
        ]}
      >
        <Animated.View entering={FadeIn.duration(140)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {!disabled ? <Plus size={size === 'sm' ? 14 : 16} color={colors.ink} strokeWidth={2.6} /> : null}
          <Text variant={size === 'lg' ? 'bodyStrong' : 'captionStrong'} color={disabled ? colors.textTertiary : colors.ink}>
            {disabled ? soldOutLabel : label}
          </Text>
        </Animated.View>
      </PressableScale>
    );
  }

  const atMax = max !== undefined && quantity >= max;
  return (
    <Animated.View
      entering={ZoomIn.springify().damping(16).stiffness(260)}
      layout={LinearTransition.springify().damping(18)}
      style={[styles.stepper, { height: h, minWidth: minW }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={quantity === 1 ? `Remove ${name ?? 'item'}` : `Decrease ${name ?? 'item'} quantity`}
        hitSlop={6}
        onPress={() => onChange(quantity - 1)}
        style={styles.stepBtn}
      >
        {quantity === 1 ? <Trash2 size={size === 'sm' ? 13 : 15} color={colors.ink} /> : <Minus size={size === 'sm' ? 14 : 16} color={colors.ink} strokeWidth={2.6} />}
      </Pressable>
      <Animated.View style={popStyle}>
        <Text variant={size === 'lg' ? 'heading' : 'captionStrong'} style={{ minWidth: 22, textAlign: 'center', fontVariant: ['tabular-nums'] }}>
          {quantity}
        </Text>
      </Animated.View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Increase ${name ?? 'item'} quantity`}
        accessibilityState={{ disabled: atMax }}
        hitSlop={6}
        onPress={() => onChange(quantity + 1)}
        style={[styles.stepBtn, atMax && { opacity: 0.35 }]}
      >
        <Plus size={size === 'sm' ? 14 : 16} color={colors.ink} strokeWidth={2.6} />
      </Pressable>
    </Animated.View>
  );
}

// ---------------------------------------------------------------- states
export function ErrorState({ message, offline, onRetry }: { message?: string | null; offline?: boolean; onRetry?: () => void }) {
  return (
    <EmptyState
      icon={offline ? <WifiOff size={26} color={colors.ink} /> : <AlertCircle size={26} color={colors.ink} />}
      title={offline ? 'You’re offline' : 'Something went wrong'}
      message={offline ? 'Check your internet connection and try again.' : message ?? 'Please try again in a moment.'}
      action={onRetry ? <Button title="Try again" variant="dark" size="sm" onPress={onRetry} /> : undefined}
    />
  );
}

export function GridSkeleton({ count = 6, columnWidth }: { count?: number; columnWidth: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ width: columnWidth, gap: 8 }}>
          <Skeleton height={columnWidth * 0.82} radius={radius.lg} />
          <Skeleton width="80%" height={14} />
          <Skeleton width="50%" height={12} />
          <Skeleton width="40%" height={18} />
        </View>
      ))}
    </View>
  );
}

export function RowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View style={{ gap: space.md }}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          <Skeleton width={64} height={64} radius={radius.md} />
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton width="70%" height={14} />
            <Skeleton width="40%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- bottom sheet
export function Sheet({
  visible,
  onClose,
  title,
  children,
  footer,
  scroll = true,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  scroll?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      {visible ? (
        <View style={StyleSheet.absoluteFill}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(160)} style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
          </Animated.View>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.sheetWrap} pointerEvents="box-none">
            <Animated.View
              entering={SlideInDown.springify().damping(20).stiffness(220)}
              exiting={SlideOutDown.duration(180)}
              style={[styles.sheet, { paddingBottom: footer ? 0 : insets.bottom + space.lg }]}
            >
              <View style={styles.grabber} />
              {title ? (
                <View style={styles.sheetHeader}>
                  <Text variant="heading" style={{ flex: 1 }}>{title}</Text>
                  <PressableScale onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.sheetClose}>
                    <X size={18} color={colors.ink} />
                  </PressableScale>
                </View>
              ) : null}
              {scroll ? (
                <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.lg }}>
                  {children}
                </ScrollView>
              ) : (
                <View style={{ paddingHorizontal: space.xl, paddingBottom: space.lg }}>{children}</View>
              )}
              {footer ? <View style={[styles.sheetFooter, { paddingBottom: insets.bottom + space.md }]}>{footer}</View> : null}
            </Animated.View>
          </KeyboardAvoidingView>
        </View>
      ) : null}
    </Modal>
  );
}

// ---------------------------------------------------------------- list row (settings style)
export function ListRow({
  icon,
  title,
  subtitle,
  right,
  onPress,
  danger,
  last,
}: {
  icon?: React.ReactNode;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  onPress?: () => void;
  danger?: boolean;
  last?: boolean;
}) {
  return (
    <PressableScale onPress={onPress} scaleTo={0.985} accessibilityRole="button" accessibilityLabel={title} style={[styles.listRow, !last && styles.listRowBorder]}>
      {icon ? <View style={[styles.listIcon, danger && { backgroundColor: colors.dangerSoft }]}>{icon}</View> : null}
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" color={danger ? colors.danger : colors.text}>{title}</Text>
        {subtitle ? <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      {right}
    </PressableScale>
  );
}

export function Group({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.group, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  imageFallback: { backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  discountTag: {
    backgroundColor: colors.ink,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.sm,
    alignSelf: 'flex-start',
  },
  addBtn: {
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.brand,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.md,
  },
  stepper: {
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  stepBtn: { width: 32, height: '100%', alignItems: 'center', justifyContent: 'center' },
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    // Full width on phones; a centred card on tablets and in landscape.
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    maxHeight: '90%',
    ...shadow.floating,
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, marginTop: 10, marginBottom: 6 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.md },
  sheetClose: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  sheetFooter: { paddingHorizontal: space.xl, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 14, backgroundColor: colors.surface },
  listRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  listIcon: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  group: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
});

// ---------------------------------------------------------------- signed-out prompt
export function SignInPrompt({ icon, title, message, onSignIn }: { icon: React.ReactNode; title: string; message: string; onSignIn: () => void }) {
  return (
    <Animated.View entering={FadeIn.duration(200)} style={{ width: '100%', maxWidth: 460, alignSelf: 'center', alignItems: 'center', paddingHorizontal: space.xl, gap: space.sm }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.sm }}>
        {icon}
      </View>
      <Text variant="title" center>{title}</Text>
      <Text variant="body" color={colors.textSecondary} center style={{ maxWidth: 300 }}>{message}</Text>
      <Button title="Sign in or create account" size="lg" onPress={onSignIn} style={{ marginTop: space.lg, alignSelf: 'stretch' }} />
    </Animated.View>
  );
}
