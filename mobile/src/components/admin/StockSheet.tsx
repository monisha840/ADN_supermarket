// Stock adjustment sheet (restock, correction, damage write-off) for one variant.
import React, { useState } from 'react';
import { View } from 'react-native';
import { Minus, Plus } from 'lucide-react-native';
import { api } from '../../lib/api';
import { colors, radius, space } from '../../theme/tokens';
import { Button, Input, PressableScale, Row, Text } from '../ui';
import { Segmented, Sheet, useAdminAction } from './kit';

type Movement = 'RESTOCK' | 'ADMIN_ADJUSTMENT' | 'DAMAGE_WRITE_OFF';

export type StockTarget = { variantId: string; productName: string; label: string; sku: string; stockQty: number };

export function StockSheet({ target, onClose, onDone }: { target: StockTarget | null; onClose: () => void; onDone: (variantId: string, stockQty: number) => void }) {
  const run = useAdminAction();
  const [type, setType] = useState<Movement>('RESTOCK');
  const [dir, setDir] = useState<'ADD' | 'REMOVE'>('ADD');
  const [qty, setQty] = useState('10');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  // Reset the form whenever a different variant is opened (state adjusted during render, no effect).
  const [openedFor, setOpenedFor] = useState<StockTarget | null>(target);
  if (target !== openedFor) {
    setOpenedFor(target);
    if (target) {
      setType('RESTOCK');
      setDir('ADD');
      setQty('10');
      setReason('');
    }
  }

  const n = Math.max(0, Math.floor(Number(qty) || 0));
  const sign = type === 'RESTOCK' ? 1 : type === 'DAMAGE_WRITE_OFF' ? -1 : dir === 'ADD' ? 1 : -1;
  const delta = n * sign;
  const after = (target?.stockQty ?? 0) + delta;
  const defaultReason = type === 'RESTOCK' ? 'Restock received' : type === 'DAMAGE_WRITE_OFF' ? 'Damaged / expired stock' : 'Cycle count correction';

  const save = async () => {
    if (!target) return;
    if (n === 0) {
      await run(() => Promise.reject(new Error('Enter a quantity greater than 0.')));
      return;
    }
    if (after < 0) {
      await run(() => Promise.reject(new Error(`Stock cannot drop below 0 (current: ${target.stockQty}).`)));
      return;
    }
    setBusy(true);
    let newQty = after;
    const ok = await run(
      async () => {
        const res = await api<{ id: string; stockQty: number }>(`/api/v1/admin/variants/${target.variantId}/stock`, {
          method: 'POST',
          body: { qtyDelta: delta, movementType: type, reason: reason.trim() || defaultReason },
        });
        if (res && typeof res.stockQty === 'number') newQty = res.stockQty;
      },
      `Stock updated · ${target.label}`,
    );
    setBusy(false);
    if (ok) {
      onDone(target.variantId, newQty);
      onClose();
    }
  };

  return (
    <Sheet
      visible={!!target}
      onClose={onClose}
      title="Adjust stock"
      subtitle={target ? `${target.productName} · ${target.label}` : undefined}
      footer={<Button title={`Save · ${delta > 0 ? '+' : ''}${delta} units`} variant="dark" size="lg" full loading={busy} onPress={() => void save()} />}
    >
      <Segmented<Movement>
        value={type}
        onChange={setType}
        options={[
          { value: 'RESTOCK', label: 'Restock' },
          { value: 'ADMIN_ADJUSTMENT', label: 'Correction' },
          { value: 'DAMAGE_WRITE_OFF', label: 'Write-off' },
        ]}
      />
      {type === 'ADMIN_ADJUSTMENT' ? (
        <Segmented<'ADD' | 'REMOVE'> value={dir} onChange={setDir} options={[{ value: 'ADD', label: 'Add units' }, { value: 'REMOVE', label: 'Remove units' }]} />
      ) : null}

      <Row style={{ justifyContent: 'center', gap: space.xl, paddingVertical: space.sm }}>
        <PressableScale
          onPress={() => setQty(String(Math.max(0, n - 1)))}
          accessibilityRole="button"
          accessibilityLabel="Decrease quantity"
          style={stepper}
        >
          <Minus size={20} color={colors.ink} />
        </PressableScale>
        <View style={{ alignItems: 'center', minWidth: 90 }}>
          <Text variant="display" style={{ fontVariant: ['tabular-nums'] }}>{n}</Text>
          <Text variant="caption" color={colors.textSecondary}>units</Text>
        </View>
        <PressableScale onPress={() => setQty(String(n + 1))} accessibilityRole="button" accessibilityLabel="Increase quantity" style={stepper}>
          <Plus size={20} color={colors.ink} />
        </PressableScale>
      </Row>

      <Input label="Quantity" value={qty} onChangeText={(v) => setQty(v.replace(/[^0-9]/g, ''))} keyboardType="number-pad" />
      <Input label="Reason" value={reason} onChangeText={setReason} placeholder={defaultReason} maxLength={200} />

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: colors.muted, padding: space.md, borderRadius: radius.md }}>
        <Text variant="caption" color={colors.textSecondary}>On hand {target?.stockQty ?? 0} → after</Text>
        <Text variant="captionStrong" color={after < 0 ? colors.danger : colors.ink}>{after}</Text>
      </View>
    </Sheet>
  );
}

const stepper = {
  width: 52,
  height: 52,
  borderRadius: 26,
  backgroundColor: colors.muted,
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
};
