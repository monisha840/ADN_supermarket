// Wishlist: saved products with add-to-cart and remove.
import React, { useEffect } from 'react';
import { FlatList, RefreshControl, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Heart } from 'lucide-react-native';
import { Button, EmptyState } from '../components/ui';
import { Header } from '../components/ui/screen';
import { colors, space } from '../theme/tokens';
import type { ProductSummary } from '../lib/types';
import { useAuth } from '../context/auth';
import { useCart } from '../context/cart';
import { useQuery } from '../components/shop/data';
import { ErrorState, GridSkeleton } from '../components/shop/kit';
import { ProductCard } from '../components/shop/ProductCard';
import { gridColumns, tileWidth } from '../lib/layout';

export default function WishlistScreen() {
  const { width } = useWindowDimensions();
  const { user, booting } = useAuth();
  const { wishlistIds } = useCart();
  const q = useQuery<ProductSummary[]>(user ? '/api/v1/account/wishlist' : null);
  const cols = gridColumns(width, 168);
  const colW = tileWidth(width, cols);

  useEffect(() => {
    if (!booting && !user) router.replace('/login?next=/wishlist');
  }, [booting, user]);

  // Hide items un-hearted on this screen right away.
  const rows = (q.data ?? []).filter((p) => wishlistIds.has(p.id));

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Header back title="Wishlist" subtitle={rows.length ? `${rows.length} saved` : undefined} large />
      <FlatList
        data={rows}
        keyExtractor={(p) => p.id}
        key={`grid-${cols}`}
        numColumns={cols}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={{ padding: space.lg, paddingTop: space.xs, gap: space.md, paddingBottom: space.huge }}
        refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refresh} tintColor={colors.ink} colors={[colors.ink]} />}
        ListEmptyComponent={
          q.loading ? (
            <GridSkeleton columnWidth={colW} count={4} />
          ) : q.error ? (
            <ErrorState message={q.error} offline={q.offline} onRetry={q.refresh} />
          ) : (
            <EmptyState
              icon={<Heart size={26} color={colors.ink} />}
              title="Your wishlist is empty"
              message="Tap the heart on any product to save it here for later."
              action={<Button title="Discover products" onPress={() => router.push('/catalog')} />}
            />
          )
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(Math.min(index, 8) * 35).springify().damping(18)}>
            <ProductCard product={item} width={colW} />
          </Animated.View>
        )}
      />
    </View>
  );
}
