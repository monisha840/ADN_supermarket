// Batches, expiry (FEFO) & demand planning: clearance markdowns, add batch, bin/GST edits, reorder suggestions.
import React, { useMemo, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CalendarClock, MapPin, Plus, TrendingUp } from 'lucide-react-native';
import { api } from '../../lib/api';
import { dateOnly, rupees } from '../../lib/format';
import { colors, fonts, radius, space } from '../../theme/tokens';
import { Badge, Button, EmptyState, Input, PressableScale, Row, Text } from '../../components/ui';
import { Header, IconButton, Screen } from '../../components/ui/screen';
import {
  Appear,
  ConfirmSheet,
  ErrorState,
  FieldRow,
  FilterChips,
  LoadingCards,
  ProgressBar,
  Segmented,
  SelectField,
  SelectSheet,
  Sheet,
  StatStrip,
  Toggle,
  num,
  useAdminAction,
  useAdminData,
} from '../../components/admin/kit';
import { VariantPickerSheet } from '../../components/admin/VariantPicker';
import { daysFromNow } from '../../components/admin/nav';
import type { Batch, BatchesData, DemandData, DemandItem, RiskLevel, Supplier } from '../../components/admin/types';

type Tab = 'batches' | 'demand';
const RISK: Record<RiskLevel, { label: string; tone: 'danger' | 'warning' | 'info' | 'success' }> = {
  STOCKOUT: { label: 'Out of stock', tone: 'danger' },
  REORDER_NOW: { label: 'Reorder now', tone: 'warning' },
  WATCH: { label: 'Watch', tone: 'info' },
  HEALTHY: { label: 'Healthy', tone: 'success' },
};
const GST_SLABS = [0, 5, 12, 18, 28];

function batchLabel(b: Batch) {
  if (b.status === 'CLEARED') return { label: 'Cleared', tone: 'neutral' as const };
  if (b.daysLeft < 0) return { label: `Expired ${Math.abs(b.daysLeft)}d ago`, tone: 'danger' as const };
  if (b.daysLeft <= 2) return { label: `${b.daysLeft}d left`, tone: 'warning' as const };
  if (b.daysLeft <= 7) return { label: `${b.daysLeft}d left`, tone: 'info' as const };
  return { label: `${b.daysLeft}d left`, tone: 'success' as const };
}

export default function InventoryScreen() {
  const insets = useSafeAreaInsets();
  const run = useAdminAction();
  const [tab, setTab] = useState<Tab>('batches');
  const [batchFilter, setBatchFilter] = useState<'ALL' | 'URGENT' | 'ACTIVE' | 'CLEARED'>('ALL');
  const [riskFilter, setRiskFilter] = useState<RiskLevel | 'ALL' | 'ACTION'>('ACTION');
  const batches = useAdminData<BatchesData>('/api/v1/admin/batches');
  const demand = useAdminData<DemandData>('/api/v1/admin/inventory/demand');
  const suppliers = useAdminData<Supplier[]>('/api/v1/admin/suppliers');

  const [clearFor, setClearFor] = useState<Batch | null>(null);
  const [confirmClear, setConfirmClear] = useState<Batch | null>(null);
  const [opsFor, setOpsFor] = useState<DemandItem | null>(null);
  const [opsForm, setOpsForm] = useState({ binLocation: '', gstRatePercent: 5, costPrice: '' });
  const [addOpen, setAddOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pickVariant, setPickVariant] = useState(false);
  const [pickSupplier, setPickSupplier] = useState(false);
  const [form, setForm] = useState(() => ({
    variant: null as DemandItem | null,
    supplierId: '',
    batchCode: '',
    qty: '30',
    cost: '',
    expiry: daysFromNow(14),
    incrementStock: true,
  }));

  const batchRows = useMemo(() => {
    const rows = batches.data?.batches ?? [];
    if (batchFilter === 'URGENT') return rows.filter((b) => b.status !== 'CLEARED' && b.daysLeft <= 2);
    if (batchFilter === 'ACTIVE') return rows.filter((b) => b.status !== 'CLEARED');
    if (batchFilter === 'CLEARED') return rows.filter((b) => b.status === 'CLEARED');
    return rows;
  }, [batches.data, batchFilter]);

  const demandRows = useMemo(() => {
    const rows = demand.data?.items ?? [];
    if (riskFilter === 'ALL') return rows;
    if (riskFilter === 'ACTION') return rows.filter((r) => r.riskLevel !== 'HEALTHY');
    return rows.filter((r) => r.riskLevel === riskFilter);
  }, [demand.data, riskFilter]);

  const patchBatch = async (b: Batch, body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    const snapshot = batches.data;
    if (snapshot) batches.setData({ ...snapshot, batches: snapshot.batches.map((x) => (x.id === b.id ? { ...x, ...body } : x)) });
    const ok = await run(() => api(`/api/v1/admin/batches/${b.id}`, { method: 'PATCH', body }), msg);
    if (!ok && snapshot) batches.setData(snapshot);
    setBusy(false);
    void batches.reload();
  };

  const saveOps = async () => {
    if (!opsFor) return;
    if (!opsForm.binLocation.trim()) {
      await run(() => Promise.reject(new Error('Enter a bin location, e.g. A1-02-S3.')));
      return;
    }
    const cost = num(opsForm.costPrice);
    setBusy(true);
    const ok = await run(
      () =>
        api(`/api/v1/admin/variants/${opsFor.variantId}/ops`, {
          method: 'PATCH',
          body: { binLocation: opsForm.binLocation.trim(), gstRatePercent: opsForm.gstRatePercent, ...(Number.isFinite(cost) ? { costPriceRupees: cost } : {}) },
        }),
      `Updated bin & GST slab for ${opsFor.sku}`,
    );
    setBusy(false);
    if (ok) {
      setOpsFor(null);
      void demand.reload();
    }
  };

  const createBatch = async () => {
    if (!form.variant) {
      await run(() => Promise.reject(new Error('Choose the SKU this batch belongs to.')));
      return;
    }
    if (form.batchCode.trim().length < 2) {
      await run(() => Promise.reject(new Error('Enter a batch code.')));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.expiry)) {
      await run(() => Promise.reject(new Error('Expiry date must look like 2026-12-31.')));
      return;
    }
    const cost = num(form.cost);
    setBusy(true);
    const ok = await run(
      () =>
        api('/api/v1/admin/batches', {
          method: 'POST',
          body: {
            variantId: form.variant!.variantId,
            supplierId: form.supplierId || null,
            batchCode: form.batchCode.trim(),
            qtyReceived: Math.max(1, Math.floor(Number(form.qty) || 0)),
            ...(Number.isFinite(cost) ? { costPerUnitRupees: cost } : {}),
            expiryDate: form.expiry,
            incrementStock: form.incrementStock,
          },
        }),
      'Batch added',
    );
    setBusy(false);
    if (ok) {
      setAddOpen(false);
      setForm((f) => ({ ...f, variant: null, batchCode: '', cost: '' }));
      void batches.reload();
      void demand.reload();
    }
  };

  const active = tab === 'batches' ? batches : demand;
  const bc = batches.data?.counts;
  const ds = demand.data?.summary;

  const header = (
    <View style={{ gap: space.md, marginBottom: space.xs }}>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'batches', label: 'Batches & expiry' }, { value: 'demand', label: 'Demand & reorder' }]} />
      {tab === 'batches' ? (
        <>
          <StatStrip
            items={[
              { label: 'Expired', value: bc?.expired ?? 0, color: colors.danger },
              { label: 'Expiring in 48h', value: bc?.expiringSoon48h ?? 0, color: colors.warning },
              { label: 'Expiring in 3–7d', value: bc?.expiring7d ?? 0 },
              { label: 'Cleared', value: bc?.cleared ?? 0, color: colors.success },
            ]}
          />
          <FilterChips
            value={batchFilter}
            onChange={setBatchFilter}
            options={[
              { value: 'ALL', label: 'All', count: bc?.total },
              { value: 'URGENT', label: 'Expired & 48h' },
              { value: 'ACTIVE', label: 'On shelf' },
              { value: 'CLEARED', label: 'Cleared' },
            ]}
          />
        </>
      ) : (
        <>
          <StatStrip
            items={[
              { label: 'Out of stock', value: ds?.stockouts ?? 0, color: colors.danger },
              { label: 'Reorder now (≤5d)', value: ds?.reorderNow ?? 0, color: colors.warning },
              { label: 'Watch (6–12d)', value: ds?.watch ?? 0 },
              { label: 'Healthy cover', value: ds?.healthy ?? 0, color: colors.success },
            ]}
          />
          <FilterChips
            value={riskFilter}
            onChange={setRiskFilter}
            options={[
              { value: 'ACTION', label: 'Needs action' },
              { value: 'STOCKOUT', label: 'Out of stock' },
              { value: 'REORDER_NOW', label: 'Reorder now' },
              { value: 'WATCH', label: 'Watch' },
              { value: 'HEALTHY', label: 'Healthy' },
              { value: 'ALL', label: 'All SKUs' },
            ]}
          />
        </>
      )}
    </View>
  );

  const renderBatch = ({ item: b, index }: { item: Batch; index: number }) => {
    const s = batchLabel(b);
    return (
      <Appear index={index}>
        <View style={styles.card}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Row gap={6}>
              <Text variant="captionStrong" style={{ fontFamily: fonts.mono }}>{b.batchCode}</Text>
              {b.binLocation ? (
                <View style={styles.bin}>
                  <Text variant="micro" color={colors.brand} style={{ fontFamily: fonts.mono }}>{b.binLocation}</Text>
                </View>
              ) : null}
            </Row>
            <Badge label={s.label} tone={s.tone} />
          </Row>
          <View style={{ gap: 2 }}>
            <Text variant="bodyStrong" numberOfLines={1}>{b.productName}</Text>
            <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>
              {b.variantLabel} · {b.supplierName ?? 'No supplier'} · expires {dateOnly(b.expiryDate)}
            </Text>
          </View>
          <View style={{ gap: 4 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text variant="caption" color={colors.textSecondary}>{b.qtyRemaining} of {b.qtyReceived} left</Text>
              {b.clearanceDiscountPercent > 0 ? <Badge label={`−${b.clearanceDiscountPercent}% clearance`} tone="warning" /> : null}
            </Row>
            <ProgressBar value={b.qtyRemaining / (b.qtyReceived || 1)} color={s.tone === 'danger' ? colors.danger : colors.ink} height={4} />
          </View>
          {b.status !== 'CLEARED' ? (
            <Row>
              <Button title={b.clearanceDiscountPercent > 0 ? 'Change markdown' : 'Markdown'} size="sm" variant="outline" onPress={() => setClearFor(b)} style={{ flex: 1 }} />
              <Button title="Mark cleared" size="sm" variant="dark" onPress={() => setConfirmClear(b)} style={{ flex: 1 }} />
            </Row>
          ) : null}
        </View>
      </Appear>
    );
  };

  const renderDemand = ({ item: it, index }: { item: DemandItem; index: number }) => {
    const r = RISK[it.riskLevel];
    return (
      <Appear index={index}>
        <PressableScale
          onPress={() => {
            setOpsFor(it);
            setOpsForm({ binLocation: it.binLocation ?? '', gstRatePercent: it.gstRatePercent, costPrice: it.costPricePaise != null ? String(it.costPricePaise / 100) : '' });
          }}
          scaleTo={0.985}
          style={styles.card}
          accessibilityRole="button"
          accessibilityLabel={`Edit bin and GST for ${it.productName}`}
        >
          <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong" numberOfLines={1}>{it.productName}</Text>
              <Text variant="caption" color={colors.textSecondary}>
                {it.variantLabel} · <Text variant="caption" color={colors.textTertiary} style={{ fontFamily: fonts.mono }}>{it.sku}</Text>
              </Text>
            </View>
            <Badge label={r.label} tone={r.tone} />
          </Row>
          <View style={styles.metrics}>
            <View style={styles.metric}>
              <Text variant="heading">{it.stockQty}</Text>
              <Text variant="caption" color={colors.textTertiary}>on hand</Text>
            </View>
            <View style={styles.metric}>
              <Text variant="heading">{it.unitsSold14d}</Text>
              <Text variant="caption" color={colors.textTertiary}>sold 14d</Text>
            </View>
            <View style={styles.metric}>
              <Text variant="heading" color={r.tone === 'danger' ? colors.danger : r.tone === 'warning' ? colors.warning : colors.ink}>
                {it.daysOfCover == null || it.daysOfCover >= 999 ? '∞' : `${it.daysOfCover}d`}
              </Text>
              <Text variant="caption" color={colors.textTertiary}>cover</Text>
            </View>
            <View style={styles.metric}>
              <Text variant="heading" color={it.suggestedReorderQty > 0 ? colors.ink : colors.textTertiary}>{it.suggestedReorderQty > 0 ? `+${it.suggestedReorderQty}` : '—'}</Text>
              <Text variant="caption" color={colors.textTertiary}>reorder</Text>
            </View>
          </View>
          <Row gap={space.md}>
            <Row gap={4}>
              <MapPin size={12} color={colors.textTertiary} />
              <Text variant="caption" color={colors.textSecondary}>{it.binLocation ?? 'No bin'}</Text>
            </Row>
            <Text variant="caption" color={colors.textSecondary}>GST {it.gstRatePercent}%</Text>
            <Text variant="caption" color={colors.textSecondary}>{it.dailyVelocity}/day</Text>
            <Text variant="caption" color={colors.textSecondary} style={{ marginLeft: 'auto' }}>{rupees(it.sellingPricePaise)}</Text>
          </Row>
        </PressableScale>
      </Appear>
    );
  };

  return (
    <Screen
      scroll={false}
      header={
        <Header
          back
          title="Batches & Demand"
          subtitle="FEFO expiry, bins & reorder planning"
          right={<IconButton icon={<Plus size={20} color={colors.ink} />} label="Add batch" onPress={() => setAddOpen(true)} />}
        />
      }
    >
      {active.loading && !active.data ? (
        <View style={{ padding: space.lg }}>
          <LoadingCards count={4} />
        </View>
      ) : active.error && !active.data ? (
        <ErrorState message={active.error} onRetry={active.refresh} />
      ) : tab === 'batches' ? (
        <FlatList
          key="batches"
          data={batchRows}
          keyExtractor={(b) => b.id}
          renderItem={renderBatch}
          ListHeaderComponent={header}
          contentContainerStyle={{ padding: space.lg, paddingTop: 0, paddingBottom: insets.bottom + space.huge, gap: space.md }}
          refreshControl={<RefreshControl refreshing={batches.refreshing} onRefresh={batches.refresh} tintColor={colors.ink} colors={[colors.ink]} />}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<EmptyState icon={<CalendarClock size={26} color={colors.ink} />} title="No batches here" message="Batches with expiry dates appear here for FEFO picking." />}
        />
      ) : (
        <FlatList
          key="demand"
          data={demandRows}
          keyExtractor={(d) => d.variantId}
          renderItem={renderDemand}
          ListHeaderComponent={header}
          initialNumToRender={8}
          contentContainerStyle={{ padding: space.lg, paddingTop: 0, paddingBottom: insets.bottom + space.huge, gap: space.md }}
          refreshControl={<RefreshControl refreshing={demand.refreshing} onRefresh={demand.refresh} tintColor={colors.ink} colors={[colors.ink]} />}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={<EmptyState icon={<TrendingUp size={26} color={colors.ink} />} title="Stock cover looks healthy" message="Nothing matches this filter." />}
        />
      )}

      <SelectSheet<string>
        visible={!!clearFor}
        title="Clearance markdown"
        subtitle={clearFor ? `${clearFor.productName} · ${clearFor.batchCode}` : undefined}
        value={clearFor ? String(clearFor.clearanceDiscountPercent) : undefined}
        onClose={() => setClearFor(null)}
        onSelect={(v) => {
          const b = clearFor;
          if (!b) return;
          const d = Number(v);
          void patchBatch(b, { clearanceDiscountPercent: d, status: d > 0 ? 'NEAR_EXPIRY' : b.status }, d > 0 ? `Applied ${d}% clearance markdown to ${b.batchCode}` : `Markdown removed from ${b.batchCode}`);
        }}
        options={[0, 15, 25, 40, 50].map((d) => ({ value: String(d), label: d === 0 ? 'No markdown' : `${d}% off`, hint: d === 0 ? 'Sell at the regular price' : d >= 40 ? 'Move stock today' : 'Nudge sell-through' }))}
      />

      <ConfirmSheet
        visible={!!confirmClear}
        title="Mark batch cleared?"
        message={confirmClear ? `${confirmClear.batchCode} (${confirmClear.qtyRemaining} units of ${confirmClear.productName}) will be closed with 0 left.` : undefined}
        confirmLabel="Mark cleared"
        loading={busy}
        onCancel={() => setConfirmClear(null)}
        onConfirm={() => {
          const b = confirmClear;
          setConfirmClear(null);
          if (b) void patchBatch(b, { status: 'CLEARED', qtyRemaining: 0 }, `Batch ${b.batchCode} marked cleared`);
        }}
      />

      <Sheet
        visible={!!opsFor}
        onClose={() => setOpsFor(null)}
        title="Bin, GST & cost"
        subtitle={opsFor ? `${opsFor.productName} · ${opsFor.variantLabel}` : undefined}
        footer={<Button title="Save" variant="dark" size="lg" full loading={busy} onPress={() => void saveOps()} />}
      >
        <Input label="Bin location" value={opsForm.binLocation} onChangeText={(v) => setOpsForm((f) => ({ ...f, binLocation: v.toUpperCase() }))} placeholder="A1-02-S3" autoCapitalize="characters" maxLength={30} />
        <View style={{ gap: 6 }}>
          <Text variant="captionStrong" color={colors.textSecondary}>GST slab</Text>
          <Segmented<string> value={String(opsForm.gstRatePercent)} onChange={(v) => setOpsForm((f) => ({ ...f, gstRatePercent: Number(v) }))} options={GST_SLABS.map((g) => ({ value: String(g), label: `${g}%` }))} />
        </View>
        <Input label="Cost price (₹)" value={opsForm.costPrice} onChangeText={(v) => setOpsForm((f) => ({ ...f, costPrice: v }))} keyboardType="decimal-pad" hint="Used for margin and GST input credit" />
      </Sheet>

      <Sheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        title="Add batch"
        subtitle="Record a received lot with its expiry"
        footer={<Button title="Add batch" variant="dark" size="lg" full loading={busy} onPress={() => void createBatch()} />}
      >
        <SelectField label="SKU" value={form.variant ? `${form.variant.productName} · ${form.variant.variantLabel}` : null} placeholder="Choose a product size" onPress={() => setPickVariant(true)} />
        <SelectField label="Supplier" value={suppliers.data?.find((s) => s.id === form.supplierId)?.name ?? (form.supplierId ? '' : 'No supplier')} onPress={() => setPickSupplier(true)} />
        <FieldRow>
          <Input label="Batch code" value={form.batchCode} onChangeText={(v) => setForm((f) => ({ ...f, batchCode: v.toUpperCase() }))} placeholder="YM-B26-200" autoCapitalize="characters" />
          <Input label="Qty received" value={form.qty} onChangeText={(v) => setForm((f) => ({ ...f, qty: v.replace(/[^0-9]/g, '') }))} keyboardType="number-pad" />
        </FieldRow>
        <FieldRow>
          <Input label="Expiry (YYYY-MM-DD)" value={form.expiry} onChangeText={(v) => setForm((f) => ({ ...f, expiry: v }))} placeholder="2026-12-31" keyboardType="numbers-and-punctuation" />
          <Input label="Cost / unit (₹)" value={form.cost} onChangeText={(v) => setForm((f) => ({ ...f, cost: v }))} keyboardType="decimal-pad" placeholder="Optional" />
        </FieldRow>
        <Row style={{ justifyContent: 'space-between', paddingVertical: space.xs }}>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Add to on-hand stock</Text>
            <Text variant="caption" color={colors.textSecondary}>Increase the SKU’s stock by the received qty</Text>
          </View>
          <Toggle value={form.incrementStock} onValueChange={(v) => setForm((f) => ({ ...f, incrementStock: v }))} label="Add to on-hand stock" />
        </Row>
      </Sheet>

      <VariantPickerSheet
        visible={pickVariant}
        items={demand.data?.items ?? []}
        value={form.variant?.variantId}
        onClose={() => setPickVariant(false)}
        onSelect={(it) => setForm((f) => ({ ...f, variant: it, cost: f.cost || (it.costPricePaise != null ? String(it.costPricePaise / 100) : '') }))}
      />
      <SelectSheet<string>
        visible={pickSupplier}
        title="Supplier"
        value={form.supplierId}
        onClose={() => setPickSupplier(false)}
        onSelect={(v) => setForm((f) => ({ ...f, supplierId: v }))}
        options={[{ value: '', label: 'No supplier' }, ...(suppliers.data ?? []).map((s) => ({ value: s.id, label: s.name, hint: s.categoriesSupplied }))]}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.md, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  bin: { backgroundColor: colors.ink, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  metrics: { flexDirection: 'row', backgroundColor: colors.muted, borderRadius: radius.md, paddingVertical: space.sm },
  metric: { flex: 1, alignItems: 'center' },
});
