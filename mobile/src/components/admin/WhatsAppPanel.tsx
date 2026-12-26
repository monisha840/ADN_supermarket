// WhatsApp (Evolution Go) connection panel for the real store owner: status, link by QR, test message.
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Image } from 'expo-image';
import { CheckCircle2, QrCode, RefreshCw, Send, Smartphone } from 'lucide-react-native';
import { api } from '../../lib/api';
import { colors, fonts, radius, space } from '../../theme/tokens';
import { Badge, Button, Card, Input, Row, Text } from '../ui';
import { useToast } from '../ui/screen';
import { Callout, useAdminAction } from './kit';
import type { EvolutionStatus } from './types';

function formatLinkedPhone(digits: string): string {
  if (digits.length === 12 && digits.startsWith('91')) return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  return `+${digits}`;
}

export function WhatsAppPanel() {
  const run = useAdminAction();
  const toast = useToast();
  const [status, setStatus] = useState<EvolutionStatus | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [busy, setBusy] = useState<'status' | 'connect' | 'qr' | 'test' | null>(null);
  const [phone, setPhone] = useState('');
  const [text, setText] = useState('');

  const loadStatus = useCallback(async () => {
    setBusy('status');
    await run(async () => {
      const s = await api<EvolutionStatus>('/api/v1/admin/whatsapp/evolution/status');
      setStatus(s);
      if (s.loggedIn) setQr(null);
    });
    setBusy(null);
  }, [run]);

  useEffect(() => {
    let alive = true;
    api<EvolutionStatus>('/api/v1/admin/whatsapp/evolution/status')
      .then((s) => {
        if (alive) setStatus(s);
      })
      .catch((err: unknown) => {
        if (alive) void run(() => Promise.reject(err));
      });
    return () => {
      alive = false;
    };
  }, [run]);

  // While a QR is shown, poll so the panel flips to "Connected" after the scan.
  useEffect(() => {
    if (!qr) return;
    const t = setInterval(() => {
      void api<EvolutionStatus>('/api/v1/admin/whatsapp/evolution/status')
        .then((s) => {
          setStatus(s);
          if (s.loggedIn) {
            setQr(null);
            toast('WhatsApp linked successfully', 'success');
          }
        })
        .catch(() => {});
    }, 5000);
    return () => clearInterval(t);
  }, [qr, toast]);

  const fetchQr = async () => {
    setBusy('qr');
    await run(async () => {
      const res = await api<{ qrImage: string | null; code: string | null }>('/api/v1/admin/whatsapp/evolution/qr');
      if (res.qrImage) setQr(res.qrImage);
      else throw new Error('No QR code available yet — the phone may already be linked. Refresh status.');
    });
    setBusy(null);
  };

  const connect = async () => {
    setBusy('connect');
    const ok = await run(
      () => api<{ created: boolean }>('/api/v1/admin/whatsapp/evolution/connect', { method: 'POST', body: {} }),
      (r) => (r?.created ? 'Instance created — scan the QR code' : 'Connection started — scan the QR code'),
    );
    if (!ok) {
      setBusy(null);
      return;
    }
    await new Promise((r) => setTimeout(r, 2000));
    await fetchQr();
  };

  const sendTest = async () => {
    if (phone.replace(/\D/g, '').length < 10) return void run(() => Promise.reject(new Error('Enter a phone number with at least 10 digits.')));
    setBusy('test');
    await run(
      () => api<{ to: string }>('/api/v1/admin/whatsapp/evolution/test', { method: 'POST', body: { phone, text: text.trim() || undefined } }),
      (r) => `Test message sent to +${r?.to ?? phone}`,
    );
    setBusy(null);
  };

  const tone = !status ? 'neutral' : status.loggedIn ? 'success' : status.error ? 'danger' : 'warning';
  const label = !status ? 'Checking…' : status.loggedIn ? 'Connected' : status.connected ? 'Waiting for QR scan' : status.error ? 'Not reachable' : 'Disconnected';

  return (
    <Card style={{ gap: space.md }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Row gap={6}>
            <Smartphone size={16} color={colors.ink} />
            <Text variant="heading">WhatsApp connection</Text>
          </Row>
          <Text variant="caption" color={colors.textSecondary}>
            Evolution Go · instance <Text variant="caption" style={{ fontFamily: fonts.mono }}>{status?.instance ?? '—'}</Text> · mode {status?.mode ?? '—'}
          </Text>
        </View>
        <Badge label={label} tone={tone} />
      </Row>

      {status && !status.evolutionSelected ? (
        <Callout message="Order notifications are not using Evolution Go. Set WHATSAPP_MODE=evolution on the server to send them through this phone." />
      ) : null}
      {status?.error ? <Text variant="caption" color={colors.danger}>{status.error}</Text> : null}

      <View style={{ minHeight: 200, borderRadius: radius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center', padding: space.lg }}>
        {qr ? (
          <Image source={{ uri: qr }} style={{ width: 210, height: 210, backgroundColor: colors.white }} contentFit="contain" accessibilityLabel="WhatsApp link QR code" />
        ) : status?.loggedIn ? (
          <View style={{ alignItems: 'center', gap: 4 }}>
            <CheckCircle2 size={44} color={colors.success} />
            <Text variant="bodyStrong">WhatsApp connected</Text>
            {status.phone ? <Text variant="body" style={{ fontFamily: fonts.mono }}>{formatLinkedPhone(status.phone)}</Text> : null}
            {status.profileName ? <Text variant="caption" color={colors.textSecondary}>{status.profileName}</Text> : null}
            <Text variant="caption" color={colors.textSecondary}>Order updates are sent from this number.</Text>
          </View>
        ) : (
          <View style={{ alignItems: 'center', gap: space.sm }}>
            <QrCode size={32} color={colors.textTertiary} />
            <Text variant="caption" color={colors.textSecondary} center>Tap “Connect & show QR”, then scan with WhatsApp → Linked devices → Link a device.</Text>
            {status?.connected ? <Button title="Show QR" size="sm" variant="outline" loading={busy === 'qr'} onPress={() => void fetchQr()} /> : null}
          </View>
        )}
      </View>

      <Row>
        <Button title="Refresh" size="sm" variant="outline" icon={<RefreshCw size={14} color={colors.ink} />} loading={busy === 'status'} onPress={() => void loadStatus()} style={{ flex: 1 }} />
        <Button
          title={status?.loggedIn ? 'Reconnect' : 'Connect & show QR'}
          size="sm"
          variant="dark"
          icon={<QrCode size={14} color={colors.white} />}
          loading={busy === 'connect'}
          disabled={!status?.apiUrl}
          onPress={() => void connect()}
          style={{ flex: 1.4 }}
        />
      </Row>

      <Input label="Send test message to" hint="Indian numbers can be 10 digits; 91 is added automatically." value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="98765 43210" />
      <Input label="Message (optional)" value={text} onChangeText={setText} placeholder="Hello from YelloMart" />
      <Button title="Send test" variant="primary" icon={<Send size={16} color={colors.ink} />} loading={busy === 'test'} onPress={() => void sendTest()} />
    </Card>
  );
}
