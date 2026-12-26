// Saved addresses: list, add, edit, make default, delete.
import React, { useEffect, useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { Button, EmptyState, PressableScale, Text } from '../components/ui';
import { Header, useToast } from '../components/ui/screen';
import { colors, shadow, space } from '../theme/tokens';
import { api, errorMessage } from '../lib/api';
import type { Address } from '../lib/types';
import { useAuth } from '../context/auth';
import { useQuery } from '../components/shop/data';
import { ErrorState, RowSkeleton, Sheet } from '../components/shop/kit';
import { AddressCard, AddressSheet, addressLines } from '../components/shop/address';
import { useGutter } from '../lib/layout';

export default function AddressesScreen() {
  const gutter = useGutter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, booting } = useAuth();
  const q = useQuery<Address[]>(user ? '/api/v1/account/addresses' : null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Address | null>(null);
  const [deleting, setDeleting] = useState<Address | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!booting && !user) router.replace('/login?next=/addresses');
  }, [booting, user]);

  const onSaved = (a: Address) => {
    q.setData((prev) => {
      const rest = (prev ?? []).filter((x) => x.id !== a.id).map((x) => (a.isDefault ? { ...x, isDefault: false } : x));
      return a.isDefault ? [a, ...rest] : editing ? (prev ?? []).map((x) => (x.id === a.id ? a : x)) : [...rest, a];
    });
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/api/v1/account/addresses/${deleting.id}`, { method: 'DELETE' });
      q.setData((prev) => (prev ?? []).filter((x) => x.id !== deleting.id));
      toast('Address deleted', 'info');
      setDeleting(null);
    } catch (err) {
      toast(errorMessage(err, 'Unable to delete address.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Header back title="Saved addresses" large />
      <FlatList
        data={q.data ?? []}
        keyExtractor={(a) => a.id}
        contentContainerStyle={{ padding: space.lg, paddingHorizontal: gutter, paddingTop: space.xs, gap: space.md, paddingBottom: space.huge }}
        refreshControl={<RefreshControl refreshing={q.refreshing} onRefresh={q.refresh} tintColor={colors.ink} colors={[colors.ink]} />}
        ListEmptyComponent={
          q.loading ? (
            <RowSkeleton count={3} />
          ) : q.error ? (
            <ErrorState message={q.error} offline={q.offline} onRetry={q.refresh} />
          ) : (
            <EmptyState
              icon={<MapPin size={26} color={colors.ink} />}
              title="No saved addresses"
              message="Add your home or work address for faster checkout."
            />
          )
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={FadeInDown.delay(index * 40).springify().damping(18)} exiting={FadeOut.duration(150)} layout={LinearTransition.springify().damping(20)}>
            <AddressCard
              address={item}
              right={
                <View style={{ gap: space.sm }}>
                  <PressableScale
                    onPress={() => {
                      setEditing(item);
                      setFormOpen(true);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${item.label} address`}
                    hitSlop={6}
                    style={iconBtn}
                  >
                    <Pencil size={15} color={colors.ink} />
                  </PressableScale>
                  <PressableScale onPress={() => setDeleting(item)} accessibilityRole="button" accessibilityLabel={`Delete ${item.label} address`} hitSlop={6} style={iconBtn}>
                    <Trash2 size={15} color={colors.danger} />
                  </PressableScale>
                </View>
              }
            />
          </Animated.View>
        )}
      />
      <View style={{ padding: space.lg, paddingBottom: insets.bottom + space.md, backgroundColor: colors.surface, borderTopWidth: 0.5, borderTopColor: colors.border, ...shadow.floating }}>
        <Button
          title="Add new address"
          size="lg"
          full
          icon={<Plus size={18} color={colors.ink} />}
          onPress={() => {
            setEditing(null);
            setFormOpen(true);
          }}
        />
      </View>

      <AddressSheet visible={formOpen} onClose={() => setFormOpen(false)} onSaved={onSaved} editing={editing} />

      <Sheet
        visible={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete address?"
        footer={
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Button title="Keep" variant="outline" size="lg" style={{ flex: 1 }} onPress={() => setDeleting(null)} />
            <Button title="Delete" variant="danger" size="lg" style={{ flex: 1 }} loading={busy} onPress={confirmDelete} />
          </View>
        }
      >
        {deleting ? (
          <Text variant="body" color={colors.textSecondary}>
            {deleting.label} · {addressLines(deleting)}
          </Text>
        ) : null}
      </Sheet>
    </View>
  );
}

const iconBtn = {
  width: 32,
  height: 32,
  borderRadius: 16,
  backgroundColor: colors.muted,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
};
