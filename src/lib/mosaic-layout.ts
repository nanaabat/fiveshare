/** Nine staggered columns. Some columns hold two photos. Icons sit in the black that is left. */
export type MosaicSlot = { column: number; top: number; height: number };

export const MOSAIC_SLOTS: MosaicSlot[] = [
  { column: 0, top: 8, height: 92 },
  { column: 1, top: 0, height: 44 },
  { column: 1, top: 50, height: 50 },
  { column: 2, top: 14, height: 86 },
  { column: 3, top: 0, height: 100 },
  { column: 4, top: 18, height: 70 },
  { column: 5, top: 0, height: 46 },
  { column: 5, top: 52, height: 48 },
  { column: 6, top: 6, height: 90 },
  { column: 7, top: 0, height: 54 },
  { column: 7, top: 60, height: 40 },
  { column: 8, top: 12, height: 88 },
];

export type PlacedSlot = { left: number; top: number; width: number; height: number };

const GAP = 0.65;

/** Spread the filled columns across the panel so the row stays dense. */
export function placeMosaic(count: number): PlacedSlot[] {
  const used = MOSAIC_SLOTS.slice(0, Math.max(0, Math.min(count, MOSAIC_SLOTS.length)));
  const columns = [...new Set(used.map((slot) => slot.column))].sort((a, b) => a - b);
  if (columns.length === 0) return [];
  const width = (100 - GAP * (columns.length - 1)) / columns.length;
  const index = new Map(columns.map((column, position) => [column, position]));
  return used.map((slot) => ({
    left: (index.get(slot.column) ?? 0) * (width + GAP),
    top: slot.top,
    width,
    height: slot.height,
  }));
}
