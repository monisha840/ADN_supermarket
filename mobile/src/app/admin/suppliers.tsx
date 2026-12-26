// Suppliers & purchase orders: vendor list, create PO, receive PO (GRN adds stock), add supplier.
import React, { useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Building2, ClipboardList, PackagePlus, Phone, Plus, Star, Trash2 } from 'lucide-react-native';
import { api } from '../../lib/api';
import { dateOnly, rupees } from '../../lib/format';
import { colors, fonts, radius, space } from '../../theme/tokens';
import { Badge, Button, Card, Divider, EmptyState, Input, PressableScale, Row, Text, statusTone } from '../../components/ui';
import { Header, IconButton, Screen } from '../../components/ui/screen';
import { Appear, ConfirmSheet, ErrorState, FieldRow, FilterChips, LoadingCards, Segmented, SelectField, SelectSheet, Sheet, StatStrip, num, useAdminAction, useAdminData } from '../../components/admin/kit';
import { VariantPickerSheet } from '../../components/admin/VariantPicker';
import { daysFromNow } from '../../components/admin/nav';
import type { DemandData, DemandItem, PurchaseOrder, Supplier } from '../../components/admin/types';

type Tab = 'pos' | 'suppliers';
type Line = { key: string; variant: DemandItem | null; qty: string; cost: string };
let seq = 0;
const newLine = (): Line => ({ key: `l${++seq}`, variant: null, qty: '20', cost: '' });

export default function SuppliersScreen() {
  const run = useAdminAction();
  const [tab, setTab] = useState<Tab>('pos');
  const [poFilter, setPoFilter] = useState<'ALL' | 'OPEN' | 'RECEIVED'>('OPEN');
  const suppliers = useAdminData<Supplier[]>('/api/v1/admin/suppliers');
  const pos = useAdminData<PurchaseOrder[]>('/api/v1/admin/purchase-orders');
  const demand = useAdminData<DemandData>('/api/v1/admin/inventory/demand');

  const [receive, setReceive] = useState<PurchaseOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [poOpen, setPoOpen] = useState(false);
  const [poForm, setPoForm] = useState(() => ({ supplierId: '', expectedDate: daysFromNow(3), notes: '', status: 'ORDERED' as 'ORDERED' | 'DRAFT' }));
  const [lines, setLines] = useState<Line[]>([newLine()]);
  const [pickSupplier, setPickSupplier] = useState(false);
  const [pickLine, setPickLine] = useState<string | null>(null);
  const [supOpen, setSupOpen] = useState(false);
  const [supForm, setSupForm] = useState({ name: '', contactName: '', phone: '', email: '', gstin: '', categoriesSupplied: '', leadTimeDays: '2' });

  const poRows = useMemo(() => {
    const rows = pos.data ?? [];
    if (poFilter === 'OPEN') return rows.filter((p) => p.status === 'ORDERED' || p.status === 'DRAFT');
    if (poFilter === 'RECEIVED') return rows.filter((p) => p.status === 'RECEIVED');
    return rows;
  }, [pos.data, poFilter]);

  const openValue = (pos.data ?? []).filter((p) => p.status === 'ORDERED' || p.status === 'DRAFT').reduce((s, p) => s + p.totalPaise, 0);
  const poTotal = lines.reduce((s, l) => s + (Number(l.qty) || 0) * (num(l.cost) || 0), 0);

  const doReceive = async () => {
    const po = receive;
    if (!po) return;
    setBusy(true);
    const ok = await run(() => api(`/api/v1/admin/purchase-orders/${po.id}/receive`, { method: 'POST' }), `GRN received for ${po.poNumber} — stock incremented`);
    setBusy(false);
    setReceive(null);
    if (ok) {
      pos.setData((rows) => rows?.map((p) => (p.id === po.id ? { ...p, status: 'RECEIVED', receivedAt: new Date().toISOString() } : p)) ?? rows);
      void pos.reload();
      void demand.reload();
    }
  };

  const createPo = async () => {
    if (!poForm.supplierId) return void run(() => Promise.reject(new Error('Choose a supplier.')));
    const items = lines.filter((l) => l.variant);
    if (items.length === 0) return void run(() => Promise.reject(new Error('Add at least one SKU.')));
    for (const l of items) {
      if (!(Number(l.qty) >= 1)) return void run(() => Promise.reject(new Error(`Enter a quantity for ${l.variant!.productName}.`)));
      if (!Number.isFinite(num(l.cost))) return void run(() => Promise.reject(new Error(`Enter a unit cost for ${l.variant!.productName}.`)));
    }
    setBusy(true);
    const ok = await run(
      () =>
        api('/api/v1/admin/purchase-orders', {
          method: 'POST',
          body: {
            supplierId: poForm.supplierId,
            expectedDate: poForm.expectedDate || null,
            notes: poForm.notes.trim() || null,
            status: poForm.status,
            items: items.map((l) => ({ variantId: l.variant!.variantId, qtyOrdered: Math.floor(Number(l.qty)), unitCostRupees: num(l.cost) })),
          },
        }),
      'Purchase order created',
    );
    setBusy(false);
    if (ok) {
      setPoOpen(false);
      setLines([newLine()]);
      setPoForm((f) => ({ ...f, notes: '' }));
      setTab('pos');
      setPoFilter('OPEN');
      void pos.reload();
      void suppliers.reload();
    }
  };

  const createSupplier = async () => {
    if (supForm.name.trim().length < 2 || supForm.contactName.trim().length < 2 || supForm.phone.trim().length < 7) {
      return void run(() => Promise.reject(new Error('Name, contact person and phone are required.')));
    }
    setBusy(true);
    const ok = await run(
      () =>
        api('/api/v1/admin/suppliers', {
          method: 'POST',
          body: {
            ...supForm,
            name: supForm.name.trim(),
            contactName: supForm.contactName.trim(),
            phone: supForm.phone.trim(),
            categoriesSupplied: supForm.categoriesSupplied.trim() || 'Groceries',
            leadTimeDays: Math.min(60, Math.max(0, Number(supForm.leadTimeDays) || 0)),
          },
        }),
      'Supplier added',
    );
    setBusy(false);
    if (ok) {
      setSupOpen(false);
      setSupForm({ name: '', contactName: '', phone: '', email: '', gstin: '', categoriesSupplied: '', leadTimeDays: '2' });
      void suppliers.reload();
    }
  };

  const loading = (tab === 'pos' ? pos : suppliers).loading;
  const error = (tab === 'pos' ? pos : suppliers).error;
  const hasData = tab === 'pos' ? !!pos.data : !!suppliers.data;

  return (
    <Screen
      onRefresh={() => void Promise.all([pos.refresh(), suppliers.refresh()])}
      refreshing={pos.refreshing || suppliers.refreshing}
      header={
        <Header
          back
          title="Suppliers & POs"
          subtitle="Vendors and goods received"
          right={<IconButton icon={<Plus size={20} color={colors.ink} />} label={tab === 'pos' ? 'New purchase order' : 'Add supplier'} onPress={() => (tab === 'pos' ? setPoOpen(true) : setSupOpen(true))} />}
        />
      }
    >
      <View style={{ gap: space.md }}>
        <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'pos', label: 'Purchase orders' }, { value: 'suppliers', label: 'Suppliers' }]} />
        <StatStrip
          items={[
            { label: 'Open POs', value: (pos.data ?? []).filter((p) => p.status === 'ORDERED' || p.status === 'DRAFT').length },
            { label: 'Open PO value', value: rupees(openValue) },
            { label: 'Active suppliers', value: (suppliers.data ?? []).filter((s) => s.isActive).length, color: colors.success },
          ]}
        />

        {loading && !hasData ? (
          <LoadingCards count={3} />
        ) : error && !hasData ? (
          <ErrorState message={error} onRetry={() => void (tab === 'pos' ? pos.refresh() : suppliers.refresh())} />
        ) : tab === 'pos' ? (
          <>
            <FilterChips value={poFilter} onChange={setPoFilter} options={[{ value: 'OPEN', label: 'Open' }, { value: 'RECEIVED', label: 'Received' }, { value: 'ALL', label: 'All' }]} />
            {poRows.length === 0 ? (
              <EmptyState icon={<ClipboardList size={26} color={colors.ink} />} title="No purchase orders" message="Create a PO to restock from a supplier." action={<Button title="New purchase order" variant="dark" size="sm" onPress={() => setPoOpen(true)} />} />
            ) : (
              poRows.map((po, i) => (
                <Appear key={po.id} index={i}>
                  <Card style={{ gap: space.md }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text variant="captionStrong" style={{ fontFamily: fonts.mono }}>{po.poNumber}</Text>
                      <Badge label={po.status} tone={statusTone(po.status)} />
                    </Row>
                    <View style={{ gap: 2 }}>
                      <Text variant="bodyStrong" numberOfLines={1}>{po.supplierName}</Text>
                      <Text variant="caption" color={colors.textSecondary}>
                        {po.status === 'RECEIVED' ? `Received ${dateOnly(po.receivedAt)}` : `Expected ${dateOnly(po.expectedDate)}`} · {po.itemsJson.length} lines
                      </Text>
                    </View>
                    <View style={styles.lines}>
                      {po.itemsJson.slice(0, 3).map((it) => (
                        <Row key={it.variantId} style={{ justifyContent: 'space-between' }}>
                          <Text variant="caption" style={{ flex: 1 }} numberOfLines={1}>{it.qtyOrdered}× {it.productName} · {it.variantLabel}</Text>
                          <Text variant="caption" color={colors.textSecondary}>{rupees(it.unitCostPaise * it.qtyOrdered)}</Text>
                        </Row>
                      ))}
                      {po.itemsJson.length > 3 ? <Text variant="caption" color={colors.textTertiary}>+{po.itemsJson.length - 3} more</Text> : null}
                    </View>
                    {po.notes ? <Text variant="caption" color={colors.textSecondary} numberOfLines={2}>“{po.notes}”</Text> : null}
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text variant="price">{rupees(po.totalPaise)}</Text>
                      {po.status === 'ORDERED' || po.status === 'DRAFT' ? (
                        <Button title="Receive GRN" size="sm" variant="dark" icon={<PackagePlus size={16} color={colors.white} />} onPress={() => setReceive(po)} />
                      ) : null}
                    </Row>
                  </Card>
                </Appear>
              ))
            )}
          </>
        ) : (suppliers.data ?? []).length === 0 ? (
          <EmptyState icon={<Building2 size={26} color={colors.ink} />} title="No suppliers yet" action={<Button title="Add supplier" variant="dark" size="sm" onPress={() => setSupOpen(true)} />} />
        ) : (
          (suppliers.data ?? []).map((s, i) => (
            <Appear key={s.id} index={i}>
              <Card style={{ gap: space.sm }}>
                <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyStrong" numberOfLines={1}>{s.name}</Text>
                    <Text variant="caption" color={colors.textSecondary}>{s.contactName} · {s.phone}</Text>
                  </View>
                  <IconButton icon={<Phone size={16} color={colors.ink} />} label={`Call ${s.name}`} onPress={() => void Linking.openURL(`tel:${s.phone}`)} />
                </Row>
                <Text variant="caption" color={colors.textSecondary} numberOfLines={2}>{s.categoriesSupplied}</Text>
                <Divider />
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row gap={4}>
                    <Star size={13} color={colors.brandPressed} fill={colors.brand} />
                    <Text variant="captionStrong">{(s.ratingTenths / 10).toFixed(1)}</Text>
                  </Row>
                  <Text variant="caption" color={colors.textSecondary}>{s.leadTimeDays}d lead time</Text>
                  <Text variant="caption" color={colors.textSecondary}>{s.poCount} POs</Text>
                  <Badge label={s.isActive ? 'Active' : 'Inactive'} tone={s.isActive ? 'success' : 'neutral'} />
                </Row>
                {s.gstin ? <Text variant="caption" color={colors.textTertiary} style={{ fontFamily: fonts.mono }}>GSTIN {s.gstin}</Text> : null}
              </Card>
            </Appear>
          ))
        )}
      </View>

      <ConfirmSheet
        visible={!!receive}
        title="Receive goods?"
        message={receive ? `Marks ${receive.poNumber} as received and adds ${receive.itemsJson.reduce((s, i) => s + i.qtyOrdered, 0)} units to stock across ${receive.itemsJson.length} SKUs.` : undefined}
        confirmLabel="Receive & add stock"
        loading={busy}
        onCancel={() => setReceive(null)}
        onConfirm={() => void doReceive()}
      />

      <Sheet
        visible={poOpen}
        onClose={() => setPoOpen(false)}
        title="New purchase order"
        footer={<Button title={`Create PO · ${rupees(Math.round(poTotal * 100))}`} variant="dark" size="lg" full loading={busy} onPress={() => void createPo()} />}
      >
        <SelectField label="Supplier" value={suppliers.data?.find((s) => s.id === poForm.supplierId)?.name} placeholder="Choose a supplier" onPress={() => setPickSupplier(true)} />
        <FieldRow>
          <Input label="Expected (YYYY-MM-DD)" value={poForm.expectedDate} onChangeText={(v) => setPoForm((f) => ({ ...f, expectedDate: v }))} keyboardType="numbers-and-punctuation" />
          <View style={{ gap: 6 }}>
            <Text variant="captionStrong" color={colors.textSecondary}>Status</Text>
            <Segmented<'ORDERED' | 'DRAFT'> value={poForm.status} onChange={(v) => setPoForm((f) => ({ ...f, status: v }))} options={[{ value: 'ORDERED', label: 'Ordered' }, { value: 'DRAFT', label: 'Draft' }]} />
          </View>
        </FieldRow>
        {lines.map((l, i) => (
          <View key={l.key} style={styles.lineCard}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="micro" color={colors.textSecondary}>LINE {i + 1}</Text>
              {lines.length > 1 ? (
                <PressableScale onPress={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} accessibilityRole="button" accessibilityLabel="Remove line" hitSlop={8}>
                  <Trash2 size={16} color={colors.danger} />
                </PressableScale>
              ) : null}
            </Row>
            <SelectField label="SKU" value={l.variant ? `${l.variant.productName} · ${l.variant.variantLabel}` : null} placeholder="Choose a product size" onPress={() => setPickLine(l.key)} />
            {l.variant && l.variant.suggestedReorderQty > 0 ? (
              <Text variant="caption" color={colors.info}>Suggested reorder: {l.variant.suggestedReorderQty} units ({l.variant.stockQty} on hand)</Text>
            ) : null}
            <FieldRow>
              <Input label="Qty" value={l.qty} onChangeText={(v) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, qty: v.replace(/[^0-9]/g, '') } : x)))} keyboardType="number-pad" />
              <Input label="Unit cost (₹)" value={l.cost} onChangeText={(v) => setLines((ls) => ls.map((x) => (x.key === l.key ? { ...x, cost: v } : x)))} keyboardType="decimal-pad" />
            </FieldRow>
          </View>
        ))}
        <Button title="Add line" variant="outline" size="sm" icon={<Plus size={16} color={colors.ink} />} onPress={() => setLines((ls) => [...ls, newLine()])} />
        <Input label="Notes" value={poForm.notes} onChangeText={(v) => setPoForm((f) => ({ ...f, notes: v }))} placeholder="Optional" maxLength={500} />
      </Sheet>

      <Sheet
        visible={supOpen}
        onClose={() => setSupOpen(false)}
        title="Add supplier"
        footer={<Button title="Add supplier" variant="dark" size="lg" full loading={busy} onPress={() => void createSupplier()} />}
      >
        <Input label="Company name" value={supForm.name} onChangeText={(v) => setSupForm((f) => ({ ...f, name: v }))} />
        <FieldRow>
          <Input label="Contact person" value={supForm.contactName} onChangeText={(v) => setSupForm((f) => ({ ...f, contactName: v }))} />
          <Input label="Phone" value={supForm.phone} onChangeText={(v) => setSupForm((f) => ({ ...f, phone: v }))} keyboardType="phone-pad" />
        </FieldRow>
        <Input label="Email" value={supForm.email} onChangeText={(v) => setSupForm((f) => ({ ...f, email: v }))} keyboardType="email-address" autoCapitalize="none" />
        <FieldRow>
          <Input label="GSTIN" value={supForm.gstin} onChangeText={(v) => setSupForm((f) => ({ ...f, gstin: v.toUpperCase() }))} autoCapitalize="characters" maxLength={20} />
          <Input label="Lead time (days)" value={supForm.leadTimeDays} onChangeText={(v) => setSupForm((f) => ({ ...f, leadTimeDays: v.replace(/[^0-9]/g, '') }))} keyboardType="number-pad" />
        </FieldRow>
        <Input label="Categories supplied" value={supForm.categoriesSupplied} onChangeText={(v) => setSupForm((f) => ({ ...f, categoriesSupplied: v }))} placeholder="Vegetables, Fruits" />
      </Sheet>

      <SelectSheet<string>
        visible={pickSupplier}
        title="Supplier"
        value={poForm.supplierId}
        onClose={() => setPickSupplier(false)}
        onSelect={(v) => setPoForm((f) => ({ ...f, supplierId: v }))}
        options={(suppliers.data ?? []).filter((s) => s.isActive).map((s) => ({ value: s.id, label: s.name, hint: `${s.categoriesSupplied} · ${s.leadTimeDays}d lead` }))}
      />
      <VariantPickerSheet
        visible={!!pickLine}
        items={demand.data?.items ?? []}
        value={lines.find((l) => l.key === pickLine)?.variant?.variantId}
        onClose={() => setPickLine(null)}
        onSelect={(it) =>
          setLines((ls) =>
            ls.map((x) =>
              x.key === pickLine
                ? { ...x, variant: it, qty: it.suggestedReorderQty > 0 ? String(it.suggestedReorderQty) : x.qty, cost: it.costPricePaise != null ? String(it.costPricePaise / 100) : x.cost }
                : x,
            ),
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  lines: { gap: 4, backgroundColor: colors.muted, padding: space.md, borderRadius: radius.md },
  lineCard: { gap: space.md, padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border },
});
