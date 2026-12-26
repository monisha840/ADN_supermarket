// Account hub: profile, addresses, wishlist, support, help & policies, admin entry, sign out.
import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeInDown } from 'react-native-reanimated';
import {
  ChevronRight,
  FileText,
  Headphones,
  Heart,
  HelpCircle,
  Info,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  Truck,
  UserRound,
} from 'lucide-react-native';
import { Badge, PressableScale, Text } from '../../components/ui';
import { useToast } from '../../components/ui/screen';
import { colors, radius, space } from '../../theme/tokens';
import { useAuth } from '../../context/auth';
import { useCart } from '../../context/cart';
import { Group, ListRow, SignInPrompt } from '../../components/shop/kit';
import { useGutter } from '../../lib/layout';

const chevron = <ChevronRight size={18} color={colors.textTertiary} />;
const ic = (Icon: typeof Info) => <Icon size={18} color={colors.ink} />;

export default function AccountScreen() {
  const insets = useSafeAreaInsets();
  const gutter = useGutter();
  const toast = useToast();
  const { user, isAdmin, isDemo, logout } = useAuth();
  const { wishlistIds } = useCart();
  const [signingOut, setSigningOut] = useState(false);

  const signOut = () => {
    Alert.alert('Sign out?', 'Your cart stays saved to your account.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign out',
        style: 'destructive',
        onPress: async () => {
          setSigningOut(true);
          await logout();
          setSigningOut(false);
          toast('Signed out successfully.', 'info');
        },
      },
    ]);
  };

  const initials = (user?.fullName ?? '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.top + space.md, paddingHorizontal: gutter, paddingBottom: space.huge, gap: space.xl }}>
        <Text variant="display">Account</Text>

        {user ? (
          <Animated.View entering={FadeInDown.springify().damping(18)}>
            <PressableScale onPress={() => router.push('/profile')} scaleTo={0.985} style={styles.profile} accessibilityRole="button" accessibilityLabel="Edit profile">
              <View style={styles.avatar}>
                <Text variant="title" color={colors.ink}>{initials || 'Y'}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="heading" numberOfLines={1}>{user.fullName}</Text>
                <Text variant="caption" color={colors.textSecondary} numberOfLines={1}>{user.email}</Text>
                {user.phone ? <Text variant="caption" color={colors.textSecondary}>{user.phone}</Text> : null}
                {isAdmin ? <Badge label={isDemo ? 'Demo admin' : 'Store admin'} tone="dark" style={{ marginTop: 6 }} /> : null}
              </View>
              {chevron}
            </PressableScale>
          </Animated.View>
        ) : (
          <View style={styles.signedOut}>
            <SignInPrompt
              icon={<UserRound size={30} color={colors.ink} />}
              title="Welcome to YelloMart"
              message="Sign in to check out faster, track orders, save addresses and keep a wishlist."
              onSignIn={() => router.push('/login')}
            />
          </View>
        )}

        {user && isAdmin ? (
          <Animated.View entering={FadeInDown.delay(40).springify().damping(18)}>
            <PressableScale onPress={() => router.push('/admin')} style={styles.admin} accessibilityRole="button" accessibilityLabel="Open admin dashboard">
              <View style={styles.adminIcon}>
                <LayoutDashboard size={20} color={colors.ink} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" color={colors.white}>Admin dashboard</Text>
                <Text variant="caption" color="rgba(255,255,255,0.65)">Orders, inventory, customers and reports</Text>
              </View>
              <ChevronRight size={18} color={colors.brand} />
            </PressableScale>
          </Animated.View>
        ) : null}

        {user ? (
          <Animated.View entering={FadeInDown.delay(80).springify().damping(18)} style={{ gap: space.sm }}>
            <Text variant="micro" color={colors.textSecondary}>MY ACCOUNT</Text>
            <Group>
              <ListRow icon={ic(ReceiptText)} title="My orders" subtitle="Track, cancel or reorder" right={chevron} onPress={() => router.push('/orders')} />
              <ListRow icon={ic(MapPin)} title="Saved addresses" right={chevron} onPress={() => router.push('/addresses')} />
              <ListRow
                icon={ic(Heart)}
                title="Wishlist"
                subtitle={wishlistIds.size ? `${wishlistIds.size} saved item${wishlistIds.size === 1 ? '' : 's'}` : 'Save favourites for later'}
                right={chevron}
                onPress={() => router.push('/wishlist')}
              />
              <ListRow icon={ic(UserRound)} title="Profile" subtitle="Name and mobile number" right={chevron} onPress={() => router.push('/profile')} last />
            </Group>
          </Animated.View>
        ) : null}

        <Animated.View entering={FadeInDown.delay(120).springify().damping(18)} style={{ gap: space.sm }}>
          <Text variant="micro" color={colors.textSecondary}>HELP & SUPPORT</Text>
          <Group>
            <ListRow icon={ic(Headphones)} title="Help & refunds" subtitle="Raise a ticket, track replies" right={chevron} onPress={() => router.push('/support')} />
            <ListRow icon={ic(HelpCircle)} title="FAQs" right={chevron} onPress={() => router.push('/info/faq')} />
            <ListRow icon={ic(Mail)} title="Contact us" right={chevron} onPress={() => router.push('/info/contact')} />
            <ListRow icon={ic(Info)} title="About YelloMart" right={chevron} onPress={() => router.push('/info/about')} last />
          </Group>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(160).springify().damping(18)} style={{ gap: space.sm }}>
          <Text variant="micro" color={colors.textSecondary}>POLICIES</Text>
          <Group>
            <ListRow icon={ic(Truck)} title="Shipping & delivery" right={chevron} onPress={() => router.push('/info/shipping')} />
            <ListRow icon={ic(RotateCcw)} title="Returns & refunds" right={chevron} onPress={() => router.push('/info/refunds')} />
            <ListRow icon={ic(ShieldCheck)} title="Privacy policy" right={chevron} onPress={() => router.push('/info/privacy')} />
            <ListRow icon={ic(FileText)} title="Terms & conditions" right={chevron} onPress={() => router.push('/info/terms')} last />
          </Group>
        </Animated.View>

        {user ? (
          <Group>
            <ListRow icon={<LogOut size={18} color={colors.danger} />} title={signingOut ? 'Signing out…' : 'Sign out'} danger onPress={signOut} last />
          </Group>
        ) : null}

        <Text variant="caption" color={colors.textTertiary} center>YelloMart · your neighbourhood supermarket</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  signedOut: {
    paddingVertical: space.xxl,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  admin: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.ink },
  adminIcon: { width: 42, height: 42, borderRadius: radius.md, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
});
