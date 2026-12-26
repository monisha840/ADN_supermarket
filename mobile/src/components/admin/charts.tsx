// Lightweight charts built from Views + react-native-svg (no chart library).
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, G } from 'react-native-svg';
import { colors, radius, space } from '../../theme/tokens';
import { Text, haptic } from '../ui';

// ---------------------------------------------------------------- vertical bars
function Bar({ ratio, index, active, height }: { ratio: number; index: number; active: boolean; height: number }) {
  const h = useSharedValue(0);
  useEffect(() => {
    h.value = withDelay(index * 35, withSpring(Math.max(ratio, 0.02) * height, { damping: 16, stiffness: 140 }));
  }, [ratio, index, height, h]);
  const style = useAnimatedStyle(() => ({ height: h.value }));
  return <Animated.View style={[styles.bar, { backgroundColor: active ? colors.brand : colors.ink }, style]} />;
}

/**
 * Animated bar chart. Tap a bar to inspect it; the latest bar is highlighted by default.
 */
export function BarChart({
  data,
  height = 150,
  formatValue,
  formatLabel,
  caption,
}: {
  data: { label: string; value: number; sub?: string }[];
  height?: number;
  formatValue: (v: number) => string;
  formatLabel?: (label: string) => string;
  caption?: (d: { label: string; value: number; sub?: string }) => string;
}) {
  const [sel, setSel] = useState<number | null>(null);
  if (!data.length) {
    return (
      <View style={{ height, alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="caption" color={colors.textTertiary}>No data in this period yet</Text>
      </View>
    );
  }
  const max = Math.max(...data.map((d) => d.value), 1);
  const active = sel ?? data.length - 1;
  const cur = data[active];
  const fl = formatLabel ?? ((l: string) => l);
  const showEvery = data.length > 10 ? Math.ceil(data.length / 6) : 1;
  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: 2 }}>
        <Text variant="title" style={{ fontVariant: ['tabular-nums'] }}>{formatValue(cur.value)}</Text>
        <Text variant="caption" color={colors.textSecondary}>{caption ? caption(cur) : fl(cur.label)}</Text>
      </View>
      <View style={[styles.chart, { height }]}>
        {data.map((d, i) => (
          <Pressable
            key={`${d.label}-${i}`}
            style={styles.barSlot}
            onPress={() => {
              haptic.select();
              setSel(i);
            }}
            accessibilityRole="button"
            accessibilityLabel={`${fl(d.label)}: ${formatValue(d.value)}`}
          >
            <Bar ratio={d.value / max} index={i} active={i === active} height={height} />
          </Pressable>
        ))}
      </View>
      <View style={styles.axis}>
        {data.map((d, i) => (
          <View key={`${d.label}-l-${i}`} style={{ flex: 1, alignItems: 'center' }}>
            {i % showEvery === 0 || i === data.length - 1 ? (
              <Text variant="micro" color={i === active ? colors.ink : colors.textTertiary} numberOfLines={1} style={{ fontSize: 9 }}>
                {fl(d.label)}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- donut
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function Arc({ r, c, stroke, color, length, offset, index }: { r: number; c: number; stroke: number; color: string; length: number; offset: number; index: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(index * 90, withTiming(1, { duration: 650 }));
  }, [p, index, length]);
  const props = useAnimatedProps(() => ({ strokeDasharray: `${Math.max(length * p.value - 2, 0)} ${c}` }));
  return (
    <AnimatedCircle
      cx={0}
      cy={0}
      r={r}
      stroke={color}
      strokeWidth={stroke}
      fill="none"
      strokeDashoffset={-offset}
      strokeLinecap="butt"
      animatedProps={props}
    />
  );
}

export function Donut({
  segments,
  size = 132,
  stroke = 16,
  center,
  centerSub,
}: {
  segments: { label: string; value: number; color: string }[];
  size?: number;
  stroke?: number;
  center?: string;
  centerSub?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <G x={size / 2} y={size / 2} rotation={-90}>
          <Circle cx={0} cy={0} r={r} stroke={colors.muted} strokeWidth={stroke} fill="none" />
          {segments.map((s, i) => {
            const len = (s.value / total) * c;
            const off = segments.slice(0, i).reduce((sum, x) => sum + (x.value / total) * c, 0);
            return <Arc key={s.label} r={r} c={c} stroke={stroke} color={s.color} length={len} offset={off} index={i} />;
          })}
        </G>
      </Svg>
      {center ? <Text variant="heading" style={{ fontVariant: ['tabular-nums'] }}>{center}</Text> : null}
      {centerSub ? <Text variant="micro" color={colors.textSecondary}>{centerSub}</Text> : null}
    </View>
  );
}

export function Legend({ items }: { items: { label: string; value: string; color: string }[] }) {
  return (
    <View style={{ gap: space.sm, flex: 1 }}>
      {items.map((it) => (
        <View key={it.label} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: it.color }} />
          <Text variant="caption" color={colors.textSecondary} style={{ flex: 1 }} numberOfLines={1}>{it.label}</Text>
          <Text variant="captionStrong" style={{ fontVariant: ['tabular-nums'] }}>{it.value}</Text>
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- stacked proportion bar
export function StackedBar({ segments, height = 10 }: { segments: { value: number; color: string }[]; height?: number }) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  return (
    <View style={{ flexDirection: 'row', height, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.muted, gap: 2 }}>
      {segments.filter((s) => s.value > 0).map((s, i) => (
        <View key={i} style={{ flex: s.value / total, backgroundColor: s.color }} />
      ))}
    </View>
  );
}

/** Palette for categorical series, brand-first, readable on white. */
export const seriesColors = [colors.ink, colors.brand, '#16A34A', '#2563EB', '#D97706', '#A3A39E', '#DC2626'];

const styles = StyleSheet.create({
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  barSlot: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  bar: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 2, borderBottomRightRadius: 2 },
  axis: { flexDirection: 'row', gap: 4, marginTop: -space.xs },
});
