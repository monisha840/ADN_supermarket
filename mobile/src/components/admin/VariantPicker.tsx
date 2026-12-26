// Searchable SKU picker (uses the demand endpoint rows, which list every variant).
import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Check } from 'lucide-react-native';
import { rupees } from '../../lib/format';
import { colors, fonts, radius, space } from '../../theme/tokens';
import { PressableScale, Row, Text } from '../ui';
import { SearchBar, Sheet } from './kit';
import type { DemandItem } from './types';

export function VariantPickerSheet({
  visible,
  items,
  value,
  onSelect,
  onClose,
}: {
  visible: boolean;
  items: DemandItem[];
  value?: string;
  onSelect: (item: DemandItem) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const base = t ? items.filter((i) => `${i.productName} ${i.sku} ${i.variantLabel} ${i.categoryName}`.toLowerCase().includes(t)) : items;
    return base.slice(0, 80);
  }, [items, q]);
  return (
    <Sheet visible={visible} onClose={onClose} title="Choose SKU" subtitle={`${items.length} variants`}>
      <SearchBar value={q} onChangeText={setQ} placeholder="Search product or SKU" />
      <View style={{ gap: space.xs }}>
        {rows.map((it) => {
          const active = it.variantId === value;
          return (
            <PressableScale
              key={it.variantId}
              onPress={() => {
                onSelect(it);
                onClose();
              }}
              scaleTo={0.985}
              accessibilityRole="button"
              accessibilityLabel={`${it.productName} ${it.variantLabel}`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                padding: space.md,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: active ? colors.ink : 'transparent',
                backgroundColor: active ? colors.muted : 'transparent',
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="captionStrong" numberOfLines={1}>{it.productName}</Text>
                <Row gap={6}>
                  <Text variant="caption" color={colors.textSecondary}>{it.variantLabel}</Text>
                  <Text variant="caption" color={colors.textTertiary} style={{ fontFamily: fonts.mono }}>{it.sku}</Text>
                </Row>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text variant="captionStrong">{it.stockQty} on hand</Text>
                <Text variant="caption" color={colors.textTertiary}>cost {it.costPricePaise != null ? rupees(it.costPricePaise) : '—'}</Text>
              </View>
              {active ? <Check size={18} color={colors.ink} /> : null}
            </PressableScale>
          );
        })}
        {rows.length === 0 ? <Text variant="caption" color={colors.textTertiary} center>No SKUs match “{q}”.</Text> : null}
      </View>
    </Sheet>
  );
}
