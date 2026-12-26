// Phones stay in portrait; tablets and large foldables (shortest side >= 600dp, Android's
// "sw600dp" tablet threshold) can rotate freely. The native app allows every orientation
// (app.json "orientation": "default"); this narrows it on phones at startup.
import { Dimensions } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';

export const TABLET_MIN_SIDE = 600;

export function isTabletSize(): boolean {
  const { width, height } = Dimensions.get('screen');
  return Math.min(width, height) >= TABLET_MIN_SIDE;
}

export async function applyOrientationPolicy(): Promise<void> {
  try {
    if (isTabletSize()) await ScreenOrientation.unlockAsync();
    else await ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP);
  } catch {
    // Unsupported platform (web) or the activity isn't ready yet: keep the system default.
  }
}
