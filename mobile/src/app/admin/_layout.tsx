// Admin area: guards every /admin route and hosts the admin stack.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, Stack, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { ChevronLeft, LayoutDashboard, LogIn, ShieldCheck, Sparkles } from 'lucide-react-native';
import { useAuth } from '../../context/auth';
import { errorMessage } from '../../lib/api';
import { Button, PressableScale, Text } from '../../components/ui';
import { useToast } from '../../components/ui/screen';
import { colors, radius, space } from '../../theme/tokens';

const LOGIN_HREF = '/login?next=/admin' as Href;

function AdminGate() {
  const { user, config, loginAsDemoAdmin, logout } = useAuth();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const demoEnabled = !!config?.demoLoginEnabled;

  const demo = async () => {
    setBusy(true);
    try {
      if (user) await logout();
      await loginAsDemoAdmin();
      toast('Signed in as Demo Admin', 'success');
    } catch (err) {
      toast(errorMessage(err, 'Demo sign-in is unavailable right now.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const signIn = async () => {
    if (user) await logout();
    router.push(LOGIN_HREF);
  };

  return (
    <View style={[styles.gate, { paddingTop: insets.top + space.sm, paddingBottom: insets.bottom + space.xl }]}>
      <PressableScale
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        accessibilityRole="button"
        accessibilityLabel="Go back"
        style={styles.back}
      >
        <ChevronLeft size={22} color={colors.ink} />
      </PressableScale>

      <View style={{ flex: 1, justifyContent: 'center', gap: space.xl }}>
        <Animated.View entering={FadeInDown.springify().damping(18)} style={styles.mark}>
          <LayoutDashboard size={30} color={colors.ink} />
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(60).springify().damping(18)} style={{ gap: space.sm }}>
          <Text variant="display">YelloMart Admin</Text>
          <Text variant="body" color={colors.textSecondary}>
            {user
              ? `You're signed in as ${user.email}, which doesn't have admin access. Switch to an admin account to manage the store.`
              : 'Run the store from your phone: live fulfillment, orders, stock, riders, support and reports.'}
          </Text>
        </Animated.View>
        <Animated.View entering={FadeInDown.delay(120).springify().damping(18)} style={{ gap: space.sm }}>
          {['Live SLA queue with picker checklists', 'Order actions, rider assignment, COD', 'Stock, batches, suppliers & GST'].map((t) => (
            <View key={t} style={styles.point}>
              <ShieldCheck size={16} color={colors.success} />
              <Text variant="caption" color={colors.inkSoft}>{t}</Text>
            </View>
          ))}
        </Animated.View>
      </View>

      <Animated.View entering={FadeInDown.delay(180).springify().damping(18)} style={{ gap: space.md }}>
        {demoEnabled ? (
          <Button
            title="Sign in as Admin (demo)"
            size="lg"
            full
            loading={busy}
            icon={<Sparkles size={18} color={colors.ink} />}
            onPress={() => void demo()}
          />
        ) : null}
        <Button
          title={user ? 'Sign in with another account' : 'Sign in'}
          size="lg"
          variant={demoEnabled ? 'outline' : 'dark'}
          full
          icon={<LogIn size={18} color={demoEnabled ? colors.ink : colors.white} />}
          onPress={() => void signIn()}
        />
        {demoEnabled ? (
          <Text variant="caption" color={colors.textTertiary} center>
            The demo uses sample data. Settings, WhatsApp, refunds and deletes are read-only.
          </Text>
        ) : null}
      </Animated.View>
    </View>
  );
}

export default function AdminLayout() {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <AdminGate />;
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: colors.page },
        gestureEnabled: true,
      }}
    />
  );
}

const styles = StyleSheet.create({
  gate: { flex: 1, backgroundColor: colors.page, paddingHorizontal: space.xl },
  back: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mark: { width: 64, height: 64, borderRadius: radius.xl, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  point: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
