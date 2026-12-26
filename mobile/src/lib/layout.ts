// Responsive grid helpers: phones get 2 columns, small tablets and foldables 3–4, large tablets up to 6.
import { useWindowDimensions } from 'react-native';
import { space } from '../theme/tokens';

/** How many columns fit when each tile should be at least `minTile` wide. */
export function gridColumns(width: number, minTile = 168, max = 6): number {
  const usable = width - space.lg * 2 + space.md;
  return Math.max(2, Math.min(max, Math.floor(usable / (minTile + space.md))));
}

/** Width of one tile for the given number of columns (horizontal padding space.lg, gap space.md). */
export function tileWidth(width: number, columns: number): number {
  return Math.floor((width - space.lg * 2 - space.md * (columns - 1)) / columns);
}

/**
 * Horizontal padding that keeps content in a readable centred column on wide screens
 * (tablets, landscape) while staying edge-to-edge-with-margin on phones. Scroll views keep
 * their full width, so scrolling still works anywhere on the screen.
 */
/** Shared readable content width on tablets/landscape, used by headers and screens alike. */
export const CONTENT_MAX = 880;

export function useGutter(maxContent: number = CONTENT_MAX, base: number = space.lg): number {
  const { width } = useWindowDimensions();
  return Math.max(base, Math.round((width - maxContent) / 2));
}
