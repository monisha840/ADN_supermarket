// Bottom tabs with a custom, minimal tab bar: a sliding brand pill marks the active tab and the
// cart badge pops whenever something is added.
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated';
import { House, LayoutGrid, ReceiptText, ShoppingBag, User } from 'lucide-react-native';
import { Text, haptic } from '../../components/ui';
import { useCart } from '../../context/cart';
import { colors, motion, space } from '../../theme/tokens';

const ICONS: Record<string, typeof House> = {
  index: House,
  categories: LayoutGrid,
  cart: ShoppingBag,
  orders: ReceiptText,
  account: User,
};
const LABELS: Record<string, string> = {
  index: 'Home',
  categories: 'Categories',
  cart: 'Cart',
  orders: 'Orders',
  account: 'Account',
};

const PILL_W = 56;

function CartBadge({ count, bump }: { count: number; bump: number }) {
  const scale = useSharedValue(1);
  useEffect(() => {
    if (bump > 0) scale.value = withSequence(withSpring(1.35, { damping: 8, stiffness: 420 }), withSpring(1, motion.spring));
  }, [bump, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  if (count <= 0) return null;
  return (
    <Animated.View style={[styles.badge, style]}>
      <Text variant="micro" color={colors.white} style={{ fontSize: 10, letterSpacing: 0 }}>{count > 99 ? '99+' : count}</Text>
    </Animated.View>
  );
}

function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { itemCount, bump } = useCart();
  const [width, setWidth] = useState(0);
  const count = state.routes.length;
  const slot = count > 0 ? width / count : 0;
  const x = useSharedValue(0);

  useEffect(() => {
    if (slot > 0) x.value = withSpring(state.index * slot + (slot - PILL_W) / 2, motion.spring);
  }, [state.index, slot, x]);

  const pillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }], opacity: slot > 0 ? 1 : 0 }));

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.sm) }]}>
      <View style={styles.row} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
        <Animated.View pointerEvents="none" style={[styles.pill, pillStyle]} />
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const Icon = ICONS[route.name] ?? House;
          const label = LABELS[route.name] ?? route.name;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              haptic.select();
              navigateToTab(route.key);
            }
          };
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={route.name === 'cart' && itemCount > 0 ? `${label}, ${itemCount} items` : label}
              style={styles.item}
            >
              <View style={styles.iconWrap}>
                <Icon size={22} color={focused ? colors.ink : colors.textTertiary} strokeWidth={focused ? 2.4 : 2} />
                {route.name === 'cart' ? <CartBadge count={itemCount} bump={bump} /> : null}
              </View>
              <Text variant="micro" color={focused ? colors.ink : colors.textTertiary} style={{ letterSpacing: 0.1, marginTop: 4 }}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false, animation: 'shift' }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="categories" options={{ title: 'Categories' }} />
      <Tabs.Screen name="cart" options={{ title: 'Cart' }} />
      <Tabs.Screen name="orders" options={{ title: 'Orders' }} />
      <Tabs.Screen name="account" options={{ title: 'Account' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: space.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  pill: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: PILL_W,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.brand,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'flex-start', minHeight: 50 },
  iconWrap: { height: 32, width: PILL_W, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 0,
    right: 8,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.ink,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
