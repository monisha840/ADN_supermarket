// Create or edit a product and its size/weight variants (prices, thresholds, stock).
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import Animated, { FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';
import { Boxes, Plus, Star } from 'lucide-react-native';
import { useAuth } from '../../../context/auth';
import { api, ApiError, imageUrl } from '../../../lib/api';
import { colors, radius, space } from '../../../theme/tokens';
import { Badge, Button, Card, Input, PressableScale, Row, Skeleton, Text } from '../../../components/ui';
import { Header, Screen } from '../../../components/ui/screen';
import { DemoNotice, ErrorState, FieldRow, SelectField, SelectSheet, Toggle, num, useAdminAction, useAdminData } from '../../../components/admin/kit';
import { StockSheet, type StockTarget } from '../../../components/admin/StockSheet';
import { productCache } from '../../../components/admin/cache';
import type { AdminCategory, AdminProduct } from '../../../components/admin/types';

type VariantForm = {
  key: string;
  id?: string;
  sku: string;
  label: string;
  mrp: string;
  price: string;
  stock: string;
  threshold: string;
  isDefault: boolean;
  isActive: boolean;
};

type Form = {
  name: string;
  categoryId: string;
  shortDescription: string;
  description: string;
  benefits: string;
  searchKeywords: string;
  imageUrl: string;
  isFeatured: boolean;
  isActive: boolean;
  variants: VariantForm[];
};

let keySeq = 0;
const newKey = () => `v${++keySeq}`;
const paiseToText = (p: number | null | undefined) => (p == null ? '' : String(p / 100));

function fromProduct(p: AdminProduct): Form {
  return {
    name: p.name,
    categoryId: p.categoryId,
    shortDescription: p.shortDescription ?? '',
    description: p.description ?? '',
    benefits: (p.benefits ?? []).join('\n'),
    searchKeywords: p.searchKeywords ?? '',
    imageUrl: p.imageUrl ?? '',
    isFeatured: p.isFeatured,
    isActive: p.isActive,
    variants: [...p.variants]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((v) => ({
        key: newKey(),
        id: v.id,
        sku: v.sku,
        label: v.label,
        mrp: paiseToText(v.mrpPaise),
        price: paiseToText(v.sellingPricePaise),
        stock: String(v.stockQty),
        threshold: String(v.lowStockThreshold),
        isDefault: v.isDefault,
        isActive: v.isActive,
      })),
  };
}

const blankVariant = (isDefault: boolean): VariantForm => ({
  key: newKey(),
  sku: '',
  label: '',
  mrp: '',
  price: '',
  stock: '0',
  threshold: '10',
  isDefault,
  isActive: true,
});

const blank: Form = {
  name: '',
  categoryId: '',
  shortDescription: '',
  description: '',
  benefits: '',
  searchKeywords: '',
  imageUrl: '',
  isFeatured: false,
  isActive: true,
  variants: [blankVariant(true)],
};

export default function ProductEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const isNew = id === 'new';
  const { isDemo } = useAuth();
  const run = useAdminAction();
  const cats = useAdminData<AdminCategory[]>('/api/v1/admin/categories');
  const cached = !isNew && id ? productCache.get(id) : undefined;
  // Fall back to the list endpoint when opened without a cached row (e.g. deep link).
  const list = useAdminData<AdminProduct[]>(!isNew && !cached ? '/api/v1/admin/products' : null);
  const source = cached ?? list.data?.find((p) => p.id === id);

  const [form, setForm] = useState<Form | null>(isNew ? blank : cached ? fromProduct(cached) : null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [pickCat, setPickCat] = useState(false);
  const [stockTarget, setStockTarget] = useState<StockTarget | null>(null);

  useEffect(() => {
    if (!form && source) setForm(fromProduct(source));
  }, [form, source]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const setVar = (key: string, patch: Partial<VariantForm>) =>
    setForm((f) => (f ? { ...f, variants: f.variants.map((v) => (v.key === key ? { ...v, ...patch } : patch.isDefault ? { ...v, isDefault: false } : v)) } : f));

  if (!form) {
    return (
      <Screen header={<Header back title="Product" />}>
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.refresh} />
        ) : !list.loading && list.data && !source ? (
          <ErrorState message="This product no longer exists." />
        ) : (
          <View style={{ gap: space.md }}>
            <Skeleton height={200} radius={radius.xl} />
            <Skeleton height={260} radius={radius.xl} />
          </View>
        )}
      </Screen>
    );
  }

  const catName = cats.data?.find((c) => c.id === form.categoryId)?.name;

  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (form.name.trim().length < 2) e.name = 'Product name is required';
    if (!form.categoryId) e.categoryId = 'Please select a category';
    if (form.description.trim().length < 10) e.description = 'Description must be at least 10 characters';
    form.variants.forEach((v) => {
      if (v.label.trim().length < 1) e[`${v.key}.label`] = 'Required';
      if (v.sku.trim().length < 2) e[`${v.key}.sku`] = 'Required';
      const mrp = num(v.mrp);
      const price = num(v.price);
      if (!Number.isFinite(mrp) || mrp < 0) e[`${v.key}.mrp`] = 'Invalid';
      if (!Number.isFinite(price) || price < 0) e[`${v.key}.price`] = 'Invalid';
      else if (Number.isFinite(mrp) && price > mrp) e[`${v.key}.price`] = 'Above MRP';
    });
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    if (!validate()) {
      await run(() => Promise.reject(new Error('Please fix the highlighted fields.')));
      return;
    }
    const body = {
      categoryId: form.categoryId,
      name: form.name.trim(),
      shortDescription: form.shortDescription.trim(),
      description: form.description.trim(),
      benefits: form.benefits.split('\n').map((b) => b.trim()).filter(Boolean).slice(0, 10),
      searchKeywords: form.searchKeywords.trim(),
      isFeatured: form.isFeatured,
      isActive: form.isActive,
      imageUrl: form.imageUrl.trim(),
      variants: form.variants.map((v, i) => ({
        ...(v.id ? { id: v.id } : {}),
        sku: v.sku.trim(),
        label: v.label.trim(),
        mrpRupees: num(v.mrp),
        sellingPriceRupees: num(v.price),
        stockQty: Math.max(0, Math.floor(Number(v.stock) || 0)),
        lowStockThreshold: Math.max(0, Math.floor(Number(v.threshold) || 0)),
        isDefault: v.isDefault,
        isActive: v.isActive,
        sortOrder: i,
      })),
    };
    setSaving(true);
    const ok = await run(
      async () => {
        try {
          if (!isNew) {
            // Stock moves with every order: send the live on-hand counts so saving prices never rewrites stock.
            const fresh = (await api<AdminProduct[]>('/api/v1/admin/products')).find((p) => p.id === id);
            body.variants = body.variants.map((v) => {
              const live = 'id' in v ? fresh?.variants.find((x) => x.id === v.id) : undefined;
              return live ? { ...v, stockQty: live.stockQty } : v;
            });
          }
          await api(isNew ? '/api/v1/admin/products' : `/api/v1/admin/products/${id}`, { method: isNew ? 'POST' : 'PATCH', body });
        } catch (err) {
          if (err instanceof ApiError && err.fieldErrors) setErrors((e) => ({ ...e, ...err.fieldErrors }));
          throw err;
        }
      },
      isNew ? 'Product created' : 'Product saved',
    );
    setSaving(false);
    if (ok) {
      if (id) productCache.delete(id);
      router.back();
    }
  };

  const defaultVariant = form.variants.find((v) => v.isDefault) ?? form.variants[0];
  const mrp = num(defaultVariant?.mrp ?? '');
  const price = num(defaultVariant?.price ?? '');
  const off = Number.isFinite(mrp) && Number.isFinite(price) && mrp > 0 && price < mrp ? Math.round(((mrp - price) / mrp) * 100) : 0;

  return (
    <Screen
      header={<Header back title={isNew ? 'New product' : 'Edit product'} subtitle={isNew ? 'Add it to the catalog' : form.name} />}
      footer={<Button title={isNew ? 'Create product' : 'Save changes'} size="lg" variant="dark" full loading={saving} onPress={() => void save()} />}
    >
      <View style={{ gap: space.lg }}>
        {/* Preview */}
        <Card style={styles.preview}>
          <View style={styles.previewImg}>
            {form.imageUrl ? <Image source={{ uri: imageUrl(form.imageUrl) }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} /> : <Boxes size={26} color={colors.textTertiary} />}
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="caption" color={colors.textTertiary}>{catName ?? 'No category'}</Text>
            <Text variant="bodyStrong" numberOfLines={2}>{form.name || 'Product name'}</Text>
            <Row gap={6}>
              <Text variant="price">{Number.isFinite(price) ? `₹${price}` : '₹—'}</Text>
              {off > 0 ? <Text variant="caption" color={colors.textTertiary} style={{ textDecorationLine: 'line-through' }}>₹{mrp}</Text> : null}
              {off > 0 ? <Badge label={`${off}% off`} tone="success" /> : null}
            </Row>
          </View>
        </Card>

        <Card style={{ gap: space.lg }}>
          <Text variant="heading">Details</Text>
          <Input label="Name" value={form.name} onChangeText={(v) => set('name', v)} error={errors.name} placeholder="e.g. Kashmiri Red Chilli Powder" maxLength={140} />
          <SelectField label="Category" value={catName} placeholder="Choose a category" onPress={() => setPickCat(true)} />
          {errors.categoryId ? <Text variant="caption" color={colors.danger} style={{ marginTop: -space.md }}>{errors.categoryId}</Text> : null}
          <Input label="Short description" value={form.shortDescription} onChangeText={(v) => set('shortDescription', v)} maxLength={240} placeholder="One line for product cards" />
          <Input
            label="Description"
            value={form.description}
            onChangeText={(v) => set('description', v)}
            error={errors.description}
            multiline
            textAlignVertical="top"
            style={{ minHeight: 110 }}
            maxLength={3000}
          />
          <Input
            label="Benefits"
            hint="One per line, up to 10"
            value={form.benefits}
            onChangeText={(v) => set('benefits', v)}
            multiline
            textAlignVertical="top"
            style={{ minHeight: 80 }}
          />
          <Input label="Search keywords" value={form.searchKeywords} onChangeText={(v) => set('searchKeywords', v)} placeholder="mirchi, chilli, spice" autoCapitalize="none" />
          {isDemo ? (
            <DemoNotice message="Image uploads are disabled in the demo. Existing product photos are kept when you save." />
          ) : (
            <Input label="Image URL" value={form.imageUrl} onChangeText={(v) => set('imageUrl', v)} placeholder="https://…" autoCapitalize="none" keyboardType="url" />
          )}
          <Row style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Row gap={6}>
                <Star size={14} color={colors.brandPressed} fill={colors.brand} />
                <Text variant="bodyStrong">Featured</Text>
              </Row>
              <Text variant="caption" color={colors.textSecondary}>Show on the home page</Text>
            </View>
            <Toggle value={form.isFeatured} onValueChange={(v) => set('isFeatured', v)} label="Featured" />
          </Row>
          <Row style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">Live in the shop</Text>
              <Text variant="caption" color={colors.textSecondary}>Hidden products can’t be ordered</Text>
            </View>
            <Toggle value={form.isActive} onValueChange={(v) => set('isActive', v)} label="Live in the shop" />
          </Row>
        </Card>

        <Text variant="heading" style={{ marginTop: space.sm }}>Sizes & pricing</Text>
        {form.variants.map((v, i) => (
          <Animated.View key={v.key} entering={FadeInDown.springify().damping(20)} exiting={FadeOut.duration(150)} layout={LinearTransition.springify().damping(20)}>
            <Card style={{ gap: space.md }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <Row gap={6}>
                  <Text variant="captionStrong" color={colors.textSecondary}>SIZE {i + 1}</Text>
                  {v.isDefault ? <Badge label="Default" tone="brand" /> : null}
                  {!v.isActive ? <Badge label="Hidden" /> : null}
                </Row>
                {!v.id && form.variants.length > 1 ? (
                  <PressableScale
                    onPress={() => setForm((f) => (f ? { ...f, variants: f.variants.filter((x) => x.key !== v.key).map((x, j) => (v.isDefault && j === 0 ? { ...x, isDefault: true } : x)) } : f))}
                    accessibilityRole="button"
                    accessibilityLabel="Remove size"
                  >
                    <Text variant="captionStrong" color={colors.danger}>Remove</Text>
                  </PressableScale>
                ) : null}
              </Row>
              <FieldRow>
                <Input label="Label" value={v.label} onChangeText={(t) => setVar(v.key, { label: t })} placeholder="500 g" error={errors[`${v.key}.label`]} />
                <Input label="SKU" value={v.sku} onChangeText={(t) => setVar(v.key, { sku: t.toUpperCase() })} placeholder="SP-CHL-500" autoCapitalize="characters" error={errors[`${v.key}.sku`]} />
              </FieldRow>
              <FieldRow>
                <Input label="MRP (₹)" value={v.mrp} onChangeText={(t) => setVar(v.key, { mrp: t })} keyboardType="decimal-pad" error={errors[`${v.key}.mrp`]} />
                <Input label="Selling (₹)" value={v.price} onChangeText={(t) => setVar(v.key, { price: t })} keyboardType="decimal-pad" error={errors[`${v.key}.price`]} />
              </FieldRow>
              <FieldRow>
                {v.id ? (
                  <View style={{ gap: 6 }}>
                    <Text variant="captionStrong" color={colors.textSecondary}>Stock</Text>
                    <PressableScale
                      onPress={() => setStockTarget({ variantId: v.id!, productName: form.name, label: v.label, sku: v.sku, stockQty: Number(v.stock) || 0 })}
                      style={styles.stockBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Adjust stock, ${v.stock} on hand`}
                    >
                      <Text variant="bodyStrong" style={{ flex: 1 }}>{v.stock}</Text>
                      <Text variant="captionStrong" color={colors.info}>Adjust</Text>
                    </PressableScale>
                  </View>
                ) : (
                  <Input label="Opening stock" value={v.stock} onChangeText={(t) => setVar(v.key, { stock: t.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
                )}
                <Input label="Low-stock alert at" value={v.threshold} onChangeText={(t) => setVar(v.key, { threshold: t.replace(/[^0-9]/g, '') })} keyboardType="number-pad" />
              </FieldRow>
              <Row style={{ justifyContent: 'space-between' }}>
                <PressableScale onPress={() => setVar(v.key, { isDefault: true })} accessibilityRole="radio" accessibilityState={{ checked: v.isDefault }}>
                  <Row gap={6}>
                    <View style={[styles.radio, v.isDefault && styles.radioOn]} />
                    <Text variant="caption" color={colors.textSecondary}>Default size</Text>
                  </Row>
                </PressableScale>
                <Row gap={6}>
                  <Text variant="caption" color={colors.textSecondary}>Available</Text>
                  <Toggle value={v.isActive} onValueChange={(on) => setVar(v.key, { isActive: on })} label="Size available" />
                </Row>
              </Row>
            </Card>
          </Animated.View>
        ))}
        <Button title="Add another size" variant="outline" icon={<Plus size={18} color={colors.ink} />} onPress={() => setForm((f) => (f ? { ...f, variants: [...f.variants, blankVariant(false)] } : f))} />
      </View>

      <SelectSheet<string>
        visible={pickCat}
        title="Category"
        value={form.categoryId}
        onClose={() => setPickCat(false)}
        onSelect={(v) => set('categoryId', v)}
        options={(cats.data ?? []).map((c) => ({ value: c.id, label: c.name, hint: `${c.productCount} products${c.isActive ? '' : ' · disabled'}` }))}
      />
      <StockSheet
        target={stockTarget}
        onClose={() => setStockTarget(null)}
        onDone={(variantId, qty) => {
          setForm((f) => (f ? { ...f, variants: f.variants.map((x) => (x.id === variantId ? { ...x, stock: String(qty) } : x)) } : f));
          if (id) productCache.delete(id);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  preview: { flexDirection: 'row', gap: space.md, alignItems: 'center' },
  previewImg: { width: 72, height: 72, borderRadius: 16, backgroundColor: colors.muted, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  switchRow: { paddingVertical: space.xs },
  stockBtn: {
    minHeight: 50,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.muted,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
  },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.borderStrong },
  radioOn: { borderColor: colors.ink, borderWidth: 6 },
});
