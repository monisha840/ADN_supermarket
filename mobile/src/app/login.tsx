// Sign in / create account. Same options and order as the website's login page.
import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeInDown, LayoutAnimationConfig } from 'react-native-reanimated';
import { Eye, EyeOff, LayoutDashboard, ShoppingBag, X } from 'lucide-react-native';
import { Button, Input, type InputRef, PressableScale, Text, haptic } from '../components/ui';
import { useToast } from '../components/ui/screen';
import { useAuth } from '../context/auth';
import { errorMessage } from '../lib/api';
import { colors, radius, space } from '../theme/tokens';
import { useGutter } from '../lib/layout';

function GoogleMark() {
  return (
    <View style={styles.gMark}>
      <Text variant="captionStrong" color="#4285F4">G</Text>
    </View>
  );
}

export default function LoginScreen() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const insets = useSafeAreaInsets();
  const gutter = useGutter(520, space.xl);
  const toast = useToast();
  const { login, register, loginAsDemoAdmin, loginWithGoogle, config } = useAuth();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState<null | 'form' | 'demo' | 'google'>(null);
  const [error, setError] = useState<string | null>(null);
  const passwordRef = useRef<InputRef>(null);

  const done = (target?: string) => {
    if (target) router.replace(target as never);
    else if (next) router.replace(next as never);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const run = async (kind: 'form' | 'demo' | 'google', fn: () => Promise<unknown>) => {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (err) {
      haptic.error();
      setError(errorMessage(err, 'Sign-in failed. Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const submit = () =>
    run('form', async () => {
      if (mode === 'login') {
        await login(email, password);
        toast('Welcome back!');
      } else {
        await register({ fullName: fullName.trim(), email: email.trim(), phone: phone.trim() || undefined, password });
        toast('Account created');
      }
      done();
    });

  const demo = () =>
    run('demo', async () => {
      await loginAsDemoAdmin();
      toast('Signed in to the admin demo');
      done('/admin');
    });

  const google = () =>
    run('google', async () => {
      const u = await loginWithGoogle();
      if (u) {
        toast('Signed in with Google');
        done();
      }
    });

  const isLogin = mode === 'login';
  const canSubmit = email.trim().length > 3 && password.length >= (isLogin ? 1 : 8) && (isLogin || fullName.trim().length >= 2);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.page }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + space.md, paddingBottom: insets.bottom + space.xxxl, paddingHorizontal: gutter }}
      >
        <View style={styles.topRow}>
          <PressableScale onPress={() => done()} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
            <X size={20} color={colors.ink} />
          </PressableScale>
        </View>

        <Animated.View entering={FadeInDown.duration(380).springify().damping(20)} style={{ alignItems: 'center', marginTop: space.md }}>
          <View style={styles.logo}>
            <ShoppingBag size={28} color={colors.ink} strokeWidth={2.2} />
          </View>
          <Text variant="display" style={{ marginTop: space.lg }}>{isLogin ? 'Welcome back' : 'Create account'}</Text>
          <Text variant="body" color={colors.textSecondary} center style={{ marginTop: 6, maxWidth: 300 }}>
            {isLogin ? 'Sign in to check out faster and track your orders live.' : 'Set up your YelloMart profile in under a minute.'}
          </Text>
        </Animated.View>

        {error ? (
          <Animated.View entering={FadeIn} style={styles.error}>
            <Text variant="captionStrong" color={colors.danger}>{error}</Text>
          </Animated.View>
        ) : null}

        {config?.demoLoginEnabled && isLogin ? (
          <Animated.View entering={FadeInDown.delay(80).duration(380)} style={styles.demo}>
            <Text variant="micro" color={colors.ink}>LIVE DEMO</Text>
            <Text variant="caption" color={colors.textSecondary} style={{ marginTop: 4 }}>
              Explore the store dashboard with sample orders, customers and stock. No password needed.
            </Text>
            <Button
              title="Sign in as Admin (demo)"
              size="lg"
              full
              loading={busy === 'demo'}
              disabled={!!busy && busy !== 'demo'}
              onPress={demo}
              icon={<LayoutDashboard size={18} color={colors.ink} />}
              style={{ marginTop: space.md }}
            />
          </Animated.View>
        ) : null}

        <Animated.View entering={FadeInDown.delay(140).duration(380)} style={{ marginTop: space.xl, gap: space.lg }}>
          <Button
            title="Continue with Google"
            variant="outline"
            size="lg"
            full
            loading={busy === 'google'}
            disabled={!!busy && busy !== 'google'}
            onPress={google}
            icon={<GoogleMark />}
          />

          <View style={styles.orRow}>
            <View style={styles.line} />
            <Text variant="micro" color={colors.textTertiary}>{isLogin ? 'OR SIGN IN WITH EMAIL' : 'OR REGISTER WITH EMAIL'}</Text>
            <View style={styles.line} />
          </View>

          <LayoutAnimationConfig skipEntering>
            {!isLogin ? (
              <Animated.View entering={FadeInDown.duration(240)} style={{ gap: space.lg }}>
                <Input label="Full name" value={fullName} onChangeText={setFullName} placeholder="Your name" autoComplete="name" textContentType="name" returnKeyType="next" />
                <Input label="Mobile number (for order updates)" value={phone} onChangeText={setPhone} placeholder="98765 43210" keyboardType="phone-pad" autoComplete="tel" />
              </Animated.View>
            ) : null}
          </LayoutAnimationConfig>

          <Input
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <Input
            ref={passwordRef}
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder={isLogin ? 'Enter your password' : 'At least 8 characters'}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            textContentType={isLogin ? 'password' : 'newPassword'}
            returnKeyType="go"
            onSubmitEditing={() => canSubmit && submit()}
            right={
              <PressableScale
                onPress={() => setShowPassword((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                hitSlop={10}
              >
                {showPassword ? <EyeOff size={18} color={colors.textSecondary} /> : <Eye size={18} color={colors.textSecondary} />}
              </PressableScale>
            }
          />

          <Button
            title={isLogin ? 'Sign in' : 'Create account'}
            variant="dark"
            size="lg"
            full
            loading={busy === 'form'}
            disabled={!canSubmit || (!!busy && busy !== 'form')}
            onPress={submit}
          />

          <PressableScale
            onPress={() => {
              setMode(isLogin ? 'register' : 'login');
              setError(null);
            }}
            accessibilityRole="button"
            style={{ alignSelf: 'center', paddingVertical: space.sm }}
          >
            <Text variant="caption" color={colors.textSecondary}>
              {isLogin ? 'New to YelloMart? ' : 'Already have an account? '}
              <Text variant="captionStrong">{isLogin ? 'Create an account' : 'Sign in'}</Text>
            </Text>
          </PressableScale>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  close: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: { width: 64, height: 64, borderRadius: 22, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  error: { marginTop: space.lg, backgroundColor: colors.dangerSoft, borderRadius: radius.md, padding: space.md },
  demo: { marginTop: space.xl, backgroundColor: colors.brandSoft, borderRadius: radius.xl, padding: space.lg, borderWidth: 1, borderColor: '#F5DC6B' },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong },
  gMark: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
});
