// Keeps the installed app in step with what is deployed.
//
// 1. Over-the-air updates (expo-updates, self-hosted on the website's API). Every Vercel deploy publishes
//    a new JS bundle. The app checks on launch and whenever it returns to the foreground, downloads in the
//    background, then offers a one-tap restart. If ignored, the new bundle loads on the next cold start.
// 2. Native gate. If the server's APP_MIN_RUNTIME_VERSION is newer than this build's runtime (a change that
//    needs new native code), the app shows a blocking screen with the APK download link.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Updates from 'expo-updates';
import { Download, RefreshCw } from 'lucide-react-native';
import { api } from '../lib/api';
import { Button, Text, haptic } from './ui';
import { colors, radius, shadow, space } from '../theme/tokens';

type VersionInfo = { minRuntimeVersion: string | null; apkUrl: string | null };

/** Compares dotted versions numerically: "1.10.0" > "1.9.2". */
function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export function AppUpdates({ children }: { children: React.ReactNode }) {
  const { isUpdatePending } = Updates.useUpdates();
  const [dismissed, setDismissed] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [gate, setGate] = useState<VersionInfo | null>(null);
  const checking = useRef(false);
  const insets = useSafeAreaInsets();

  const check = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      // Native gate: needs a new APK?
      const info = await api<VersionInfo>('/api/v1/app/version', { timeoutMs: 8000 }).catch(() => null);
      const current = Updates.runtimeVersion;
      if (info?.minRuntimeVersion && current && compareVersions(current, info.minRuntimeVersion) < 0) {
        setGate(info);
        return;
      }
      setGate(null);
      // JS update: download in the background. Not available in dev builds or Expo Go.
      if (!__DEV__ && Updates.isEnabled) {
        const res = await Updates.checkForUpdateAsync();
        if (res.isAvailable) {
          await Updates.fetchUpdateAsync();
          setDismissed(false);
        }
      }
    } catch {
      // Offline or the update server is unreachable: keep running the current bundle.
    } finally {
      checking.current = false;
    }
  }, []);

  useEffect(() => {
    const first = setTimeout(() => void check(), 0);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void check();
    });
    return () => {
      clearTimeout(first);
      sub.remove();
    };
  }, [check]);

  const restart = async () => {
    haptic.medium();
    setRestarting(true);
    try {
      await Updates.reloadAsync();
    } catch {
      setRestarting(false);
    }
  };

  if (gate) {
    return (
      <View style={[styles.gate, { paddingTop: insets.top + space.huge, paddingBottom: insets.bottom + space.xxl }]}>
        <View style={styles.gateIcon}>
          <Download size={30} color={colors.ink} strokeWidth={2.2} />
        </View>
        <Text variant="title" center>Update required</Text>
        <Text variant="body" color={colors.textSecondary} center style={{ marginTop: space.sm, maxWidth: 300 }}>
          This version of YelloMart is too old for the latest features. Install the new Android app to continue. Your account and orders stay as they are.
        </Text>
        <View style={{ height: space.xxl }} />
        <Button
          title="Download the new app"
          size="lg"
          full
          icon={<Download size={18} color={colors.ink} />}
          onPress={() => void Linking.openURL(gate.apkUrl || 'https://adn-supermarket.vercel.app/download')}
        />
        <Button title="Check again" variant="ghost" onPress={() => void check()} style={{ marginTop: space.sm }} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {children}
      {isUpdatePending && !dismissed ? (
        <Animated.View
          entering={FadeInDown.springify().damping(18)}
          exiting={FadeOutDown}
          style={[styles.banner, { bottom: insets.bottom + 84 }]}
          accessibilityRole="alert"
        >
          <RefreshCw size={18} color={colors.brand} />
          <View style={{ flex: 1 }}>
            <Text variant="captionStrong" color={colors.white}>A new version is ready</Text>
            <Text variant="micro" color="rgba(255,255,255,0.7)">Restart to get the latest YelloMart.</Text>
          </View>
          <Button title="Later" size="sm" variant="ghost" onPress={() => setDismissed(true)} />
          <Button title="Restart" size="sm" loading={restarting} onPress={() => void restart()} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gate: { flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xxl },
  gateIcon: {
    width: 72,
    height: 72,
    borderRadius: radius.xl,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.xl,
  },
  banner: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.ink,
    borderRadius: radius.lg,
    paddingVertical: space.md,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    ...shadow.floating,
  },
});
