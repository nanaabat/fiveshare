/**
 * Rasterizes the link-preview cards from share-meta.mjs to 1200x630 PNGs (satori + resvg-wasm via workers-og).
 * Fonts are bundled (og-assets.mjs) so a render never waits on Google Fonts. Emoji come from Twemoji when present.
 */
import { ImageResponse } from "workers-og";
import { INTER_400, INTER_600, INTER_700 } from "./og-assets.mjs";
import { CARD_W, CARD_H } from "./share-meta.mjs";

let fonts = null;
const buf = (b64) => { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
function loadFonts() {
  if (!fonts) fonts = [[400, INTER_400], [600, INTER_600], [700, INTER_700]].map(([weight, b]) => ({ name: "Inter", data: buf(b), weight, style: "normal" }));
  return fonts;
}

/** PNG bytes for a card. Tries Twemoji for emoji first, then renders without it if that fetch fails. */
export async function renderCard(element) {
  const base = { width: CARD_W, height: CARD_H, fonts: loadFonts(), format: "png" };
  const draw = async (opts) => { const r = new ImageResponse(element, opts); const b = new Uint8Array(await r.arrayBuffer()); if (b.length < 1000 || b[0] !== 0x89) throw new Error("render failed"); return b; };
  try { return await draw({ ...base, emoji: "twemoji" }); }
  catch { return await draw(base); }
}

const B64 = (bytes) => { let s = ""; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
/**
 * An avatar as a data: URI the renderer can draw (JPEG or PNG only), or null for the initial-letter fallback.
 * Accepts a stored data: URL or an https URL (fetched with a short timeout, max 3 MB).
 */
export async function avatarData(src) {
  if (!src) return null;
  const m = /^data:(image\/(?:jpeg|png));base64,/.exec(src);
  if (m) return src.length < 4_000_000 ? src : null;
  if (!/^https:\/\//.test(src)) return null;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 3500);
    const r = await fetch(src, { signal: ctl.signal, cf: { cacheTtl: 86400, cacheEverything: true } }); clearTimeout(t);
    if (!r.ok) return null;
    const b = await r.arrayBuffer();
    if (b.byteLength > 3_000_000) return null;
    const u = new Uint8Array(b);
    const type = u[0] === 0xff && u[1] === 0xd8 ? "image/jpeg" : u[0] === 0x89 && u[1] === 0x50 ? "image/png" : null;
    return type ? "data:" + type + ";base64," + B64(b) : null;
  } catch { return null; }
}
