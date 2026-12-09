/**
 * Eight columns measured on the ideas-page mosaic card (730×593).
 * The columns touch: each is 1/8 of the panel (12.5%), which is the
 * wide column the board uses (about 1/7.5, not the thin 1/14 grid).
 * Tops and heights are percentages of that same card.
 * Icons belong in the black above a lowered tile or below a tile that stops short.
 */
export type MosaicSlot = { column: number; top: number; height: number };

export const MOSAIC_COLUMNS = 8;
export const MOSAIC_TILE_WIDTH = 12.5;

export function columnLeft(column: number): number {
  return column * MOSAIC_TILE_WIDTH;
}

export const MOSAIC_SLOTS: MosaicSlot[] = [
  { column: 0, top: 27.7, height: 60.3 },
  { column: 1, top: 7.4, height: 60.7 },
  { column: 2, top: 39.6, height: 60.4 },
  { column: 3, top: 16.2, height: 59.3 },
  { column: 4, top: 27.5, height: 60.5 },
  { column: 5, top: 16.9, height: 60.5 },
  { column: 6, top: 39.3, height: 60.7 },
  { column: 7, top: 7.4, height: 60.4 },
];

export type PlacedSlot = { left: number; top: number; width: number; height: number };

export function placeMosaic(count: number): PlacedSlot[] {
  return MOSAIC_SLOTS.slice(0, Math.max(0, Math.min(count, MOSAIC_SLOTS.length))).map((slot) => ({
    left: columnLeft(slot.column),
    top: slot.top,
    width: MOSAIC_TILE_WIDTH,
    height: slot.height,
  }));
}
