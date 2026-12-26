// Support & refunds: ticket inbox with filters; update status, priority, refund amount and notes.
import React, { useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Headphones, MessageSquareText, ReceiptIndianRupee } from 'lucide-react-native';
import { useAuth } from '../../context/auth';
import { api } from '../../lib/api';
import { dateTime, relativeTime, rupees, titleCase } from '../../lib/format';
import { colors, fonts, radius, space } from '../../theme/tokens';
import { Badge, Button, Divider, EmptyState, Input, PressableScale, Row, Text, statusTone } from '../../components/ui';
import { Header, Screen } from '../../components/ui/screen';
import { Appear, ConfirmSheet, ErrorState, FilterChips, KV, LoadingCards, SearchBar, Sheet, StatStrip, useAdminAction, useAdminData } from '../../components/admin/kit';
import { go } from '../../components/admin/nav';
import type { SupportData, Ticket, TicketPriority, TicketStatus } from '../../components/admin/types';

const STATUSES: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'REFUNDED', 'CLOSED'];
const PRIORITIES: TicketPriority[] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const PRIORITY_TONE: Record<string, 'neutral' | 'info' | 'warning' | 'danger'> = { LOW: 'neutral', NORMAL: 'info', HIGH: 'warning', URGENT: 'danger' };
const TYPE_LABEL: Record<string, string> = { REFUND: 'Refund', COMPLAINT: 'Complaint', QUERY: 'Query', SUPPORT: 'Support' };

function ChipGroup<T extends string>({ value, options, onChange, label }: { value: T; options: T[]; onChange: (v: T) => void; label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="captionStrong" color={colors.textSecondary}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {options.map((o) => (
          <PressableScale
            key={o}
            onPress={() => onChange(o)}
            style={[styles.choice, o === value && { backgroundColor: colors.ink, borderColor: colors.ink }]}
            accessibilityRole="radio"
            accessibilityState={{ checked: o === value }}
          >
            <Text variant="captionStrong" color={o === value ? colors.white : colors.text}>{titleCase(o)}</Text>
          </PressableScale>
        ))}
      </View>
    </View>
  );
}

export default function SupportScreen() {
  const insets = useSafeAreaInsets();
  const { isDemo } = useAuth();
  const run = useAdminAction();
  const [type, setType] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const qs = new URLSearchParams();
  if (type !== 'ALL') qs.set('type', type);
  if (status !== 'ALL') qs.set('status', status);
  if (q.trim()) qs.set('q', q.trim());
  const { data, setData, loading, error, refresh, refreshing, reload } = useAdminData<SupportData>(`/api/v1/admin/support?${qs.toString()}`);

  const [sel, setSel] = useState<Ticket | null>(null);
  const [edit, setEdit] = useState({ status: 'OPEN' as TicketStatus, priority: 'NORMAL' as TicketPriority, refund: '', note: '' });
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);

  const open = (t: Ticket) => {
    setSel(t);
    setEdit({ status: t.status, priority: t.priority, refund: t.refundAmountPaise ? String(t.refundAmountPaise / 100) : '', note: t.adminNote ?? '' });
  };

  const save = async () => {
    if (!sel) return;
    const refundVal = edit.refund.trim();
    const refundNum = refundVal === '' ? null : Number(refundVal);
    if (refundNum !== null && !Number.isFinite(refundNum)) return void run(() => Promise.reject(new Error('Enter a valid refund amount.')));
    setBusy(true);
    const ok = await run(
      () =>
        api(`/api/v1/admin/support/${sel.id}`, {
          method: 'PATCH',
          body: { status: edit.status, priority: edit.priority, refundAmountRupees: refundNum, adminNote: edit.note.trim() || null },
        }),
      `Ticket ${sel.ticketNumber} updated`,
    );
    setBusy(false);
    if (ok) {
      setData((d) =>
        d
          ? {
              ...d,
              tickets: d.tickets.map((t) =>
                t.id === sel.id ? { ...t, status: edit.status, priority: edit.priority, refundAmountPaise: refundNum === null ? null : Math.round(refundNum * 100), adminNote: edit.note.trim() || null } : t,
              ),
            }
          : d,
      );
      setSel(null);
      void reload();
    }
  };

  const remove = async () => {
    if (!sel) return;
    setBusy(true);
    const ok = await run(() => api(`/api/v1/admin/support/${sel.id}`, { method: 'DELETE' }), 'Ticket deleted');
    setBusy(false);
    setDel(false);
    if (ok) {
      setSel(null);
      void reload();
    }
  };

  const c = data?.counts;

  return (
    <Screen scroll={false} header={<Header back title="Support & Refunds" subtitle={c ? `${c.open} open · ${c.resolved} resolved` : undefined} />}>
      {loading && !data ? (
        <View style={{ padding: space.lg }}>
          <LoadingCards count={5} />
        </View>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <FlatList
          data={data?.tickets ?? []}
          keyExtractor={(t) => t.id}
          contentContainerStyle={{ padding: space.lg, paddingTop: 0, paddingBottom: insets.bottom + space.huge, gap: space.sm }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.ink} colors={[colors.ink]} />}
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <View style={{ gap: space.sm, marginBottom: space.sm }}>
              <StatStrip
                items={[
                  { label: 'Open tickets', value: c?.open ?? 0, color: (c?.open ?? 0) > 0 ? colors.warning : colors.success },
                  { label: 'Resolved', value: c?.resolved ?? 0, color: colors.success },
                  { label: 'Refund requests', value: c?.refunds ?? 0 },
                  { label: 'Refunded', value: rupees(c?.refundedPaise) },
                ]}
              />
              <SearchBar value={text} onChangeText={setText} onSubmit={() => setQ(text)} placeholder="Ticket, customer, order or topic" style={{ marginTop: space.xs }} />
              <FilterChips
                value={type}
                onChange={setType}
                options={[
                  { value: 'ALL', label: 'All types' },
                  { value: 'REFUND', label: 'Refunds', count: c?.refunds },
                  { value: 'COMPLAINT', label: 'Complaints', count: c?.complaints },
                  { value: 'QUERY', label: 'Queries', count: c?.queries },
                  { value: 'SUPPORT', label: 'Support', count: c?.support },
                ]}
              />
              <FilterChips value={status} onChange={setStatus} options={[{ value: 'ALL', label: 'Any status' }, ...STATUSES.map((s) => ({ value: s, label: titleCase(s) }))]} />
            </View>
          }
          ListEmptyComponent={<EmptyState icon={<Headphones size={26} color={colors.ink} />} title="Inbox zero" message="No tickets match these filters." />}
          renderItem={({ item: t, index }) => (
            <Appear index={index}>
              <PressableScale onPress={() => open(t)} scaleTo={0.985} style={styles.row} accessibilityRole="button" accessibilityLabel={`Ticket ${t.ticketNumber}: ${t.topic}`}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Row gap={6}>
                    <Badge label={TYPE_LABEL[t.type] ?? t.type} tone={t.type === 'REFUND' ? 'brand' : t.type === 'COMPLAINT' ? 'danger' : 'neutral'} />
                    {t.priority === 'HIGH' || t.priority === 'URGENT' ? <Badge label={t.priority} tone={PRIORITY_TONE[t.priority]} /> : null}
                  </Row>
                  <Text variant="caption" color={colors.textTertiary}>{relativeTime(t.createdAt)}</Text>
                </Row>
                <Text variant="bodyStrong" numberOfLines={1}>{t.topic}</Text>
                <Text variant="caption" color={colors.textSecondary} numberOfLines={2}>{t.description}</Text>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text variant="caption" color={colors.textTertiary} numberOfLines={1} style={{ flex: 1 }}>
                    {t.customerName}{t.orderNumber ? ` · ${t.orderNumber}` : ''}
                  </Text>
                  <Row gap={6}>
                    {t.refundAmountPaise ? <Text variant="captionStrong">{rupees(t.refundAmountPaise)}</Text> : null}
                    <Badge label={titleCase(t.status)} tone={statusTone(t.status)} />
                  </Row>
                </Row>
              </PressableScale>
            </Appear>
          )}
        />
      )}

      <Sheet
        visible={!!sel}
        onClose={() => setSel(null)}
        title={sel?.topic}
        subtitle={sel ? `${sel.ticketNumber} · ${dateTime(sel.createdAt)}` : undefined}
        footer={<Button title="Save ticket" variant="dark" size="lg" full loading={busy} onPress={() => void save()} />}
      >
        {sel ? (
          <>
            <View style={styles.message}>
              <Row gap={6}>
                <MessageSquareText size={14} color={colors.textSecondary} />
                <Text variant="micro" color={colors.textSecondary}>CUSTOMER MESSAGE</Text>
              </Row>
              <Text variant="body">{sel.description}</Text>
            </View>
            <View>
              <KV label="Customer" value={sel.customerName} />
              <KV label="Contact" value={sel.customerPhone ?? sel.customerEmail} />
              {sel.resolution ? <KV label="Wants" value={sel.resolution} /> : null}
              {sel.orderNumber ? (
                <KV
                  label="Order"
                  value={
                    <PressableScale
                      onPress={() => {
                        setSel(null);
                        if (sel.orderId) go(`/admin/orders/${sel.orderId}`);
                      }}
                      accessibilityRole="link"
                      accessibilityLabel={`Open order ${sel.orderNumber}`}
                    >
                      <Text variant="captionStrong" color={colors.info} style={{ fontFamily: fonts.mono }}>{sel.orderNumber} ›</Text>
                    </PressableScale>
                  }
                />
              ) : null}
            </View>
            <Divider />
            <ChipGroup label="Status" value={edit.status} options={STATUSES} onChange={(v) => setEdit((e) => ({ ...e, status: v }))} />
            <ChipGroup label="Priority" value={edit.priority} options={PRIORITIES} onChange={(v) => setEdit((e) => ({ ...e, priority: v }))} />
            <Input
              label="Refund amount (₹)"
              value={edit.refund}
              onChangeText={(v) => setEdit((e) => ({ ...e, refund: v }))}
              keyboardType="decimal-pad"
              placeholder="No refund"
              right={<ReceiptIndianRupee size={18} color={colors.textTertiary} />}
              hint="Recorded on the ticket for the store's books"
            />
            <Input label="Internal note" value={edit.note} onChangeText={(v) => setEdit((e) => ({ ...e, note: v }))} placeholder="What was done, who called back…" multiline maxLength={1000} style={{ minHeight: 80 }} textAlignVertical="top" />
            {!isDemo ? <Button title="Delete ticket" variant="ghost" onPress={() => setDel(true)} style={{ alignSelf: 'center' }} /> : null}
          </>
        ) : null}
      </Sheet>

      <ConfirmSheet
        visible={del}
        title="Delete ticket?"
        message="The ticket and its notes are permanently removed."
        confirmLabel="Delete"
        tone="danger"
        loading={busy}
        onCancel={() => setDel(false)}
        onConfirm={() => void remove()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { gap: 6, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  choice: { paddingHorizontal: 14, height: 34, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  message: { gap: space.sm, backgroundColor: colors.muted, padding: space.md, borderRadius: radius.md },
});
