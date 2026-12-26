// Help & refunds (website SupportCenterPage): raise a ticket (POST /api/v1/support/tickets) and
// see your tickets (GET /api/v1/support/my-tickets).
import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { CheckCircle2, MessageSquareWarning, PackageX, Phone, Mail, RefreshCcw, ShieldQuestion } from 'lucide-react-native';
import { Badge, Button, Card, Chip, Input, PressableScale, Text, haptic, statusTone } from '../components/ui';
import { Header, useToast } from '../components/ui/screen';
import { colors, fonts, radius, shadow, space } from '../theme/tokens';
import { api, errorMessage } from '../lib/api';
import { relativeTime, titleCase } from '../lib/format';
import { useAuth } from '../context/auth';
import { realContact, useQuery, type SupportTicket } from '../components/shop/data';
import { useGutter } from '../lib/layout';

const TOPICS = [
  { id: 'refund', label: 'Request Refund / Replacement', short: 'Refund / replacement', desc: 'Damaged, spoiled or wrong item', icon: RefreshCcw },
  { id: 'late', label: 'Order Missing or Delayed', short: 'Missing or late', desc: 'Delivery slot & rider follow-up', icon: PackageX },
  { id: 'payment', label: 'Payment & Coupon Query', short: 'Payment & coupons', desc: 'COD, invoices or promo issues', icon: ShieldQuestion },
  { id: 'general', label: 'General Store Help', short: 'General help', desc: 'Product requests or feedback', icon: MessageSquareWarning },
];
const RESOLUTIONS = ['Instant Replacement', 'Refund to Original Method / Cash', 'Store Credit / Coupon', 'Support Callback'];

export default function SupportScreen() {
  const gutter = useGutter();
  const params = useLocalSearchParams<{ order?: string; topic?: string }>();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { user, config } = useAuth();
  const tickets = useQuery<SupportTicket[]>(user ? '/api/v1/support/my-tickets' : null);

  const [topic, setTopic] = useState(TOPICS.some((t) => t.id === params.topic) ? (params.topic as string) : 'refund');
  const [orderNumber, setOrderNumber] = useState(params.order ?? '');
  const [resolution, setResolution] = useState(RESOLUTIONS[0]);
  const [description, setDescription] = useState('');
  const [emailDraft, setEmail] = useState<string | null>(null);
  const email = emailDraft ?? user?.email ?? '';
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<SupportTicket | null>(null);

  const submit = async () => {
    if (description.trim().length < 10) {
      haptic.error();
      toast('Please describe your issue in at least 10 characters.', 'error');
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      haptic.error();
      toast('Please provide a valid email address.', 'error');
      return;
    }
    const topicLabel = TOPICS.find((t) => t.id === topic)?.label ?? 'Support Query';
    setSubmitting(true);
    try {
      const created = await api<SupportTicket>('/api/v1/support/tickets', {
        method: 'POST',
        body: {
          topic: topicLabel,
          topicKey: topic,
          orderNumber: orderNumber.trim().toUpperCase() || undefined,
          resolution,
          description: description.trim(),
          email: email.trim(),
          name: user?.fullName,
          phone: user?.phone ?? undefined,
        },
      });
      setSubmitted(created);
      setDescription('');
      tickets.setData((prev) => [created, ...(prev ?? [])].slice(0, 15));
      toast(`Ticket ${created.ticketNumber} submitted to the store team.`);
    } catch (err) {
      toast(errorMessage(err, 'Unable to submit ticket right now.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const phone = realContact(config?.supportPhone);
  const mail = realContact(config?.supportEmail);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.page }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Header back title="Help & refunds" large subtitle="Damaged items, late orders, payments — we’ve got you." />
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: space.lg, paddingHorizontal: gutter, paddingTop: space.xs, gap: space.lg, paddingBottom: insets.bottom + space.huge }}>
        {submitted ? (
          <Animated.View entering={FadeInDown.springify().damping(16)} style={styles.success}>
            <CheckCircle2 size={22} color={colors.success} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" color={colors.success}>Ticket {submitted.ticketNumber} received</Text>
              <Text variant="caption" color={colors.textSecondary}>
                {submitted.resolution || 'Under review'} · Our team usually replies within a few hours.
              </Text>
            </View>
          </Animated.View>
        ) : null}

        <View style={styles.topicGrid}>
          {TOPICS.map((t) => {
            const active = topic === t.id;
            const Icon = t.icon;
            return (
              <PressableScale
                key={t.id}
                hapticOnPress={false}
                onPress={() => {
                  haptic.select();
                  setTopic(t.id);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                accessibilityLabel={t.label}
                style={[styles.topic, active && styles.topicActive]}
              >
                <Icon size={20} color={active ? colors.brand : colors.ink} />
                <Text variant="captionStrong" color={active ? colors.white : colors.ink}>{t.short}</Text>
                <Text variant="caption" color={active ? 'rgba(255,255,255,0.65)' : colors.textSecondary} style={{ fontSize: 12 }} numberOfLines={2}>
                  {t.desc}
                </Text>
              </PressableScale>
            );
          })}
        </View>

        <Card style={{ gap: space.md }}>
          <Input label="Order number (optional)" value={orderNumber} onChangeText={(v) => setOrderNumber(v.toUpperCase())} placeholder="e.g. YM-20261222-1234" autoCapitalize="characters" autoCorrect={false} />
          <Text variant="captionStrong" color={colors.textSecondary}>Preferred resolution</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {RESOLUTIONS.map((r) => (
              <Chip key={r} label={r} active={resolution === r} onPress={() => setResolution(r)} />
            ))}
          </View>
          <Text variant="captionStrong" color={colors.textSecondary}>What happened?</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={1000}
            placeholder="Tell us which item and what went wrong (at least 10 characters)…"
            placeholderTextColor={colors.textTertiary}
            style={styles.textarea}
            accessibilityLabel="Describe your issue"
          />
          <Input label="Contact email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
          <Button title="Submit ticket" variant="dark" size="lg" full loading={submitting} onPress={submit} />
        </Card>

        {user ? (
          <View style={{ gap: space.md }}>
            <Text variant="heading">Your tickets</Text>
            {(tickets.data ?? []).length === 0 ? (
              <Text variant="caption" color={colors.textSecondary}>{tickets.loading ? 'Loading…' : 'No tickets yet.'}</Text>
            ) : (
              (tickets.data ?? []).map((t) => (
                <Card key={t.id} style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                    <Text variant="captionStrong" style={{ flex: 1, fontVariant: ['tabular-nums'] }}>{t.ticketNumber}</Text>
                    <Badge label={titleCase(t.status)} tone={statusTone(t.status)} />
                  </View>
                  <Text variant="bodyStrong">{t.topic}</Text>
                  <Text variant="caption" color={colors.textSecondary} numberOfLines={3}>{t.description}</Text>
                  {t.adminNote ? (
                    <View style={styles.reply}>
                      <Text variant="captionStrong">Store reply</Text>
                      <Text variant="caption" color={colors.textSecondary}>{t.adminNote}</Text>
                    </View>
                  ) : null}
                  <Text variant="caption" color={colors.textTertiary} style={{ fontSize: 12 }}>
                    {t.orderNumber ? `${t.orderNumber} · ` : ''}
                    {t.resolution ? `${t.resolution} · ` : ''}
                    {relativeTime(t.createdAt)}
                  </Text>
                </Card>
              ))
            )}
          </View>
        ) : (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Text variant="caption" color={colors.textSecondary} style={{ flex: 1 }}>Sign in to see replies to your tickets.</Text>
            <Button title="Sign in" size="sm" variant="outline" onPress={() => router.push('/login?next=/support')} />
          </Card>
        )}

        {phone || mail ? (
          <Card style={{ gap: space.md }}>
            <Text variant="heading">Talk to the store</Text>
            {phone ? (
              <View style={styles.contactRow}>
                <Phone size={16} color={colors.ink} />
                <Text variant="body">{phone}</Text>
              </View>
            ) : null}
            {mail ? (
              <View style={styles.contactRow}>
                <Mail size={16} color={colors.ink} />
                <Text variant="body">{mail}</Text>
              </View>
            ) : null}
          </Card>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  success: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.successSoft },
  topicGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  topic: {
    width: '47%',
    flexGrow: 1,
    padding: space.lg,
    gap: 6,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadow.card,
  },
  topicActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  textarea: {
    minHeight: 110,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: space.lg,
    paddingVertical: 12,
    fontFamily: fonts.medium,
    fontSize: 15,
    color: colors.text,
    textAlignVertical: 'top',
  },
  reply: { backgroundColor: colors.muted, borderRadius: radius.md, padding: space.md, gap: 2 },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
