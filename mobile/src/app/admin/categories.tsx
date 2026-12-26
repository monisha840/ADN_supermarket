// Categories: create, edit name/description/order, enable or disable.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { FolderTree, Plus } from 'lucide-react-native';
import { api, imageUrl } from '../../lib/api';
import { colors, radius, space } from '../../theme/tokens';
import { Button, EmptyState, Input, PressableScale, Row, Text } from '../../components/ui';
import { Header, IconButton, Screen } from '../../components/ui/screen';
import { Appear, ErrorState, LoadingCards, Sheet, Toggle, useAdminAction, useAdminData } from '../../components/admin/kit';
import type { AdminCategory } from '../../components/admin/types';

type FormState = { id?: string; name: string; description: string; sortOrder: string; isActive: boolean };

export default function CategoriesScreen() {
  const run = useAdminAction();
  const { data, setData, loading, error, refresh, refreshing, reload } = useAdminData<AdminCategory[]>('/api/v1/admin/categories');
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);

  const openNew = () => setForm({ name: '', description: '', sortOrder: String((data?.length ?? 0) + 1), isActive: true });

  const toggle = async (c: AdminCategory) => {
    if (!data) return;
    const snapshot = data;
    setData(data.map((x) => (x.id === c.id ? { ...x, isActive: !x.isActive } : x)));
    const ok = await run(() => api(`/api/v1/admin/categories/${c.id}`, { method: 'PATCH', body: { isActive: !c.isActive } }), c.isActive ? 'Category disabled' : 'Category enabled');
    if (!ok) setData(snapshot);
  };

  const save = async () => {
    if (!form) return;
    if (form.name.trim().length < 2) return void run(() => Promise.reject(new Error('Category name is required.')));
    setBusy(true);
    const body = {
      name: form.name.trim(),
      description: form.description.trim(),
      sortOrder: Math.min(999, Math.max(0, Number(form.sortOrder) || 0)),
      isActive: form.isActive,
    };
    const ok = await run(
      () => api(form.id ? `/api/v1/admin/categories/${form.id}` : '/api/v1/admin/categories', { method: form.id ? 'PATCH' : 'POST', body }),
      form.id ? 'Category saved' : 'Category added',
    );
    setBusy(false);
    if (ok) {
      setForm(null);
      void reload();
    }
  };

  const rows = [...(data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <Screen
      onRefresh={refresh}
      refreshing={refreshing}
      header={<Header back title="Categories" subtitle={data ? `${data.length} aisles · ${data.filter((c) => c.isActive).length} live` : undefined} right={<IconButton icon={<Plus size={20} color={colors.ink} />} label="New category" onPress={openNew} />} />}
    >
      {loading && !data ? (
        <LoadingCards count={5} height={60} />
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : rows.length === 0 ? (
        <EmptyState icon={<FolderTree size={26} color={colors.ink} />} title="No categories yet" action={<Button title="Add category" variant="dark" size="sm" onPress={openNew} />} />
      ) : (
        <View style={styles.list}>
          {rows.map((c, i) => (
            <Appear key={c.id} index={i}>
              <PressableScale
                onPress={() => setForm({ id: c.id, name: c.name, description: c.description ?? '', sortOrder: String(c.sortOrder), isActive: c.isActive })}
                scaleTo={0.985}
                style={[styles.row, i > 0 && styles.rowBorder]}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${c.name}`}
              >
                <View style={styles.thumb}>
                  {c.imageUrl ? <Image source={{ uri: imageUrl(c.imageUrl) }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <FolderTree size={18} color={colors.textTertiary} />}
                </View>
                <View style={{ flex: 1, gap: 2, opacity: c.isActive ? 1 : 0.55 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>{c.name}</Text>
                  <Text variant="caption" color={colors.textSecondary}>
                    #{c.sortOrder} · {c.productCount} products · /{c.slug}
                  </Text>
                </View>
                <Toggle value={c.isActive} onValueChange={() => void toggle(c)} label={c.isActive ? `Disable ${c.name}` : `Enable ${c.name}`} />
              </PressableScale>
            </Appear>
          ))}
        </View>
      )}

      <Sheet
        visible={!!form}
        onClose={() => setForm(null)}
        title={form?.id ? 'Edit category' : 'New category'}
        footer={<Button title={form?.id ? 'Save' : 'Add category'} variant="dark" size="lg" full loading={busy} onPress={() => void save()} />}
      >
        {form ? (
          <>
            <Input label="Name" value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} placeholder="e.g. Bakery" maxLength={80} />
            <Input label="Description" value={form.description} onChangeText={(v) => setForm({ ...form, description: v })} placeholder="Optional" maxLength={300} multiline />
            <Input label="Sort order" value={form.sortOrder} onChangeText={(v) => setForm({ ...form, sortOrder: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" hint="Lower numbers appear first in the shop" />
            <Row style={{ justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">Visible in the shop</Text>
                <Text variant="caption" color={colors.textSecondary}>Disabled aisles are hidden from customers</Text>
              </View>
              <Toggle value={form.isActive} onValueChange={(v) => setForm({ ...form, isActive: v })} label="Visible in the shop" />
            </Row>
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  thumb: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.muted, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
});
