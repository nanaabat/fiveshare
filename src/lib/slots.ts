/**
 * Tile geometry shared by the stylesheet and the crop gate.
 * Width and height are viewport-width percentages (1vw = 1).
 * A photo is usable in a slot only when the crop window is at least
 * twice the desktop size at 1440px and at least the device-pixel size at 390px @3x.
 */

export type Box = { x: number; y: number; w: number; h: number };

export type SlotName = "portrait" | "landscape" | "hero" | "mosaic";

export type TileSpec = {
  aspect: number;
  desktop: { w: number; h: number };
  mobile: { w: number; h: number };
};

const PORTRAIT_ASPECT = 8.15 / 22.7;

export const TILES: Record<"portrait" | "landscape" | "hero", TileSpec> = {
  portrait: {
    aspect: PORTRAIT_ASPECT,
    desktop: { w: 8.15, h: 22.7 },
    mobile: { w: 26, h: 26 / PORTRAIT_ASPECT },
  },
  landscape: {
    aspect: 3 / 2,
    desktop: { w: 17.5, h: 17.5 / 1.5 },
    mobile: { w: 78, h: 78 / 1.5 },
  },
  hero: {
    aspect: 100 / 42,
    desktop: { w: 100, h: 42 },
    mobile: { w: 100, h: 72 },
  },
};

/**
 * Mosaic panel height, in vw. The ideas-page card is 593/730 of its width,
 * and the panel is full bleed, so the height is 81.2vw on both viewports.
 */
export const MOSAIC_PANEL = { desktop: 81.2, mobile: 81.2 };

export function mosaicTile(widthPercent: number, heightPercent: number): TileSpec {
  const desktop = { w: widthPercent, h: (heightPercent / 100) * MOSAIC_PANEL.desktop };
  const mobile = { w: widthPercent, h: (heightPercent / 100) * MOSAIC_PANEL.mobile };
  return { aspect: desktop.w / desktop.h, desktop, mobile };
}

/** Minimum source-pixel crop for a tile, from the stricter of the two viewports. */
export function minCropPixels(tile: TileSpec): { w: number; h: number } {
  const desktopW = 1440 * (tile.desktop.w / 100) * 2;
  const desktopH = 1440 * (tile.desktop.h / 100) * 2;
  const mobileW = 390 * (tile.mobile.w / 100) * 3;
  const mobileH = 390 * (tile.mobile.h / 100) * 3;
  return { w: Math.ceil(Math.max(desktopW, mobileW)), h: Math.ceil(Math.max(desktopH, mobileH)) };
}
