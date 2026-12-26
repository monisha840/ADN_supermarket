// Address card + add/edit address sheet (POST/PATCH /api/v1/account/addresses), with the same
// validation rules as the server (shared/schemas.ts addressSchema).
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Briefcase, Check, Home, MapPin } from 'lucide-react-native';
import { Button, Chip, Input, PressableScale, Text, haptic } from '../ui';
import { useToast } from '../ui/screen';
import { colors, radius, space } from '../../theme/tokens';
import { api, ApiError, errorMessage } from '../../lib/api';
import type { Address } from '../../lib/types';
import { useAuth } from '../../context/auth';
import { Sheet } from './kit';

type Form = {
  label: string;
  recipientName: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  postalCode: string;
  isDefault: boolean;
};

const empty = (name = '', phone = ''): Form => ({
  label: 'Home',
  recipientName: name,
  phone,
  line1: '',
  line2: '',
  landmark: '',
  city: '',
  state: '',
  postalCode: '',
  isDefault: true,
});

function validate(f: Form): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.label.trim()) e.label = 'Label is required';
  if (f.recipientName.trim().length < 2) e.recipientName = 'Recipient name is required';
  if (!/^\+?[0-9\s-]{8,15}$/.test(f.phone.trim())) e.phone = 'Enter a valid mobile number';
  if (f.line1.trim().length < 4) e.line1 = 'House / street address is required';
  if (f.city.trim().length < 2) e.city = 'City is required';
  if (f.state.trim().length < 2) e.state = 'State is required';
  if (!/^[0-9]{5,6}$/.test(f.postalCode.trim())) e.postalCode = 'Enter a valid 5–6 digit postal code';
  return e;
}

export function addressLines(a: Pick<Address, 'line1' | 'line2' | 'landmark' | 'city' | 'state' | 'postalCode'>) {
  return [a.line1, a.line2, a.landmark, `${a.city}, ${a.state} ${a.postalCode}`].filter(Boolean).join(', ');
}

export function AddressCard({
  address,
  selected,
  onPress,
  right,
}: {
  address: Address;
  selected?: boolean;
  onPress?: () => void;
  right?: React.ReactNode;
}) {
  const Icon = /work|office/i.test(address.label) ? Briefcase : /home/i.test(address.label) ? Home : MapPin;
  return (
    <PressableScale
      onPress={onPress}
      disabled={!onPress}
      scaleTo={0.985}
      accessibilityRole={onPress ? 'radio' : undefined}
      accessibilityState={onPress ? { checked: !!selected } : undefined}
      accessibilityLabel={`${address.label}: ${addressLines(address)}`}
      style={[styles.card, selected && styles.cardSelected]}
    >
      <View style={[styles.icon, selected && { backgroundColor: colors.brand }]}>
        <Icon size={18} color={colors.ink} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text variant="bodyStrong">{address.label}</Text>
          {address.isDefault ? (
            <View style={styles.defaultTag}>
              <Text variant="micro" color={colors.textSecondary} style={{ fontSize: 9 }}>DEFAULT</Text>
            </View>
          ) : null}
        </View>
        <Text variant="caption" color={colors.textSecondary} numberOfLines={2}>{addressLines(address)}</Text>
        <Text variant="caption" color={colors.textTertiary}>
          {address.recipientName} · {address.phone}
        </Text>
      </View>
      {right ?? (onPress ? <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <Check size={12} color={colors.white} strokeWidth={3} /> : null}</View> : null)}
    </PressableScale>
  );
}

type SheetProps = {
  visible: boolean;
  onClose: () => void;
  onSaved: (a: Address) => void;
  editing?: Address | null;
};

/** Mounted only while open, so every open starts from a fresh form. */
export function AddressSheet(props: SheetProps) {
  if (!props.visible) return null;
  return <AddressSheetBody {...props} />;
}

function AddressSheetBody({ visible, onClose, onSaved, editing }: SheetProps) {
  const { user } = useAuth();
  const toast = useToast();
  const [f, setF] = useState<Form>(() =>
    editing
      ? {
          label: editing.label,
          recipientName: editing.recipientName,
          phone: editing.phone,
          line1: editing.line1,
          line2: editing.line2 ?? '',
          landmark: editing.landmark ?? '',
          city: editing.city,
          state: editing.state,
          postalCode: editing.postalCode,
          isDefault: editing.isDefault,
        }
      : empty(user?.fullName ?? '', user?.phone ?? ''),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const set = (k: keyof Form) => (v: string) => setF((p) => ({ ...p, [k]: v }));

  const save = async () => {
    const e = validate(f);
    setErrors(e);
    if (Object.keys(e).length) {
      haptic.error();
      return;
    }
    setSaving(true);
    try {
      const body = { ...f, label: f.label.trim(), recipientName: f.recipientName.trim(), phone: f.phone.trim(), postalCode: f.postalCode.trim() };
      const saved = editing
        ? await api<Address>(`/api/v1/account/addresses/${editing.id}`, { method: 'PATCH', body })
        : await api<Address>('/api/v1/account/addresses', { method: 'POST', body });
      toast(editing ? 'Address updated' : 'Address saved');
      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) setErrors(err.fieldErrors);
      toast(errorMessage(err, 'Unable to save address.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={editing ? 'Edit address' : 'Add delivery address'}
      footer={<Button title={editing ? 'Save changes' : 'Save address'} variant="dark" size="lg" full loading={saving} onPress={save} />}
    >
      <View style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          {['Home', 'Work', 'Other'].map((l) => (
            <Chip key={l} label={l} active={f.label === l} onPress={() => setF((p) => ({ ...p, label: l }))} />
          ))}
        </View>
        <Input label="Recipient name" value={f.recipientName} onChangeText={set('recipientName')} error={errors.recipientName} autoComplete="name" textContentType="name" />
        <Input label="Mobile number" value={f.phone} onChangeText={set('phone')} error={errors.phone} keyboardType="phone-pad" placeholder="+91 98765 43210" autoComplete="tel" />
        <Input label="House / street address" value={f.line1} onChangeText={set('line1')} error={errors.line1} placeholder="Flat, building, street" autoComplete="address-line1" />
        <Input label="Area (optional)" value={f.line2} onChangeText={set('line2')} placeholder="Locality / area" autoComplete="address-line2" />
        <Input label="Landmark (optional)" value={f.landmark} onChangeText={set('landmark')} placeholder="Near…" />
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Input label="City" value={f.city} onChangeText={set('city')} error={errors.city} />
          </View>
          <View style={{ flex: 1 }}>
            <Input label="Pincode" value={f.postalCode} onChangeText={set('postalCode')} error={errors.postalCode} keyboardType="number-pad" maxLength={6} autoComplete="postal-code" />
          </View>
        </View>
        <Input label="State" value={f.state} onChangeText={set('state')} error={errors.state} />
        <PressableScale
          onPress={() => setF((p) => ({ ...p, isDefault: !p.isDefault }))}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: f.isDefault }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.xs }}
        >
          <View style={[styles.checkbox, f.isDefault && styles.radioOn]}>{f.isDefault ? <Check size={12} color={colors.white} strokeWidth={3} /> : null}</View>
          <Text variant="body">Make this my default address</Text>
        </PressableScale>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  cardSelected: { borderColor: colors.ink },
  icon: { width: 38, height: 38, borderRadius: radius.md, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  defaultTag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.sm, backgroundColor: colors.muted },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  radioOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
});
