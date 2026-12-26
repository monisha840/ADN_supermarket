// YelloMart mobile UI kit. Every screen should be built from these so the app stays consistent.
import React, { useEffect } from 'react';
import {
  ActivityIndicator,
  Pressable,
  type PressableProps,
  StyleSheet,
  Text as RNText,
  type TextProps,
  TextInput,
  type TextInputProps,
  View,
  type ViewProps,
  type StyleProp,
  type ViewStyle,
  type TextStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { colors, fonts, radius, shadow, space, type, motion } from '../../theme/tokens';

// ---------------------------------------------------------------- Text
type Variant = keyof typeof type;
export function Text({
  variant = 'body',
  color = colors.text,
  center,
  style,
  ...rest
}: TextProps & { variant?: Variant; color?: string; center?: boolean }) {
  return (
    <RNText
      {...rest}
      allowFontScaling
      maxFontSizeMultiplier={1.3}
      style={[type[variant], { color }, center && { textAlign: 'center' }, style]}
    />
  );
}

// ---------------------------------------------------------------- Haptics
export const haptic = {
  light: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  medium: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}),
  success: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  error: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}),
  select: () => void Haptics.selectionAsync().catch(() => {}),
};

// ---------------------------------------------------------------- PressableScale
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressableScaleProps = PressableProps & {
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  hapticOnPress?: boolean;
};

/** Pressable with a spring scale-down on touch. Use it for every tappable card, chip and row. */
export function PressableScale({
  style,
  scaleTo = motion.pressScale,
  hapticOnPress = true,
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  ...rest
}: PressableScaleProps) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        scale.set(withSpring(scaleTo, motion.spring));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.set(withSpring(1, motion.spring));
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (hapticOnPress) haptic.light();
        onPress?.(e);
      }}
      style={[style, animated, disabled && { opacity: 0.5 }]}
    />
  );
}

// ---------------------------------------------------------------- Button
type ButtonVariant = 'primary' | 'dark' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';
export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  loading,
  disabled,
  icon,
  iconRight,
  full,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  iconRight?: React.ReactNode;
  full?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const bg: Record<ButtonVariant, string> = {
    primary: colors.brand,
    dark: colors.ink,
    outline: colors.surface,
    ghost: 'transparent',
    danger: colors.danger,
  };
  const fg: Record<ButtonVariant, string> = {
    primary: colors.ink,
    dark: colors.white,
    outline: colors.ink,
    ghost: colors.ink,
    danger: colors.white,
  };
  const h = size === 'lg' ? 54 : size === 'sm' ? 36 : 46;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        styles.button,
        {
          height: h,
          paddingHorizontal: size === 'sm' ? space.md : space.xl,
          backgroundColor: bg[variant],
          borderColor: variant === 'outline' ? colors.borderStrong : 'transparent',
          alignSelf: full ? 'stretch' : 'auto',
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg[variant]} />
      ) : (
        <>
          {icon}
          <Text variant={size === 'sm' ? 'captionStrong' : 'bodyStrong'} color={fg[variant]}>
            {title}
          </Text>
          {iconRight}
        </>
      )}
    </PressableScale>
  );
}

// ---------------------------------------------------------------- Card
export function Card({ style, padded = true, ...rest }: ViewProps & { padded?: boolean }) {
  return <View {...rest} style={[styles.card, padded && { padding: space.lg }, style]} />;
}

// ---------------------------------------------------------------- Input
export type InputRef = React.ComponentRef<typeof TextInput>;
export function Input({
  label,
  error,
  hint,
  right,
  style,
  onFocus,
  onBlur,
  ref,
  ...rest
}: Omit<TextInputProps, 'ref'> & { label?: string; error?: string | null; hint?: string; right?: React.ReactNode; ref?: React.Ref<InputRef> }) {
  {
    const [focused, setFocused] = React.useState(false);
    return (
      <View style={{ gap: 6 }}>
        {label ? <Text variant="captionStrong" color={colors.textSecondary}>{label}</Text> : null}
        <View
          style={[
            styles.input,
            { borderColor: error ? colors.danger : focused ? colors.ink : colors.border },
          ]}
        >
          <TextInput
            ref={ref}
            placeholderTextColor={colors.textTertiary}
            selectionColor={colors.ink}
            {...rest}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            style={[styles.inputText, style as StyleProp<TextStyle>]}
          />
          {right}
        </View>
        {error ? (
          <Text variant="caption" color={colors.danger}>{error}</Text>
        ) : hint ? (
          <Text variant="caption" color={colors.textTertiary}>{hint}</Text>
        ) : null}
      </View>
    );
  }
}

// ---------------------------------------------------------------- Badge / status pill
type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info' | 'dark';
const toneMap: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: colors.muted, fg: colors.textSecondary },
  brand: { bg: colors.brandSoft, fg: colors.ink },
  success: { bg: colors.successSoft, fg: colors.success },
  warning: { bg: colors.warningSoft, fg: colors.warning },
  danger: { bg: colors.dangerSoft, fg: colors.danger },
  info: { bg: colors.infoSoft, fg: colors.info },
  dark: { bg: colors.ink, fg: colors.white },
};
export function Badge({ label, tone = 'neutral', style }: { label: string; tone?: Tone; style?: StyleProp<ViewStyle> }) {
  const t = toneMap[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }, style]}>
      <Text variant="micro" color={t.fg}>{label.toUpperCase()}</Text>
    </View>
  );
}

/** Maps order / payment / ticket statuses to a badge tone. */
export function statusTone(status: string | null | undefined): Tone {
  const s = (status ?? '').toUpperCase();
  if (['DELIVERED', 'PAID', 'CAPTURED', 'COD_COLLECTED', 'SENT', 'RESOLVED', 'RECEIVED', 'ACTIVE', 'ON_TIME'].includes(s)) return 'success';
  if (['CANCELLED', 'FAILED', 'REFUNDED', 'BREACHED', 'EXPIRED', 'REJECTED', 'INACTIVE'].includes(s)) return 'danger';
  if (['OUT_FOR_DELIVERY', 'PACKED', 'CONFIRMED', 'ORDERED', 'IN_PROGRESS', 'SCHEDULED'].includes(s)) return 'info';
  if (['PENDING', 'PENDING_PAYMENT', 'COD_PENDING', 'AT_RISK', 'OPEN', 'DRAFT', 'MOCK_LOGGED', 'NEAR_EXPIRY'].includes(s)) return 'warning';
  if (s === 'PLACED') return 'brand';
  return 'neutral';
}

// ---------------------------------------------------------------- Skeleton
export function Skeleton({ width = '100%', height = 16, radius: r = radius.sm, style }: { width?: number | `${number}%`; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const opacity = useSharedValue(0.55);
  useEffect(() => {
    opacity.value = withRepeat(withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [opacity]);
  const a = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View style={[{ width, height, borderRadius: r, backgroundColor: colors.muted }, a, style]} />;
}

// ---------------------------------------------------------------- Empty / error state
export function EmptyState({ icon, title, message, action }: { icon?: React.ReactNode; title: string; message?: string; action?: React.ReactNode }) {
  return (
    <View style={styles.empty}>
      {icon ? <View style={styles.emptyIcon}>{icon}</View> : null}
      <Text variant="heading" center>{title}</Text>
      {message ? <Text variant="caption" color={colors.textSecondary} center style={{ maxWidth: 280 }}>{message}</Text> : null}
      {action ? <View style={{ marginTop: space.md }}>{action}</View> : null}
    </View>
  );
}

// ---------------------------------------------------------------- Section header / divider / row
export function SectionHeader({ title, action, style }: { title: string; action?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.sectionHeader, style]}>
      <Text variant="heading">{title}</Text>
      {action}
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border }, style]} />;
}

export function Row({ style, gap = space.sm, ...rest }: ViewProps & { gap?: number }) {
  return <View {...rest} style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]} />;
}

/** Key figure tile (dashboards, summaries). */
export function StatTile({ label, value, hint, tone, style }: { label: string; value: string; hint?: string; tone?: 'success' | 'danger' | 'warning'; style?: StyleProp<ViewStyle> }) {
  return (
    <Card style={[{ flex: 1, gap: 4 }, style]}>
      <Text variant="micro" color={colors.textSecondary}>{label.toUpperCase()}</Text>
      <Text variant="title" color={tone ? toneMap[tone].fg : colors.ink}>{value}</Text>
      {hint ? <Text variant="caption" color={colors.textTertiary}>{hint}</Text> : null}
    </Card>
  );
}

/** Horizontal segmented filter chips. */
export function Chip({ label, active, onPress, count }: { label: string; active?: boolean; onPress?: () => void; count?: number }) {
  return (
    <PressableScale
      onPress={() => {
        haptic.select();
        onPress?.();
      }}
      hapticOnPress={false}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[styles.chip, active ? { backgroundColor: colors.ink, borderColor: colors.ink } : null]}
    >
      <Text variant="captionStrong" color={active ? colors.white : colors.text}>
        {label}
        {count !== undefined ? `  ${count}` : ''}
      </Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow.card,
  },
  input: {
    minHeight: 50,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
  },
  inputText: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text, paddingVertical: 12 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill },
  // Capped and centred so full-width actions don't stretch across tablets in landscape.
  empty: { width: '100%', maxWidth: 520, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: space.huge, paddingHorizontal: space.xl },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.md },
  chip: {
    paddingHorizontal: 14,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
