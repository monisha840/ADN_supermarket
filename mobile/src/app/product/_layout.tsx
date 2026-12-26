// Product pages get their own stack so opening a related product pushes a new page
// (one entry per slug) instead of replacing the current one.
import { Stack } from 'expo-router';
import { colors } from '../../theme/tokens';

export default function ProductLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right', contentStyle: { backgroundColor: colors.page } }}>
      <Stack.Screen name="[slug]" getId={({ params }) => String((params as { slug?: string } | undefined)?.slug ?? '')} />
    </Stack>
  );
}
