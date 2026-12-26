// Razorpay Standard Checkout (checkout.js) inside a WebView. The page reports back through
// postMessage: success (ids + signature for server verification), dismiss, or a load error.
import React, { useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Linking, Modal, StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShieldCheck, X } from 'lucide-react-native';
import { PressableScale, Text } from '../ui';
import { colors, space } from '../../theme/tokens';
import { API_BASE } from '../../lib/api';

export type RazorpaySuccess = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

export type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill: { name?: string; email?: string; contact?: string };
  notes?: Record<string, string>;
};

function buildHtml(options: RazorpayOptions) {
  const json = JSON.stringify({ ...options, theme: { color: '#171717' } }).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
<style>html,body{margin:0;height:100%;background:#FAFAF7;font-family:sans-serif}
#msg{display:flex;height:100%;align-items:center;justify-content:center;color:#6E6E6A;font-size:14px}</style>
<script>
  function send(o){ try { window.ReactNativeWebView.postMessage(JSON.stringify(o)); } catch (e) {} }
  function start(){
    try {
      var opts = ${json};
      opts.handler = function(r){ send({ type: 'success', payload: r }); };
      opts.modal = { confirm_close: true, ondismiss: function(){ send({ type: 'dismiss' }); } };
      var rzp = new Razorpay(opts);
      rzp.on('payment.failed', function(r){ send({ type: 'failed', message: (r && r.error && r.error.description) || 'Payment failed' }); });
      rzp.open();
      send({ type: 'opened' });
    } catch (e) { send({ type: 'load_error', message: String(e) }); }
  }
</script>
<script src="https://checkout.razorpay.com/v1/checkout.js" onload="start()" onerror="send({type:'load_error'})"></script>
</head><body><div id="msg">Opening secure payment…</div></body></html>`;
}

export function RazorpaySheet({
  options,
  onSuccess,
  onDismiss,
  onError,
  onFailedAttempt,
}: {
  options: RazorpayOptions | null;
  onSuccess: (r: RazorpaySuccess) => void;
  onDismiss: () => void;
  onError: (message: string) => void;
  onFailedAttempt?: (message: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const settled = useRef(false);
  const html = useMemo(() => (options ? buildHtml(options) : ''), [options]);

  useEffect(() => {
    settled.current = false;
  }, [options]);

  if (!options) return null;

  const finish = (fn: () => void) => {
    if (settled.current) return;
    settled.current = true;
    fn();
  };

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: { type?: string; payload?: RazorpaySuccess; message?: string } = {};
    try {
      msg = JSON.parse(e.nativeEvent.data) as typeof msg;
    } catch {
      return;
    }
    if (msg.type === 'success' && msg.payload) finish(() => onSuccess(msg.payload!));
    else if (msg.type === 'dismiss') finish(onDismiss);
    else if (msg.type === 'load_error') finish(() => onError('Could not load the Razorpay payment window.'));
    else if (msg.type === 'failed') onFailedAttempt?.(msg.message ?? 'Payment failed. You can retry.');
  };

  return (
    <Modal visible animationType="slide" onRequestClose={() => finish(onDismiss)} statusBarTranslucent>
      <View style={[styles.wrap, { paddingTop: insets.top }]}>
        <View style={styles.bar}>
          <ShieldCheck size={16} color={colors.success} />
          <Text variant="captionStrong" style={{ flex: 1 }}>Secure payment · Razorpay</Text>
          <PressableScale onPress={() => finish(onDismiss)} accessibilityRole="button" accessibilityLabel="Cancel payment" style={styles.close}>
            <X size={18} color={colors.ink} />
          </PressableScale>
        </View>
        <WebView
          source={{ html, baseUrl: API_BASE }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          setSupportMultipleWindows={false}
          onMessage={onMessage}
          startInLoadingState
          renderLoading={() => (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.ink} />
            </View>
          )}
          onError={() => finish(() => onError('Network error while opening payment.'))}
          onShouldStartLoadWithRequest={(req) => {
            const url = req.url;
            if (/^(https?:|about:|data:|blob:|javascript:)/i.test(url)) return true;
            // UPI and bank apps (upi://, intent://, tez://, phonepe://, paytmmp://…)
            void Linking.openURL(url).catch(() => {});
            return false;
          }}
          style={{ flex: 1, backgroundColor: colors.page }}
        />
        <View style={{ height: insets.bottom, backgroundColor: colors.page }} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: colors.page },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  close: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  loading: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.page },
});
