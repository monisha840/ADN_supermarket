// Responsive grid helpers: phones get 2 columns, small tablets and foldables 3–4, large tablets up to 6.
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
