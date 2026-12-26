// Orders: every order of the signed-in shopper, newest first, with buy-again.
import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { ReceiptText, ShoppingBag } from 'lucide-react-native';
import { Button, Chip, EmptyState, Text } from '../../components/ui';
import { useToast } from '../../components/ui/screen';
import { colors, space } from '../../theme/tokens';
import { errorMessage } from '../../lib/api';
import type { OrderRecord } from '../../lib/types';
import { useAuth } from '../../context/auth';
import { useCart } from '../../context/cart';
import { useQuery } from '../../components/shop/data';
import { ErrorState, RowSkeleton, SignInPrompt } from '../../components/shop/kit';
import { OrderCard, buyAgain } from '../../components/shop/orders';
import { useGutter } from '../../lib/layout';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'DELIVERED', label: 'Delivered' },
  { id: 'CANCELLED', label: 'Cancelled' },
];

export default function OrdersScreen() {
  const insets = useSafeAreaInsets();
  const gutter = useGutter();
  const toast = useToast();
  const { user } = useAuth();
  const { replace, refresh: refreshCart } = useCart();
  const q = useQuery<OrderRecord[]>(user ? '/api/v1/orders' : null);
  const [filter, setFilter] = useState('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Refresh when the tab comes back into view (e.g. after placing an order).
  const { reload } = q;
  useFocusEffect(
    useCallback(() => {
      if (user) void reload();
    }, [user, reload]),
  );

  const again = async (order: OrderRecord) => {
    setBusyId(order.id);
    try {
      const res = await buyAgain(order.id);
      if (res.cart) replace(res.cart);
      else await refreshCart();
      toast(res.skipped.length ? `Added ${res.added} items (${res.skipped.length} out of stock).` : `Added ${res.added} items to your cart.`);
      router.push('/cart');
    } catch (err) {
      toast(errorMessage(err, 'Unable to re-add items.'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const header = (
    <View style={{ paddingTop: insets.top + space.md, gap: space.md, paddingBottom: space.sm }}>
      <Text variant="display">Orders</Text>
      {user && (q.data?.length ?? 0) > 0 ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {FILTERS.map((f) => (
            <Chip key={f.id} label={f.label} active={filter === f.id} onPress={() => setFilter(f.id)} />
          ))}
        </View>
      ) : null}
    </View>
  );

  if (!user) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.page, paddingHorizontal: space.lg }}>
        {header}
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <SignInPrompt
            icon={<ReceiptText size={30} color={colors.ink} />}
            title="Track your orders"
            message="Sign in to see live order status, invoices and reorder your favourites in one tap."
            onSignIn={() => router.push('/login?next=/orders')}
          />
        </View>
      </View>
    );
  }

  const rows = (q.data ?? []).filter((o) =>
    filter === 'all' ? true : filter === 'active' ? o.orderStatus !== 'DELIVERED' && o.orderStatus !== 'CANCELLED' : o.orderStatus === filter,
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <FlatList
        data={rows}
        keyExtractor={(o) => o.id}
        contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: space.huge, gap: space.md }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refresh} tintColor={colors.ink} colors={[colors.ink]} />}
        ListEmptyComponent={
          q.loading && !q.data ? (
            <RowSkeleton count={4} />
          ) : q.error && !q.data ? (
            <ErrorState message={q.error} offline={q.offline} onRetry={q.refresh} />
          ) : (
            <EmptyState
              icon={<ShoppingBag size={26} color={colors.ink} />}
              title={filter === 'all' ? 'No orders yet' : 'Nothing here'}
              message={filter === 'all' ? 'Your orders will appear here once you place one.' : 'No orders match this filter.'}
              action={filter === 'all' ? <Button title="Start shopping" onPress={() => router.push('/')} /> : undefined}
            />
          )
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={index < 8 ? FadeInDown.delay(index * 40).springify().damping(18) : undefined}>
            <OrderCard order={item} busy={busyId === item.id} onBuyAgain={() => void again(item)} />
          </Animated.View>
        )}
      />
    </View>
  );
}
