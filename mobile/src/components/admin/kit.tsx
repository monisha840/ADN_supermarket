// Admin building blocks: data loading, actions with demo-aware errors, sheets, toggles, lists.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  SlideInDown,
  SlideOutDown,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  interpolateColor,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { AlertTriangle, Check, ChevronRight, Lock, Search, WifiOff, X } from 'lucide-react-native';
import { api, ApiError, errorMessage } from '../../lib/api';
import { colors, fonts, radius, space, motion } from '../../theme/tokens';
import { Button, Card, Chip, EmptyState, PressableScale, Row, Skeleton, Text, haptic } from '../ui';
import { useToast } from '../ui/screen';

// ---------------------------------------------------------------- data loading
export type AdminData<T> = {
  data: T | null;
  setData: React.Dispatch<React.SetStateAction<T | null>>;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  /** Pull-to-refresh: shows the spinner. */
  refresh: () => Promise<void>;
  /** Silent re-fetch after a write. */
  reload: () => Promise<void>;
};

/** Loads an admin endpoint, re-fetches silently whenever the screen regains focus. Pass null to skip. */
export function useAdminData<T>(path: string | null): AdminData<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const loadedOnce = useRef(false);
  const focusedOnce = useRef(false);

  const fetchNow = useCallback(async () => {
    if (!path) return;
    const id = ++seq.current;
    try {
      const res = await api<T>(path);
      if (id === seq.current) {
        setData(res);
        setError(null);
        loadedOnce.current = true;
      }
    } catch (err) {
      if (id === seq.current) setError(errorMessage(err));
    }
  }, [path]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (path) await fetchNow();
      if (alive) setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [path, fetchNow]);

  useFocusEffect(
    useCallback(() => {
      // Skip the first focus (the effect above loads); afterwards refresh silently on every return.
      if (focusedOnce.current && loadedOnce.current) void fetchNow();
      focusedOnce.current = true;
    }, [fetchNow]),
  );

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await fetchNow();
    setRefreshing(false);
  }, [fetchNow]);

  return { data, setData, loading, refreshing, error, refresh, reload: fetchNow };
}

// ---------------------------------------------------------------- actions
/** True when the server refused the action because this is the public demo account. */
export function isDemoRestricted(err: unknown): boolean {
  return err instanceof ApiError && err.code === 'DEMO_RESTRICTED';
}

/**
 * Wraps a write call and resolves true on success: success toast + haptic, error toast. A 403 DEMO_RESTRICTED answer
 * is shown as an informational toast with the server's message, never as a crash.
 */
export function useAdminAction() {
  const toast = useToast();
  return useCallback(
    async <R,>(fn: () => Promise<R>, success?: string | ((r: R) => string)): Promise<boolean> => {
      try {
        const r = await fn();
        if (success) toast(typeof success === 'function' ? success(r) : success, 'success');
        return true;
      } catch (err) {
        if (isDemoRestricted(err)) toast(errorMessage(err), 'info');
        else toast(errorMessage(err), 'error');
        return false;
      }
    },
    [toast],
  );
}

// ---------------------------------------------------------------- motion
/** Staggered entrance for list items and cards. */
export function Appear({ index = 0, children, style }: { index?: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  // Only the first screenful animates in; rows recycled further down a long list render instantly.
  if (index > 10) return <View style={style}>{children}</View>;
  return (
    <Animated.View entering={FadeInDown.delay(index * 40).springify().damping(20).stiffness(200)} style={style}>
      {children}
    </Animated.View>
  );
}

// ---------------------------------------------------------------- states
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <EmptyState
      icon={<WifiOff size={26} color={colors.ink} />}
      title="Couldn't load this"
      message={message}
      action={onRetry ? <Button title="Try again" variant="dark" size="sm" onPress={onRetry} /> : undefined}
    />
  );
}

export function LoadingCards({ count = 4, height = 86 }: { count?: number; height?: number }) {
  return (
    <View style={{ gap: space.md }}>
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i} style={{ gap: 10 }}>
          <Skeleton width="45%" height={14} />
          <Skeleton width="80%" height={12} />
          {height > 70 ? <Skeleton width="30%" height={12} /> : null}
        </Card>
      ))}
    </View>
  );
}

/** Explains a demo restriction inline, in place of the controls the demo account cannot use. */
export function DemoNotice({ title = 'Read-only in the demo', message }: { title?: string; message: string }) {
  return (
    <View style={styles.demoNotice}>
      <View style={styles.demoIcon}>
        <Lock size={15} color={colors.ink} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="captionStrong">{title}</Text>
        <Text variant="caption" color={colors.textSecondary}>{message}</Text>
      </View>
    </View>
  );
}

export function Callout({ tone = 'warning', title, message }: { tone?: 'warning' | 'info' | 'danger'; title?: string; message: string }) {
  const bg = tone === 'warning' ? colors.warningSoft : tone === 'danger' ? colors.dangerSoft : colors.infoSoft;
  const fg = tone === 'warning' ? colors.warning : tone === 'danger' ? colors.danger : colors.info;
  return (
    <View style={[styles.callout, { backgroundColor: bg }]}>
      <AlertTriangle size={16} color={fg} style={{ marginTop: 2 }} />
      <View style={{ flex: 1, gap: 2 }}>
        {title ? <Text variant="captionStrong">{title}</Text> : null}
        <Text variant="caption" color={colors.inkSoft}>{message}</Text>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- inputs
export function SearchBar({
  value,
  onChangeText,
  onSubmit,
  placeholder = 'Search',
  style,
}: {
  value: string;
  onChangeText: (v: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.search, style]}>
      <Search size={18} color={colors.textTertiary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        selectionColor={colors.ink}
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
        style={styles.searchInput}
        accessibilityLabel={placeholder}
      />
      {value ? (
        <Pressable
          onPress={() => {
            onChangeText('');
            if (onSubmit) setTimeout(onSubmit, 0);
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
        >
          <X size={16} color={colors.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Animated on/off switch. */
export function Toggle({ value, onValueChange, disabled, label }: { value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean; label?: string }) {
  const p = useSharedValue(value ? 1 : 0);
  useEffect(() => {
    p.value = withSpring(value ? 1 : 0, motion.spring);
  }, [value, p]);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.value, [0, 1], [colors.borderStrong, colors.success]) }));
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: p.value * 18 }] }));
  return (
    <Pressable
      disabled={disabled}
      onPress={() => {
        haptic.select();
        onValueChange(!value);
      }}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      style={{ opacity: disabled ? 0.45 : 1 }}
    >
      <Animated.View style={[styles.track, track]}>
        <Animated.View style={[styles.knob, knob]} />
      </Animated.View>
    </Pressable>
  );
}

export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  style,
}: {
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}
      style={[{ flexGrow: 0, marginHorizontal: -space.lg }, style]}
    >
      {options.map((o) => (
        <Chip key={o.value} label={o.label} count={o.count} active={o.value === value} onPress={() => onChange(o.value)} />
      ))}
    </ScrollView>
  );
}

/** Segmented control with a sliding indicator. */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const [width, setWidth] = useState(0);
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useSharedValue(0);
  const seg = width / options.length;
  useEffect(() => {
    x.value = withSpring(idx * seg, motion.spring);
  }, [idx, seg, x]);
  const ind = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View style={styles.segment} onLayout={(e) => setWidth(e.nativeEvent.layout.width - 8)}>
      {width > 0 ? <Animated.View style={[styles.segmentInd, { width: seg }, ind]} /> : null}
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => {
            haptic.select();
            onChange(o.value);
          }}
          style={styles.segmentItem}
          accessibilityRole="tab"
          accessibilityState={{ selected: o.value === value }}
        >
          <Text variant="captionStrong" color={o.value === value ? colors.ink : colors.textSecondary} numberOfLines={1}>
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- rows
export function KV({ label, value, mono, strong, color }: { label: string; value: React.ReactNode; mono?: boolean; strong?: boolean; color?: string }) {
  return (
    <View style={styles.kv}>
      <Text variant="caption" color={colors.textSecondary}>{label}</Text>
      {typeof value === 'string' || typeof value === 'number' ? (
        <Text
          variant={strong ? 'bodyStrong' : 'captionStrong'}
          color={color ?? colors.ink}
          style={[{ flexShrink: 1, textAlign: 'right' }, mono && { fontFamily: fonts.mono }]}
          numberOfLines={2}
        >
          {value}
        </Text>
      ) : (
        value
      )}
    </View>
  );
}

export function ListRow({
  title,
  subtitle,
  left,
  right,
  onPress,
  chevron = !!onPress,
  style,
}: {
  title: string;
  subtitle?: string;
  left?: React.ReactNode;
  right?: React.ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const content = (
    <>
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={1}>{title}</Text>
        {subtitle ? <Text variant="caption" color={colors.textSecondary} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {right}
      {chevron ? <ChevronRight size={18} color={colors.textTertiary} /> : null}
    </>
  );
  if (!onPress) return <View style={[styles.listRow, style]}>{content}</View>;
  return (
    <PressableScale onPress={onPress} scaleTo={0.985} accessibilityRole="button" accessibilityLabel={title} style={[styles.listRow, style]}>
      {content}
    </PressableScale>
  );
}

export function IconCircle({ children, bg = colors.muted, size = 40 }: { children: React.ReactNode; bg?: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>{children}</View>;
}

/** Small numeric figure used in KPI strips. */
export function MiniStat({ label, value, color = colors.ink, style }: { label: string; value: string | number; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.miniStat, style]}>
      <Text variant="title" color={color} style={{ fontVariant: ['tabular-nums'] }}>{value}</Text>
      <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>{label}</Text>
    </View>
  );
}

export function StatStrip({ items }: { items: { label: string; value: string | number; color?: string }[] }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -space.lg }} contentContainerStyle={{ gap: space.sm, paddingHorizontal: space.lg }}>
      {items.map((it) => (
        <MiniStat key={it.label} label={it.label} value={it.value} color={it.color} />
      ))}
    </ScrollView>
  );
}

// ---------------------------------------------------------------- bottom sheet
/**
 * Bottom-sheet modal: dimmed backdrop, spring slide-up, keyboard aware. Content scrolls; `footer` stays pinned.
 * Kept mounted briefly after closing so the exit animation can play.
 */
export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  footer,
  scroll = true,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  scroll?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  const shown = visible;
  useEffect(() => {
    if (visible) return;
    const t = setTimeout(() => setMounted(false), 260);
    return () => clearTimeout(t);
  }, [visible]);
  if (!mounted) return null;
  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="none" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, justifyContent: 'flex-end' }}>
        {shown ? (
          <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(200)} style={StyleSheet.absoluteFill}>
            <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel="Close" />
          </Animated.View>
        ) : null}
        {shown ? (
          <Animated.View
            entering={SlideInDown.springify().damping(22).stiffness(220)}
            exiting={SlideOutDown.duration(220)}
            style={[styles.sheet, { paddingBottom: footer ? 0 : insets.bottom + space.lg, maxHeight: '90%' }]}
          >
            <View style={styles.grabber} />
            {title ? (
              <Row style={{ paddingHorizontal: space.xl, paddingBottom: space.md, alignItems: 'flex-start' }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="title">{title}</Text>
                  {subtitle ? <Text variant="caption" color={colors.textSecondary}>{subtitle}</Text> : null}
                </View>
                <PressableScale onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.sheetClose}>
                  <X size={18} color={colors.ink} />
                </PressableScale>
              </Row>
            ) : null}
            {scroll ? (
              <ScrollView
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.lg }}
              >
                {children}
              </ScrollView>
            ) : (
              <View style={{ paddingHorizontal: space.xl, paddingBottom: space.lg, flexShrink: 1 }}>{children}</View>
            )}
            {footer ? (
              <View style={[styles.sheetFooter, { paddingBottom: insets.bottom + space.md }]}>{footer}</View>
            ) : null}
          </Animated.View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Confirmation before irreversible actions. */
export function ConfirmSheet({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  tone = 'dark',
  loading,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel?: string;
  tone?: 'dark' | 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onCancel} scroll={false}>
      <View style={{ gap: space.sm, paddingTop: space.sm }}>
        <Text variant="title">{title}</Text>
        {message ? <Text variant="body" color={colors.textSecondary}>{message}</Text> : null}
        <Row style={{ marginTop: space.lg }}>
          <Button title="Cancel" variant="outline" onPress={onCancel} style={{ flex: 1 }} />
          <Button title={confirmLabel} variant={tone} loading={loading} onPress={onConfirm} style={{ flex: 1 }} />
        </Row>
      </View>
    </Sheet>
  );
}

export type SelectOption<T extends string> = { value: T; label: string; hint?: string; right?: React.ReactNode; disabled?: boolean };

/** Single-choice picker in a bottom sheet. */
export function SelectSheet<T extends string>({
  visible,
  title,
  subtitle,
  options,
  value,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  options: SelectOption<T>[];
  value?: T | null;
  onSelect: (v: T) => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title} subtitle={subtitle}>
      <View style={{ gap: space.xs }}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <PressableScale
              key={o.value || '_none'}
              disabled={o.disabled}
              onPress={() => {
                onSelect(o.value);
                onClose();
              }}
              scaleTo={0.985}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[styles.option, active && { borderColor: colors.ink, backgroundColor: colors.muted }]}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{o.label}</Text>
                {o.hint ? <Text variant="caption" color={colors.textSecondary}>{o.hint}</Text> : null}
              </View>
              {o.right}
              {active ? <Check size={18} color={colors.ink} /> : null}
            </PressableScale>
          );
        })}
      </View>
    </Sheet>
  );
}

/** Field that opens a SelectSheet. */
export function SelectField({ label, value, placeholder = 'Select', onPress }: { label: string; value?: string | null; placeholder?: string; onPress: () => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="captionStrong" color={colors.textSecondary}>{label}</Text>
      <PressableScale onPress={onPress} scaleTo={0.99} accessibilityRole="button" accessibilityLabel={label} style={styles.selectField}>
        <Text variant="body" color={value ? colors.text : colors.textTertiary} style={{ flex: 1 }} numberOfLines={1}>
          {value || placeholder}
        </Text>
        <ChevronRight size={18} color={colors.textTertiary} style={{ transform: [{ rotate: '90deg' }] }} />
      </PressableScale>
    </View>
  );
}

/** Two fields side by side. */
export function FieldRow({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md }}>
      {React.Children.map(children, (c) => (c ? <View style={{ flex: 1 }}>{c}</View> : null))}
    </View>
  );
}

/** Thin progress bar with an animated fill (0..1). */
export function ProgressBar({ value, color = colors.ink, height = 6, track = colors.muted }: { value: number; color?: string; height?: number; track?: string }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withTiming(Math.max(0, Math.min(1, value)), { duration: 600 });
  }, [value, w]);
  const fill = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  return (
    <View style={{ height, borderRadius: height, backgroundColor: track, overflow: 'hidden' }}>
      <Animated.View style={[{ height, borderRadius: height, backgroundColor: color }, fill]} />
    </View>
  );
}

/** Parses a rupee text field; returns NaN for blank/invalid. */
export function num(v: string): number {
  const t = v.replace(/[₹,\s]/g, '');
  return t === '' ? NaN : Number(t);
}

const styles = StyleSheet.create({
  demoNotice: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'flex-start',
    padding: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.brandSoft,
  },
  demoIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  callout: { flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: radius.md },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 46,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, fontFamily: fonts.medium, fontSize: 15, color: colors.text, paddingVertical: 0 },
  track: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: 'center' },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.white },
  segment: { flexDirection: 'row', backgroundColor: colors.muted, borderRadius: radius.md, padding: 4, height: 42 },
  segmentInd: { position: 'absolute', top: 4, left: 4, bottom: 4, borderRadius: radius.sm, backgroundColor: colors.surface },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.md, paddingVertical: 7 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  miniStat: {
    minWidth: 118,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 2,
  },
  sheet: {
    // Full width on phones; a centred card on tablets and in landscape.
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingTop: space.sm,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong, marginBottom: space.md },
  sheetClose: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  sheetFooter: { paddingHorizontal: space.xl, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  selectField: {
    minHeight: 50,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
  },
});

// ---------------------------------------------------------------- identity
export function Avatar({ name, size = 40, bg = colors.brandSoft }: { name: string | null | undefined; size?: number; bg?: string }) {
  const letters = (name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant={size > 44 ? 'heading' : 'captionStrong'} color={colors.ink}>{letters || '?'}</Text>
    </View>
  );
}

/** Small "Demo mode" pill shown in admin headers for the public demo account. */
export function DemoPill() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: colors.ink, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brand }} />
      <Text variant="micro" color={colors.white}>DEMO MODE · SAMPLE DATA</Text>
    </View>
  );
}
