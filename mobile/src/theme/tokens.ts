// YelloMart mobile design tokens. Same brand as the web app (src/index.css), tuned for touch.
import { Platform } from 'react-native';

export const colors = {
  brand: '#FACC15',
  brandPressed: '#EAB308',
  brandSoft: '#FEF9C3',
  ink: '#171717',
  inkSoft: '#262626',
  page: '#FAFAF7',
  surface: '#FFFFFF',
  muted: '#F4F4F2',
  border: '#ECECE8',
  borderStrong: '#DADAD5',
  text: '#1F1F1F',
  textSecondary: '#6E6E6A',
  textTertiary: '#A3A39E',
  success: '#16A34A',
  successSoft: '#DCFCE7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  info: '#2563EB',
  infoSoft: '#DBEAFE',
  overlay: 'rgba(23,23,23,0.45)',
  white: '#FFFFFF',
} as const;

export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32, huge: 48 } as const;

export const radius = { sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, pill: 999 } as const;

export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
  mono: Platform.select({ android: 'monospace', default: 'Menlo' }),
} as const;

/** Type scale: size / line height / weight. Keep to these. */
export const type = {
  display: { fontFamily: fonts.extrabold, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  title: { fontFamily: fonts.extrabold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  heading: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  body: { fontFamily: fonts.medium, fontSize: 15, lineHeight: 21 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 21 },
  caption: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  captionStrong: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  micro: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 14, letterSpacing: 0.4 },
  price: { fontFamily: fonts.extrabold, fontSize: 16, lineHeight: 20, letterSpacing: -0.2 },
} as const;

export const shadow = {
  card: Platform.select({
    android: { elevation: 2 },
    default: { shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  }),
  floating: Platform.select({
    android: { elevation: 8 },
    default: { shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 20, shadowOffset: { width: 0, height: 8 } },
  }),
} as const;

/** Motion: springs feel physical; keep durations short so the app feels instant. */
export const motion = {
  pressScale: 0.97,
  spring: { damping: 18, stiffness: 260, mass: 0.6 },
  springGentle: { damping: 22, stiffness: 180, mass: 0.8 },
  fast: 160,
  base: 240,
} as const;

export const hitSlop = { top: 10, bottom: 10, left: 10, right: 10 } as const;
