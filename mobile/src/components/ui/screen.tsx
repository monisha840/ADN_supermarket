// Screen chrome: safe areas, a large-title header, and the toast host.
import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { ScrollView, type ScrollViewProps, StyleSheet, View, type StyleProp, type ViewStyle, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { ChevronLeft, CheckCircle2, AlertCircle, Info } from 'lucide-react-native';
import { colors, radius, shadow, space } from '../../theme/tokens';
import { PressableScale, Text, haptic } from './index';
import { useGutter } from '../../lib/layout';

// ---------------------------------------------------------------- Header
export function Header({
  title,
  subtitle,
  back,
  right,
  large,
}: {
  title?: string;
  subtitle?: string;
  back?: boolean | (() => void);
  right?: React.ReactNode;
  large?: boolean;
}) {
  const gutter = useGutter();
  const insets = useSafeAreaInsets();
  const goBack = () => {
    if (typeof back === 'function') back();
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  return (
    <View style={[styles.header, { paddingTop: insets.top + space.sm, paddingHorizontal: gutter }]}>
      <View style={styles.headerRow}>
        {back ? (
          <PressableScale onPress={goBack} accessibilityRole="button" accessibilityLabel="Go back" style={styles.iconBtn}>
            <ChevronLeft size={22} color={colors.ink} />
          </PressableScale>
        ) : null}
        {!large && title ? (
          <View style={{ flex: 1 }}>
            <Text variant="heading" numberOfLines={1}>{title}</Text>
            {subtitle ? <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>{subtitle}</Text> : null}
          </View>
        ) : (
          <View style={{ flex: 1 }} />
        )}
        {right}
      </View>
      {large && title ? (
        <View style={{ marginTop: space.sm }}>
          <Text variant="display">{title}</Text>
          {subtitle ? <Text variant="caption" color={colors.textSecondary}>{subtitle}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

export function IconButton({ icon, onPress, label, badge }: { icon: React.ReactNode; onPress?: () => void; label: string; badge?: number }) {
  return (
    <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={styles.iconBtn}>
      {icon}
      {badge ? (
        <View style={styles.dot}>
          <Text variant="micro" color={colors.ink}>{badge > 9 ? '9+' : badge}</Text>
        </View>
      ) : null}
    </PressableScale>
  );
}

// ---------------------------------------------------------------- Screen
export function Screen({
  children,
  scroll = true,
  header,
  footer,
  refreshing,
  onRefresh,
  contentStyle,
  scrollProps,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  scrollProps?: ScrollViewProps;
}) {
  const gutter = useGutter();
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      {header}
      {scroll ? (
        <ScrollView
          {...scrollProps}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[{ padding: space.lg, paddingHorizontal: gutter, paddingBottom: (footer ? space.lg : insets.bottom + space.huge) }, contentStyle]}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.ink} colors={[colors.ink]} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, contentStyle]}>{children}</View>
      )}
      {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>{footer}</View> : null}
    </View>
  );
}

// ---------------------------------------------------------------- Toasts
type ToastKind = 'success' | 'error' | 'info';
type Toast = { id: number; message: string; kind: ToastKind };
const ToastCtx = createContext<(message: string, kind?: ToastKind) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const insets = useSafeAreaInsets();
  const show = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = ++seq.current;
    if (kind === 'error') haptic.error();
    else if (kind === 'success') haptic.success();
    setToasts((t) => [...t.slice(-2), { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2600);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      <View pointerEvents="none" style={[styles.toastHost, { top: insets.top + space.sm }]}>
        {toasts.map((t) => (
          <Animated.View key={t.id} entering={FadeInUp.springify().damping(18)} exiting={FadeOutUp.duration(160)} style={styles.toast}>
            {t.kind === 'success' ? <CheckCircle2 size={18} color={colors.brand} /> : t.kind === 'error' ? <AlertCircle size={18} color="#F87171" /> : <Info size={18} color={colors.white} />}
            <Text variant="captionStrong" color={colors.white} style={{ flex: 1 }}>{t.message}</Text>
          </Animated.View>
        ))}
      </View>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  return useContext(ToastCtx);
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  header: { paddingHorizontal: space.lg, paddingBottom: space.md, backgroundColor: colors.page },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    ...shadow.floating,
  },
  toastHost: { position: 'absolute', left: space.lg, right: space.lg, gap: space.sm, zIndex: 999 },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.ink,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
    paddingVertical: 14,
    ...shadow.floating,
  },
});
