// Launch-screen art for five: the outlined "5" (Inter, the app's wordmark face, at the wordmark's weight; outline extracted
// once with fontTools, unit box 77.21 x 100) and the lowercase "five" wordmark path from wordmark-path.ts.
// One source for the in-app intro (Splash.tsx) and the iOS startup images (scripts/make-splash.ts), so they match.
// The glow is stacked strokes of falling opacity, never a blur or filter.
import { WORDMARK_D, WORDMARK_W } from "./wordmark-path";

export const FIVE5_D = "M38.49 100Q27.35 100 18.92 96.01Q10.49 92.02 5.56 84.64Q0.63 77.26 0 67.11H23.81Q23.88 71.09 25.83 74.2Q27.78 77.31 31.12 79.13Q34.45 80.94 38.66 80.94Q42.98 80.94 46.23 78.98Q49.48 77.03 51.31 73.56Q53.15 70.09 53.15 65.51Q53.15 60.87 51.3 57.31Q49.45 53.76 46.22 51.75Q42.99 49.74 38.77 49.74Q33.31 49.74 29.5 52.11Q25.7 54.48 24.43 58.49H1.43L4.27 0H71.21V20.11H26.72L25.33 37.95H25.47Q28.7 34.73 33.35 33.07Q37.99 31.42 43.59 31.42Q50.16 31.42 56.22 33.95Q62.27 36.48 67 41.03Q71.73 45.58 74.47 51.67Q77.21 57.75 77.21 64.79Q77.21 75.05 72.41 83Q67.61 90.95 58.9 95.47Q50.19 100 38.49 100Z";
export const FIVE5_W = 77.21;
export const FIVE5_H = 100;
export { WORDMARK_D, WORDMARK_W };

/** Near-black the reference sits on (mean level 20 of 255), with film grain on top. */
export const SPLASH_BG = "#141414";
export const SPLASH_GRAIN_STD = 5.5;
export type SplashColor = "orange" | "red";
export const SPLASH_COLORS: Record<SplashColor, { main: string; core: string }> = {
  orange: { main: "#FF5A00", core: "#FFD9C2" }, // orange: the old brand-orange version, preview only (?splash=orange)
  red: { main: "#E50914", core: "#FFD3D5" }, // default: Netflix-ish red (#E50914)
};
export const WORDMARK_FILL = "#E2DCDA";

/** Core outline width and the neon halo, in glyph units (5 is 100 tall). [extent beyond the core on each side, opacity] */
export const CORE_W = 1.2;
/** Halo profile: intensity at distance d from the outline (glyph units). Stacked strokes are fitted to it so the falloff is smooth. */
function halo(target: (d: number) => number, step: number, reach: number): Array<readonly [number, number]> {
  const n = Math.round(reach / step), out: Array<readonly [number, number]> = [];
  let outer = 0; // cumulative opacity already contributed by layers further out
  for (let i = n; i >= 1; i--) { const want = target(i * step - step / 2); const o = Math.max(0, 1 - (1 - want) / (1 - outer)); out.unshift([i * step, +o.toFixed(4)] as const); outer = 1 - (1 - outer) * (1 - o); }
  return out;
}
export const GLOW = halo((d) => 0.8 * Math.exp(-Math.pow(d / 2.9, 1.2)), 0.45, 11);
export const WM_GLOW = halo((d) => 0.5 * Math.exp(-Math.pow(d / 1.9, 1.2)), 0.35, 5);
export const FILL_OPACITY = 0.4;

/** The wordmark sits across the 5: 1.0x as wide as the 5, centred on it. Offsets in glyph units. */
export const WM_SCALE = (FIVE5_W * 1.0) / WORDMARK_W;
export const WM_X = 0;
export const WM_Y = 50 - 0.62 * 100 * WM_SCALE;
/** viewBox of the composed mark with room for the halo. */
export const MARK_PAD = 14;
export const MARK_VIEWBOX = [-MARK_PAD, -MARK_PAD, FIVE5_W + MARK_PAD * 2, FIVE5_H + MARK_PAD * 2] as const;

/** Reference proportions (Netflix splash 640x1137): mark is ~22.6% of the height, centre at 50.7% of the height. Capped by width so wide screens stay sane. */
export function splashLayout(w: number, h: number) {
  const gh = Math.min(0.215 * h, 0.4404 * w);
  const gw = (gh * FIVE5_W) / FIVE5_H;
  return { gh, gw, gx: w / 2 - gw / 2, gy: 0.507 * h - gh / 2, scale: gh / FIVE5_H };
}

/** Static SVG (final frame) for a screen of w x h px: no blur, no filter. */
export function splashSvg(w: number, h: number, color: SplashColor, opts: { background?: boolean } = {}): string {
  const c = SPLASH_COLORS[color];
  const L = splashLayout(w, h);
  const lay = (items: ReadonlyArray<readonly [number, number]>, d: string, base: number, col: string) =>
    items.map(([e, o]) => '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-opacity="' + o + '" stroke-width="' + (base + 2 * e).toFixed(2) + '" stroke-linejoin="round"/>').join("");
  const wm = '<g transform="translate(' + WM_X.toFixed(3) + " " + WM_Y.toFixed(3) + ") scale(" + WM_SCALE.toFixed(5) + ')">' +
    lay(WM_GLOW, WORDMARK_D, 0, c.main).replace(/stroke-width="([\d.]+)"/g, (_m, s) => 'stroke-width="' + (Number(s) / WM_SCALE).toFixed(2) + '"') +
    '<path d="' + WORDMARK_D + '" fill="' + WORDMARK_FILL + '"/></g>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '">' +
    (opts.background ? '<rect width="100%" height="100%" fill="' + SPLASH_BG + '"/>' : "") +
    '<g transform="translate(' + L.gx.toFixed(2) + " " + L.gy.toFixed(2) + ") scale(" + L.scale.toFixed(5) + ')">' +
    '<path d="' + FIVE5_D + '" fill="' + c.main + '" fill-opacity="' + FILL_OPACITY + '"/>' +
    lay(GLOW, FIVE5_D, CORE_W, c.main) +
    '<path d="' + FIVE5_D + '" fill="none" stroke="' + c.core + '" stroke-width="' + CORE_W + '" stroke-linejoin="round"/>' +
    wm + "</g></svg>";
}
