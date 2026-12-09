/**
 * Seven narrow columns measured off the board mosaic.
 * Each tile is 1/14 of the panel width. The rest is black, and that is where the icons sit.
 * Five columns are split so the panel holds 12 photos, staggered rather than aligned.
 */
export type MosaicSlot = { column: number; top: number; height: number };

export const MOSAIC_COLUMNS = 7;
export const MOSAIC_TILE_WIDTH = 100 / 14;
const GAP = (100 - MOSAIC_COLUMNS * MOSAIC_TILE_WIDTH) / (MOSAIC_COLUMNS - 1);

export function columnLeft(column: number): number {
  return column * (MOSAIC_TILE_WIDTH + GAP);
}

export const MOSAIC_SLOTS: MosaicSlot[] = [
  { column: 0, top: 0, height: 44 },
  { column: 0, top: 52, height: 48 },
  { column: 1, top: 10, height: 38 },
  { column: 1, top: 56, height: 44 },
  { column: 2, top: 14, height: 78 },
  { column: 3, top: 0, height: 42 },
  { column: 3, top: 50, height: 50 },
  { column: 4, top: 8, height: 40 },
  { column: 4, top: 56, height: 44 },
  { column: 5, top: 18, height: 74 },
  { column: 6, top: 0, height: 46 },
  { column: 6, top: 54, height: 46 },
];

export type PlacedSlot = { left: number; top: number; width: number; height: number };

/** Keep the narrow width even when a slot is empty. Do not stretch the remaining photos. */
export function placeMosaic(count: number): PlacedSlot[] {
  return MOSAIC_SLOTS.slice(0, Math.max(0, Math.min(count, MOSAIC_SLOTS.length))).map((slot) => ({
    left: columnLeft(slot.column),
    top: slot.top,
    width: MOSAIC_TILE_WIDTH,
    height: slot.height,
  }));
}
