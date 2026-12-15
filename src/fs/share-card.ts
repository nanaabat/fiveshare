/**
 * The share cards: drawn on a canvas so the preview you swipe through is the exact PNG that gets shared, saved or sent to Stories.
 * Every card carries the small lowercase five wordmark and the link as text, so a screenshot or a saved image still points back to five.
 * No filter/backdrop blur is used: the photo style fakes its soft background by scaling a tiny copy of the photo up (works on iOS canvas).
 */
import { WORDMARK_D, WORDMARK_W } from "./wordmark-path";
import type { Slide } from "./wrapped-model";

export type ShareTarget =
  | { kind: "line"; url: string; body: string; name: string; handle: string | null; avatarUrl: string | null; imageUrl: string | null; chain: boolean }
  | { kind: "profile"; url: string; name: string; handle: string; bio: string | null; avatarUrl: string | null }
  | { kind: "event" | "place"; url: string; title: string; when: string; where: string; imageUrl: string | null }
  | { kind: "page"; url: string; title: string; tagline: string; kicker: string; items: PageItem[] }
  /** One slide of five Wrapped, drawn by wrapped-draw.ts at 1080x1920 (the Story size). */
  | { kind: "wrapped"; url: string; slide: Slide; name: string; handle: string | null; year: number };
/** One tile of a page collage: a photo (when it has one) or a text tile. */
export type PageItem = { imageUrl: string | null; label: string; sub?: string };
/** Everything the line / profile / event cards know how to draw (Wrapped slides have their own renderer). */
export type CardTarget = Exclude<ShareTarget, { kind: "wrapped" }>;
export type Variant = "line" | "photo" | "story" | "profile" | "event" | "page";
export type Bg = "white" | "black" | "orange" | "photo";
export type Imgs = { avatar: CanvasImageSource | null; photo: CanvasImageSource | null; tiles?: (CanvasImageSource | null)[]; /** Wrapped slides: the slide's own pictures, in slideImageUrls order */ extra?: (CanvasImageSource | null)[] };

export const VARIANT_LABEL: Record<Variant, string> = { line: "Line", photo: "Photo", story: "Story", profile: "Profile", event: "Event", page: "Page" };
export const BG_LABEL: Record<Bg, string> = { white: "White", black: "Black", orange: "Orange", photo: "Photo" };
export const BRAND_ORANGE = "#FF5A00";

export const mainImage = (t: ShareTarget): string | null => (t.kind === "wrapped" ? null : t.kind === "profile" ? t.avatarUrl : t.kind === "page" ? t.items.find((i) => i.imageUrl)?.imageUrl ?? null : t.imageUrl);
export const variantsFor = (t: ShareTarget): Variant[] =>
  t.kind === "wrapped" ? ["story"] : t.kind === "line" ? (t.imageUrl ? ["line", "photo", "story"] : ["line", "story"]) : t.kind === "profile" ? ["profile", "story"] : t.kind === "page" ? ["page", "story"] : ["event", "story"];
export const bgsFor = (t: ShareTarget): Bg[] => (t.kind === "wrapped" ? [] : mainImage(t) ? ["white", "black", "orange", "photo"] : ["white", "black", "orange"]);
export const sizeOf = (v: Variant) => (v === "story" ? { w: 1080, h: 1920 } : { w: 1080, h: 1350 });

/**
 * The invite line a card prints, native to what is shared (it matches the landing the link opens):
 * a Line with a chain -> join the chain; a fresh Line -> seal it; a profile -> follow; an event -> tap in; a spot -> see it.
 */
export const kickerOf = (t: ShareTarget) =>
  t.kind === "wrapped" ? "my " + t.year + " on five" : t.kind === "page" ? t.kicker : t.kind === "line" ? (t.chain ? "join the chain on five" : "seal this line on five") : t.kind === "profile" ? "follow @" + t.handle + " on five" : t.kind === "place" ? "see this spot on five" : "tap in on five"; 
/** The tiles a page collage uses: photos first (they make the collage), then text tiles, at most four. */
export const pickTiles = (list: PageItem[], max = 4): PageItem[] => [...list.filter((i) => i.imageUrl), ...list.filter((i) => !i.imageUrl)].slice(0, max);
export const linkText = (url: string) => url.replace(/^https?:\/\//, "");

const PAL: Record<Bg, { bg: string; ink: string; sub: string; chip: string; card: string; cardInk: string; cardSub: string }> = {
  white: { bg: "#ffffff", ink: "#161616", sub: "rgba(22,22,22,0.56)", chip: "#efefec", card: "#f3f3f0", cardInk: "#161616", cardSub: "rgba(22,22,22,0.56)" },
  black: { bg: "#0e0e0e", ink: "#ffffff", sub: "rgba(255,255,255,0.62)", chip: "#232323", card: "#1b1b1b", cardInk: "#ffffff", cardSub: "rgba(255,255,255,0.62)" },
  orange: { bg: BRAND_ORANGE, ink: "#ffffff", sub: "rgba(255,255,255,0.86)", chip: "rgba(255,255,255,0.22)", card: "#ffffff", cardInk: "#161616", cardSub: "rgba(22,22,22,0.56)" },
  photo: { bg: "#151515", ink: "#ffffff", sub: "rgba(255,255,255,0.8)", chip: "rgba(255,255,255,0.2)", card: "#ffffff", cardInk: "#161616", cardSub: "rgba(22,22,22,0.56)" },
};
type G = CanvasRenderingContext2D;

export async function loadImage(url: string | null): Promise<HTMLImageElement | null> {
  if (!url) return null;
  try {
    const r = await fetch(url, { mode: "cors", credentials: "omit" });
    if (!r.ok) return null;
    const blob = await r.blob();
    const im = new Image();
    const u = URL.createObjectURL(blob);
    im.src = u;
    await im.decode();
    return im;
  } catch { return null; }
}

export function rr(g: G, x: number, y: number, w: number, h: number, r: number) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const size = (im: CanvasImageSource) => ({ w: (im as HTMLImageElement).naturalWidth || (im as HTMLCanvasElement).width, h: (im as HTMLImageElement).naturalHeight || (im as HTMLCanvasElement).height });
export function cover(g: G, im: CanvasImageSource, x: number, y: number, w: number, h: number, r = 0) {
  const s = size(im); const k = Math.max(w / s.w, h / s.h); const sw = w / k, sh = h / k;
  g.save(); rr(g, x, y, w, h, r); g.clip(); g.drawImage(im, (s.w - sw) / 2, (s.h - sh) / 2, sw, sh, x, y, w, h); g.restore();
}
export function wrap(g: G, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      if (g.measureText(w).width > maxW && w.includes("-")) { let cur = ""; for (const piece of w.split(/(?<=-)/)) { if (cur && g.measureText(cur + piece).width > maxW) { if (line) { out.push(line); line = ""; } out.push(cur); cur = piece; } else cur += piece; } w = cur; }
      while (g.measureText(w).width > maxW && w.length > 1) { let n = w.length; while (n > 1 && g.measureText(w.slice(0, n)).width > maxW) n--; if (line) { out.push(line); line = ""; } out.push(w.slice(0, n)); w = w.slice(n); }
      const t = line ? line + " " + w : w;
      if (g.measureText(t).width <= maxW) line = t; else { if (line) out.push(line); line = w; }
    }
    if (line) out.push(line);
  }
  return out;
}
/** Largest font size (from max down to min) at which the text fits the box; ellipsizes at min when it still doesn't. */
export function fit(g: G, text: string, font: (px: number) => string, maxW: number, maxH: number, max: number, min: number, lh = 1.2) {
  let px = max, lines: string[] = [];
  for (; px >= min; px -= 4) { g.font = font(px); lines = wrap(g, text, maxW); if (lines.length * px * lh <= maxH) return { px, lines }; }
  px = min; g.font = font(px); lines = wrap(g, text, maxW);
  const cap = Math.max(1, Math.floor(maxH / (px * lh)));
  if (lines.length > cap) { lines = lines.slice(0, cap); let last = lines[cap - 1]; while (last.length > 1 && g.measureText(last + "…").width > maxW) last = last.slice(0, -1); lines[cap - 1] = last.replace(/[\s.,;:!?-]+$/, "") + "…"; }
  return { px, lines };
}
export function ellipsize(g: G, text: string, maxW: number) { if (g.measureText(text).width <= maxW) return text; let t = text; while (t.length > 4 && g.measureText(t + "…").width > maxW) t = t.slice(0, -1); return t + "…"; }

export function wordmark(g: G, x: number, y: number, h: number, color: string) {
  g.save(); g.translate(x, y); g.scale(h / 100, h / 100); g.fillStyle = color; g.fill(new Path2D(WORDMARK_D)); g.restore();
}
export const wordmarkW = (h: number) => (h / 100) * WORDMARK_W;

function paintBg(g: G, W: number, H: number, bg: Bg, imgs: Imgs) {
  const p = PAL[bg];
  g.fillStyle = p.bg; g.fillRect(0, 0, W, H);
  if (bg === "photo" && (imgs.photo || imgs.avatar)) {
    const src = (imgs.photo || imgs.avatar) as CanvasImageSource;
    // soft background without any blur filter: draw a tiny copy and let smoothing scale it back up
    const mk = (w: number, h: number) => { const k = document.createElement("canvas"); k.width = w; k.height = h; const kg = k.getContext("2d")!; kg.imageSmoothingEnabled = true; kg.imageSmoothingQuality = "high"; return { k, kg }; };
    const bw = 96, bh = Math.max(60, Math.round(96 * H / W));
    let cur = mk(bw, bh); cover(cur.kg, src, 0, 0, bw, bh);
    for (let i = 0; i < 4; i++) { const sm = mk(Math.round(bw / 4), Math.round(bh / 4)); sm.kg.drawImage(cur.k, 0, 0, sm.k.width, sm.k.height); const nx = mk(bw, bh); nx.kg.drawImage(sm.k, 0, 0, bw, bh); cur = nx; }
    // WebKit upscales large jumps blockily, so grow it in 2x steps (each one bilinear) to keep the soft look
    while (cur.k.width * 2 < W) { const up = mk(cur.k.width * 2, cur.k.height * 2); up.kg.drawImage(cur.k, 0, 0, up.k.width, up.k.height); cur = up; }
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(cur.k, 0, 0, W, H);
    g.fillStyle = "rgba(0,0,0,0.38)"; g.fillRect(0, 0, W, H);
  }
}
export function avatar(g: G, im: CanvasImageSource | null, name: string, cx: number, cy: number, r: number, chip: string, ink: string) {
  g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
  if (im) cover(g, im, cx - r, cy - r, r * 2, r * 2); else { g.fillStyle = chip; g.fillRect(cx - r, cy - r, r * 2, r * 2); g.fillStyle = ink; g.font = "800 " + Math.round(r * 1.05) + "px " + FONT; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText((name.replace(/^@/, "").trim()[0] || "5").toUpperCase(), cx, cy + r * 0.04); }
  g.restore(); g.textAlign = "left"; g.textBaseline = "alphabetic";
}
let FONT = "Inter, system-ui, -apple-system, 'Segoe UI', sans-serif";
export const setCardFont = (f: string) => { if (f) FONT = f; };
export const cardFont = () => FONT;

function footer(g: G, W: number, H: number, pad: number, color: { ink: string; sub: string }, kicker: string, url: string) {
  const y = H - pad;
  const wh = 64; wordmark(g, W - pad - wordmarkW(wh), y - wh - 4, wh, color.ink);
  g.fillStyle = color.ink; g.font = "800 46px " + FONT; g.textBaseline = "alphabetic"; g.fillText(kicker, pad, y - 62, W - pad * 2 - wordmarkW(wh) - 30);
  g.fillStyle = color.sub; g.font = "600 34px " + FONT; g.fillText(ellipsize(g, linkText(url), W - pad * 2), pad, y - 8);
}
function authorRow(g: G, x: number, y: number, r: number, name: string, handle: string | null, im: CanvasImageSource | null, c: { ink: string; sub: string; chip: string }, maxW: number) {
  avatar(g, im, name, x + r, y + r, r, c.chip, c.ink);
  g.fillStyle = c.ink; g.font = "800 " + Math.round(r * 0.46) + "px " + FONT; g.fillText(ellipsize(g, name, maxW - r * 2 - 28), x + r * 2 + 28, y + r - (handle ? 4 : -12));
  if (handle) { g.fillStyle = c.sub; g.font = "600 " + Math.round(r * 0.36) + "px " + FONT; g.fillText("@" + handle, x + r * 2 + 28, y + r + r * 0.5); }
}


/**
 * Image-led card (events, spots and photo Lines): the photo runs edge to edge across the top of the card, the title / date / venue
 * sit on it over a dark gradient (a plain canvas gradient, no blur), and a clean band below carries the "five" wordmark,
 * the invite line and the link. The band takes the chosen background style (white, black, orange or the soft photo).
 */
function imageLed(g: G, W: number, H: number, t: ShareTarget, bg: Bg, photo: CanvasImageSource, avatarIm: CanvasImageSource | null, kicker: string, isStory: boolean) {
  const p = PAL[bg];
  const imgH = isStory ? 1400 : 1100, pad = 72, maxW = W - pad * 2;
  cover(g, photo, 0, 0, W, imgH);
  const lo = g.createLinearGradient(0, imgH * (isStory ? 0.42 : 0.38), 0, imgH);
  lo.addColorStop(0, "rgba(0,0,0,0)"); lo.addColorStop(0.55, "rgba(0,0,0,0.45)"); lo.addColorStop(1, "rgba(0,0,0,0.82)");
  g.fillStyle = lo; g.fillRect(0, 0, W, imgH);
  if (isStory) { const hi = g.createLinearGradient(0, 0, 0, 340); hi.addColorStop(0, "rgba(0,0,0,0.5)"); hi.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = hi; g.fillRect(0, 0, W, 340); const wh = 84; wordmark(g, (W - wordmarkW(wh)) / 2, 150, wh, "#ffffff"); }
  // text block, bottom-aligned on the image
  const white = "#ffffff", soft = "rgba(255,255,255,0.86)";
  let bottom = imgH - 60;
  if (t.kind === "line") {
    const bodyTxt = t.body.trim();
    if (bodyTxt) { const f = fit(g, bodyTxt, (px) => "700 " + px + "px " + FONT, maxW, (isStory ? 4 : 3) * 64, isStory ? 60 : 54, 36, 1.22); const hgt = f.lines.length * f.px * 1.22; g.fillStyle = white; g.font = "700 " + f.px + "px " + FONT; f.lines.forEach((l, i) => g.fillText(l, pad, bottom - hgt + f.px + i * f.px * 1.22 - 6)); bottom -= hgt + 34; }
    const r = 42; authorRow(g, pad, bottom - r * 2, r, t.name, t.handle, avatarIm, { ink: white, sub: soft, chip: "rgba(255,255,255,0.28)" }, maxW);
  } else if (t.kind === "event" || t.kind === "place") {
    g.font = "600 " + (isStory ? 42 : 38) + "px " + FONT;
    const sub = [t.where, t.when].filter(Boolean) as string[];
    const sp = isStory ? 54 : 50;
    g.fillStyle = soft; sub.forEach((line, i) => { g.font = "600 " + (isStory ? 42 : 38) + "px " + FONT; g.fillText(ellipsize(g, line, maxW), pad, bottom - (sub.length - 1 - i) * sp); });
    bottom -= sub.length ? (sub.length - 1) * sp + 30 + (isStory ? 42 : 38) : 0;
    const f = fit(g, t.title, (px) => "800 " + px + "px " + FONT, maxW, 3 * 100, isStory ? 92 : 84, 44, 1.1);
    const hgt = f.lines.length * f.px * 1.1; g.fillStyle = white; g.font = "800 " + f.px + "px " + FONT; f.lines.forEach((l, i) => g.fillText(l, pad, bottom - hgt + f.px + i * f.px * 1.1 - 10));
  }
  // band
  if (isStory) {
    g.fillStyle = p.ink; g.textAlign = "center"; g.font = "800 62px " + FONT; g.fillText(kicker, W / 2, 1626, W - 144);
    g.fillStyle = p.sub; g.font = "600 38px " + FONT; g.fillText(ellipsize(g, linkText(t.url), W - 144), W / 2, 1696); g.textAlign = "left";
  } else footer(g, W, H, 64, p, kicker, t.url);
}

/** Pinterest-style collage of what a page is showing: up to four tiles (photos, or text tiles when a post has no photo). */
function collage(g: G, x: number, y: number, w: number, h: number, items: PageItem[], tiles: (CanvasImageSource | null)[], bg: Bg) {
  const p = PAL[bg]; const gap = 20; const cw = (w - gap) / 2; const n = Math.min(4, items.length);
  const TINT = [{ bg: BRAND_ORANGE, ink: "#ffffff", sub: "rgba(255,255,255,0.86)" }, { bg: "#161616", ink: "#ffffff", sub: "rgba(255,255,255,0.7)" }, { bg: p.chip, ink: p.ink, sub: p.sub }];
  const tile = (i: number, tx: number, ty: number, tw: number, th: number) => {
    const it = items[i], im = tiles[i] || null; const r = 36;
    if (im) {
      cover(g, im, tx, ty, tw, th, r);
      g.save(); rr(g, tx, ty, tw, th, r); g.clip(); const sc = g.createLinearGradient(0, ty + th * 0.5, 0, ty + th); sc.addColorStop(0, "rgba(0,0,0,0)"); sc.addColorStop(1, "rgba(0,0,0,0.72)"); g.fillStyle = sc; g.fillRect(tx, ty, tw, th);
      if (it.label) { const f = fit(g, it.label, (px) => "800 " + px + "px " + FONT, tw - 56, 100, 34, 24, 1.15); g.fillStyle = "#ffffff"; g.font = "800 " + f.px + "px " + FONT; const hh = f.lines.length * f.px * 1.15; f.lines.forEach((l, k) => g.fillText(l, tx + 28, ty + th - 28 - hh + f.px + k * f.px * 1.15 - 4)); }
      g.restore();
    } else {
      const c = TINT[i % 3]; g.fillStyle = c.bg; rr(g, tx, ty, tw, th, r); g.fill();
      const f = fit(g, it.label, (px) => "800 " + px + "px " + FONT, tw - 64, th - 150, 58, 30, 1.16);
      g.fillStyle = c.ink; g.font = "800 " + f.px + "px " + FONT; f.lines.forEach((l, k) => g.fillText(l, tx + 32, ty + 32 + f.px + k * f.px * 1.16));
      if (it.sub) { g.fillStyle = c.sub; g.font = "600 30px " + FONT; g.fillText(ellipsize(g, it.sub, tw - 64), tx + 32, ty + th - 32); }
    }
  };
  if (n === 0) return;
  if (n === 1) { tile(0, x, y, w, h); return; }
  if (n === 2) { tile(0, x, y, cw, h); tile(1, x + cw + gap, y, cw, h); return; }
  if (n === 3) { tile(0, x, y, cw, h); const hh = (h - gap) / 2; tile(1, x + cw + gap, y, cw, hh); tile(2, x + cw + gap, y + hh + gap, cw, hh); return; }
  const a = (h - gap) * 0.6, b = (h - gap) - a, c2 = (h - gap) * 0.42, d = (h - gap) - c2;
  tile(0, x, y, cw, a); tile(2, x, y + a + gap, cw, b); tile(1, x + cw + gap, y, cw, c2); tile(3, x + cw + gap, y + c2 + gap, cw, d);
}
function pageCard(g: G, W: number, H: number, t: Extract<ShareTarget, { kind: "page" }>, bg: Bg, imgs: Imgs, isStory: boolean, kicker: string) {
  const p = PAL[bg]; const pad = 72; const tiles = imgs.tiles || [];
  if (isStory) {
    const wh = 84; wordmark(g, (W - wordmarkW(wh)) / 2, 150, wh, p.ink);
    g.textAlign = "center"; g.fillStyle = p.ink; g.font = "800 76px " + FONT; g.fillText(ellipsize(g, t.title, W - 144), W / 2, 372);
    g.fillStyle = p.sub; g.font = "600 40px " + FONT; g.fillText(ellipsize(g, t.tagline, W - 144), W / 2, 436); g.textAlign = "left";
    collage(g, pad, 490, W - pad * 2, 1080, t.items, tiles, bg);
    g.fillStyle = p.ink; g.textAlign = "center"; g.font = "800 62px " + FONT; g.fillText(kicker, W / 2, 1668, W - 144);
    g.fillStyle = p.sub; g.font = "600 38px " + FONT; g.fillText(ellipsize(g, linkText(t.url), W - 144), W / 2, 1738); g.textAlign = "left";
  } else {
    g.fillStyle = p.ink; g.font = "800 80px " + FONT; g.fillText(ellipsize(g, t.title, W - pad * 2), pad, pad + 72);
    g.fillStyle = p.sub; g.font = "600 40px " + FONT; g.fillText(ellipsize(g, t.tagline, W - pad * 2), pad, pad + 130);
    collage(g, pad, pad + 176, W - pad * 2, H - 216 - (pad + 176), t.items, tiles, bg);
    footer(g, W, H, 64, p, kicker, t.url);
  }
}

export function drawCard(t: CardTarget, variant: Variant, bg: Bg, imgs: Imgs): HTMLCanvasElement {
  const { w: W, h: H } = sizeOf(variant);
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!; g.textBaseline = "alphabetic";
  const p = PAL[bg];
  paintBg(g, W, H, bg, imgs);
  const kicker = kickerOf(t);
  if (t.kind === "page") { pageCard(g, W, H, t, bg, imgs, variant === "story", kicker); return c; }
  if (variant === "story") {
    if (imgs.photo && (t.kind === "event" || t.kind === "place" || t.kind === "line")) { imageLed(g, W, H, t, bg, imgs.photo, imgs.avatar, kicker, true); return c; }
    story(g, W, H, t, bg, imgs, kicker); return c;
  }
  const pad = 84;
  const ledOk = imgs.photo && (t.kind === "event" || t.kind === "place" || (t.kind === "line" && variant === "photo"));
  if (ledOk) { imageLed(g, W, H, t, bg, imgs.photo!, imgs.avatar, kicker, false); return c; }
  if (t.kind === "line") {
    const r = 52;
    if (variant === "photo" && imgs.photo) {
      const ph = 700; cover(g, imgs.photo, pad, pad, W - pad * 2, ph, 44);
      const ay = pad + ph + 44; authorRow(g, pad, ay, 42, t.name, t.handle, imgs.avatar, p, W - pad * 2);
      const top = ay + 84 + 28, bottom = H - pad - 150;
      if (t.body.trim()) { const f = fit(g, t.body.trim(), (px) => "700 " + px + "px " + FONT, W - pad * 2, bottom - top, 52, 38, 1.25); g.fillStyle = p.ink; g.font = "700 " + f.px + "px " + FONT; f.lines.forEach((l, i) => g.fillText(l, pad, top + f.px + i * f.px * 1.25)); }
    } else {
      authorRow(g, pad, pad, r, t.name, t.handle, imgs.avatar, p, W - pad * 2);
      const top = pad + r * 2 + 70, bottom = H - pad - 190;
      const f = fit(g, t.body.trim(), (px) => "700 " + px + "px " + FONT, W - pad * 2, bottom - top, 104, 44, 1.2);
      g.fillStyle = p.ink; g.font = "700 " + f.px + "px " + FONT; f.lines.forEach((l, i) => g.fillText(l, pad, top + f.px + i * f.px * 1.2));
    }
  } else if (t.kind === "profile") {
    const R = 150; avatar(g, imgs.avatar, t.name, W / 2, pad + 40 + R, R, p.chip, p.ink);
    g.textAlign = "center"; let y = pad + 40 + R * 2 + 100;
    const nf = fit(g, t.name, (px) => "800 " + px + "px " + FONT, W - pad * 2, 200, 86, 52, 1.1); g.fillStyle = p.ink; g.font = "800 " + nf.px + "px " + FONT; g.fillText(nf.lines[0], W / 2, y);
    y += 62; g.fillStyle = p.sub; g.font = "600 44px " + FONT; g.fillText("@" + t.handle, W / 2, y);
    if (t.bio && t.bio.trim()) { const bf = fit(g, t.bio.trim(), (px) => "500 " + px + "px " + FONT, W - pad * 2 - 40, 270, 46, 34, 1.3); g.fillStyle = p.ink; g.font = "500 " + bf.px + "px " + FONT; bf.lines.forEach((l, i) => g.fillText(l, W / 2, y + 90 + i * bf.px * 1.3)); }
    g.textAlign = "left";
  } else {
    let y = pad;
    if (imgs.photo) { cover(g, imgs.photo, pad, pad, W - pad * 2, 600, 44); y = pad + 600 + 70; } else { y = pad + 150; }
    const f = fit(g, t.title, (px) => "800 " + px + "px " + FONT, W - pad * 2, imgs.photo ? 300 : 480, imgs.photo ? 80 : 120, 46, 1.14); g.fillStyle = p.ink; g.font = "800 " + f.px + "px " + FONT; f.lines.forEach((l, i) => g.fillText(l, pad, y + f.px + i * f.px * 1.14));
    y += f.lines.length * f.px * 1.14 + 40; g.fillStyle = p.sub; g.font = "600 40px " + FONT;
    if (t.when) { g.fillText(ellipsize(g, t.when, W - pad * 2), pad, y + 20); y += 56; }
    if (t.where) g.fillText(ellipsize(g, t.where, W - pad * 2), pad, y + 20);
  }
  footer(g, W, H, pad, p, kicker, t.url);
  return c;
}

function story(g: G, W: number, H: number, t: CardTarget, bg: Bg, imgs: Imgs, kicker: string) {
  const p = PAL[bg];
  const wh = 84; wordmark(g, (W - wordmarkW(wh)) / 2, 150, wh, p.ink);
  const x = 72, cw = W - 144, pad = 56;
  let ch = 0; const parts: Array<{ h: number; draw: (y: number) => void }> = [];
  const add = (h: number, draw: (y: number) => void) => { parts.push({ h, draw }); ch += h; };
  const ink = p.cardInk, sub = p.cardSub;
  if (t.kind === "line") {
    add(104, (y) => authorRow(g, x + pad, y, 52, t.name, t.handle, imgs.avatar, { ink, sub, chip: PAL.white.chip }, cw - pad * 2));
    if (t.body.trim()) { const f = fit(g, t.body.trim(), (px) => "700 " + px + "px " + FONT, cw - pad * 2, imgs.photo ? 330 : 640, imgs.photo ? 60 : 78, 40, 1.22); add(f.lines.length * f.px * 1.22 + 36, (y) => { g.fillStyle = ink; g.font = "700 " + f.px + "px " + FONT; f.lines.forEach((l, i) => g.fillText(l, x + pad, y + 36 + f.px + i * f.px * 1.22 - 10)); }); }
    if (imgs.photo) add(560 + 36, (y) => cover(g, imgs.photo!, x + pad, y + 36, cw - pad * 2, 560, 36));
  } else if (t.kind === "profile") {
    add(300, (y) => avatar(g, imgs.avatar, t.name, W / 2, y + 150, 130, PAL.white.chip, ink));
    const nf = fit(g, t.name, (px) => "800 " + px + "px " + FONT, cw - pad * 2, 200, 78, 48, 1.1);
    add(150, (y) => { g.textAlign = "center"; g.fillStyle = ink; g.font = "800 " + nf.px + "px " + FONT; g.fillText(nf.lines[0], W / 2, y + 20); g.fillStyle = sub; g.font = "600 42px " + FONT; g.fillText("@" + t.handle, W / 2, y + 84); g.textAlign = "left"; });
    if (t.bio && t.bio.trim()) { const bf = fit(g, t.bio.trim(), (px) => "500 " + px + "px " + FONT, cw - pad * 2, 260, 44, 32, 1.3); add(bf.lines.length * bf.px * 1.3 + 20, (y) => { g.textAlign = "center"; g.fillStyle = ink; g.font = "500 " + bf.px + "px " + FONT; bf.lines.forEach((l, i) => g.fillText(l, W / 2, y + bf.px + i * bf.px * 1.3)); g.textAlign = "left"; }); }
  } else if (t.kind === "event" || t.kind === "place") {
    if (imgs.photo) add(520 + 30, (y) => cover(g, imgs.photo!, x + pad, y, cw - pad * 2, 520, 36));
    const f = fit(g, t.title, (px) => "800 " + px + "px " + FONT, cw - pad * 2, 330, 68, 42, 1.14);
    add(f.lines.length * f.px * 1.14 + 20, (y) => { g.fillStyle = ink; g.font = "800 " + f.px + "px " + FONT; f.lines.forEach((l, i) => g.fillText(l, x + pad, y + f.px + i * f.px * 1.14 - 6)); });
    add(130, (y) => { g.fillStyle = sub; g.font = "600 38px " + FONT; if (t.when) g.fillText(ellipsize(g, t.when, cw - pad * 2), x + pad, y + 40); if (t.where) g.fillText(ellipsize(g, t.where, cw - pad * 2), x + pad, y + 96); });
  }
  const totalH = ch + pad * 2;
  const top = Math.max(300, Math.round((300 + 1500 - totalH) / 2));
  g.fillStyle = p.card; rr(g, x, top, cw, totalH, 56); g.fill();
  let y = top + pad; for (const part of parts) { part.draw(y); y += part.h; }
  g.fillStyle = p.ink; g.textAlign = "center"; g.font = "800 62px " + FONT; g.fillText(kicker, W / 2, 1668, W - 144);
  g.fillStyle = p.sub; g.font = "600 38px " + FONT; g.fillText(ellipsize(g, linkText(t.url), W - 144), W / 2, 1738); g.textAlign = "left";
}
