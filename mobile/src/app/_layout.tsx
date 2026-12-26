import 'react-native-reanimated';
import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { ToastProvider } from '../components/ui/screen';
import { AppUpdates } from '../components/AppUpdates';
import { AuthProvider, useAuth } from '../context/auth';
import { CartProvider } from '../context/cart';
import { colors } from '../theme/tokens';
import { applyOrientationPolicy } from '../lib/orientation';

void SplashScreen.preventAutoHideAsync().catch(() => {});
void applyOrientationPolicy();

function RootStack() {
  const { booting } = useAuth();
  useEffect(() => {
    if (!booting) void SplashScreen.hideAsync().catch(() => {});
  }, [booting]);
  if (booting) return null;
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: colors.page },
        gestureEnabled: true,
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="login" options={{ animation: 'slide_from_bottom', presentation: 'modal' }} />
      <Stack.Screen name="admin" />
      <Stack.Screen name="order-success" options={{ animation: 'fade', gestureEnabled: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  if (!fontsLoaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <ToastProvider>
          <AuthProvider>
            <CartProvider>
              <AppUpdates>
                <RootStack />
              </AppUpdates>
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
