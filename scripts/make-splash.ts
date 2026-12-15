// Builds the iOS Home Screen launch images (apple-touch-startup-image) into public/splash/, plus the small grain tile the in-app intro tiles.
// Run: npx tsx scripts/make-splash.ts   (npm run build / dev and scripts/export-static.mjs call it first)
// Variants: five-<w>x<h>[-l].png in red (default, #E50914); the orange preview renders with --orange into public/splash/orange/. Seeded grain, so output is reproducible.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { SPLASH_BG, SPLASH_GRAIN_STD, splashSvg, type SplashColor } from "../src/fs/splash-art";
import devicesJson from "../src/fs/splash-devices.json";

const root = process.cwd();
const outDir = path.join(root, "public", "splash");
const args = process.argv.slice(2);
const only = args.find((a) => a.startsWith("--only="))?.slice(7); // e.g. --only=1179x2556
const wantOrange = args.includes("--orange");

function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function gauss(r: () => number) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }

/** Film grain: gaussian noise on a coarse grid, bilinearly spread over cells of about 0.3% of the width (the reference's grain size), then rescaled to the reference's std. Seamless if wrap is true. */
function grain(w: number, h: number, cell: number, seed: number, wrap = false): Float32Array {
  const gw = Math.ceil(w / cell) + (wrap ? 0 : 1), gh = Math.ceil(h / cell) + (wrap ? 0 : 1);
  const r = rng(seed); const g = new Float32Array(gw * gh); for (let i = 0; i < g.length; i++) g[i] = gauss(r);
  const out = new Float32Array(w * h);
  const at = (x: number, y: number) => g[(wrap ? y % gh : Math.min(y, gh - 1)) * gw + (wrap ? x % gw : Math.min(x, gw - 1))];
  for (let y = 0; y < h; y++) { const fy = y / cell, y0 = Math.floor(fy), ty = fy - y0;
    for (let x = 0; x < w; x++) { const fx = x / cell, x0 = Math.floor(fx), tx = fx - x0;
      out[y * w + x] = (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty; } }
  let s = 0; for (const v of out) s += v * v; const k = SPLASH_GRAIN_STD / Math.sqrt(s / out.length);
  for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}

const bgLevel = parseInt(SPLASH_BG.slice(1, 3), 16);

async function render(w: number, h: number, color: SplashColor, file: string) {
  const logo = await sharp(Buffer.from(splashSvg(w, h, color)), { density: 72 }).ensureAlpha().raw().toBuffer(); // RGBA, transparent background
  const n = grain(w, h, Math.max(2, Math.round(w * 0.0027)), w * 7919 + h);
  const rgb = Buffer.alloc(w * h * 3);
  for (let i = 0, p = 0; i < w * h; i++, p += 3) {
    const a = logo[i * 4 + 3] / 255;
    const nz = n[i] * (1 - 0.55 * a); // grain shows through the glow, a little less on the bright core
    for (let c = 0; c < 3; c++) { const v = bgLevel * (1 - a) + logo[i * 4 + c] * a + nz; rgb[p + c] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }
  }
  await sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).png({ compressionLevel: 9, palette: true, colours: 64, dither: 0 }).toFile(file);
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  // 192px seamless grain tile (grey, mean = background, std = reference) for the in-app overlay
  { const T = 192, n = grain(T, T, 2, 4242, true); const g = Buffer.alloc(T * T); for (let i = 0; i < g.length; i++) g[i] = Math.max(0, Math.min(255, Math.round(bgLevel + n[i])));
    await sharp(g, { raw: { width: T, height: T, channels: 1 } }).png({ compressionLevel: 9, palette: true, colours: 48, dither: 0 }).toFile(path.join(outDir, "grain.png")); }
  const sizes = new Map<string, [number, number]>();
  for (const d of devicesJson.devices) { const pw = d.w * d.dpr, ph = d.h * d.dpr; sizes.set(pw + "x" + ph, [pw, ph]); sizes.set(ph + "x" + pw + "-l", [ph, pw]); }
  const colors: SplashColor[] = wantOrange ? ["orange"] : ["red"];
  let n = 0, bytes = 0;
  for (const color of colors) {
    const dir = color === "red" ? outDir : path.join(outDir, color); fs.mkdirSync(dir, { recursive: true });
    for (const [key, [w, h]] of sizes) {
      if (only && key !== only) continue;
      const f = path.join(dir, "five-" + key + ".png"); await render(w, h, color, f); n++; bytes += fs.statSync(f).size;
    }
  }
  console.log("splash: " + n + " images, " + (bytes / 1048576).toFixed(1) + " MB -> " + path.relative(root, outDir));
}
main().catch((e) => { console.error(e); process.exit(1); });
