/* Dine/Wine brand logos (Jesse, Dec 16 2026, evening): brand accounts such as primevideo keep the filleted
   (rounded) square they had before, not the circle. Logos saved as a coloured disc on a white square show white corners inside that
   square; those corners are painted with the logo's own background colour, sampled from the ring just inside the white.
   Pure pixel logic lives here so it can be tested; the DOM wrapper is fillLogoCorners. */

export const isBrandAvatar = (src: string | null | undefined) => Boolean(src && /\/wine-example\/avatar\/ch-/.test(src));

const isWhite = (d: Uint8ClampedArray | number[], i: number) => d[i] >= 232 && d[i + 1] >= 232 && d[i + 2] >= 232;

/** Returns true when the white padding was replaced. Works in place on RGBA data. */
export function fillWhitePadding(d: Uint8ClampedArray, w: number, h: number): boolean {
  const n = w * h;
  const region = new Uint8Array(n); const queue: number[] = [];
  const push = (x: number, y: number) => { const p = y * w + x; if (!region[p] && isWhite(d, p * 4)) { region[p] = 1; queue.push(p); } };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  for (let qi = 0; qi < queue.length; qi++) {
    const p = queue[qi], x = p % w, y = (p - x) / w;
    if (x > 0) push(x - 1, y); if (x < w - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < h - 1) push(x, y + 1);
  }
  const frac = queue.length / n;
  const corners = [0, w - 1, (h - 1) * w, n - 1].filter((p) => isWhite(d, p * 4)).length;
  // White corners around a disc: all four corners white, and the white is padding (not a white logo background, which is most of the image).
  if (corners < 4 || frac < 0.05 || frac > 0.45) return false;
  // Ring 3-5 px in from the white region: the logo's own background colour.
  const dist = new Int16Array(n).fill(-1); const q2: number[] = [];
  for (const p of queue) { dist[p] = 0; q2.push(p); }
  const samples: number[][] = [];
  for (let qi = 0; qi < q2.length; qi++) {
    const p = q2[qi]; if (dist[p] >= 5) continue;
    const x = p % w, y = (p - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const np = ny * w + nx; if (dist[np] !== -1) continue;
      dist[np] = dist[p] + 1; q2.push(np);
      if (dist[np] >= 3 && !isWhite(d, np * 4)) samples.push([d[np * 4], d[np * 4 + 1], d[np * 4 + 2]]);
    }
  }
  if (samples.length < 20) return false;
  const bins = new Map<string, number[]>();
  for (const c of samples) { const k = (c[0] >> 4) + "," + (c[1] >> 4) + "," + (c[2] >> 4); const b = bins.get(k) || [0, 0, 0, 0]; b[0]++; b[1] += c[0]; b[2] += c[1]; b[3] += c[2]; bins.set(k, b); }
  let best: number[] = [0, 0, 0, 0]; for (const b of bins.values()) if (b[0] > best[0]) best = b;
  // A gradient disc (Disney on Broadway) has no single background colour; it is still a disc on white corners, and the
  // seam removal below continues its own colours outward instead of painting one colour.
  const flatColour = best[0] / samples.length >= 0.4;
  const col = [Math.round(best[1] / best[0]), Math.round(best[2] / best[0]), Math.round(best[3] / best[0])];
  if (Math.min(...col) >= 232) return false;
  for (const p of queue) { d[p * 4] = col[0]; d[p * 4 + 1] = col[1]; d[p * 4 + 2] = col[2]; d[p * 4 + 3] = 255; }
  // Seam removal (Jesse, Dec 16 2026, 8:25 PM: "It should feel as one"). The old circle edge is a 2-3 px anti-aliased
  // transition between the white corners and the disc, and a 1 px rim pass left a faint ring. Everything from 5 px inside the
  // circle edge outward is repainted, so no transition pixel survives. The disc edge radius is the median distance of the
  // boundary pixels of the white padding from the image centre.
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const radii: number[] = [];
  for (const p of queue) {
    const x = p % w, y = (p - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (!region[ny * w + nx]) radii.push(Math.hypot(nx - cx, ny - cy));
    }
  }
  if (radii.length) {
    radii.sort((m, n) => m - n);
    const R = radii[radii.length >> 1];
    const inner = R - 5;
    const at = (x: number, y: number) => (Math.round(y) * w + Math.round(x)) * 4;
    // Is the disc background one flat colour (Prime) or a gradient (Disney on Broadway)?
    let near = 0, tot = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = Math.hypot(x - cx, y - cy); if (r < inner - 3 || r >= inner) continue;
      const i = (y * w + x) * 4; tot++;
      if (Math.max(Math.abs(d[i] - col[0]), Math.abs(d[i + 1] - col[1]), Math.abs(d[i + 2] - col[2])) <= 24) near++;
    }
    const flat = flatColour && tot > 0 && near / tot >= 0.7;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = Math.hypot(x - cx, y - cy);
      const i = (y * w + x) * 4;
      if (flat) {
        // Flat disc: the outer band becomes the exact fill colour, and background pixels just inside it are snapped to the
        // same colour so the boundary difference is 0. Logo artwork (far from the fill colour) is left alone.
        if (r >= inner) { d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255; }
        else if (r >= inner - 4 && Math.max(Math.abs(d[i] - col[0]), Math.abs(d[i + 1] - col[1]), Math.abs(d[i + 2] - col[2])) <= 32) { d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; }
      } else if (r >= inner && r > 0) {
        // Gradient disc: continue the disc outward by copying the pixel on the same ray just inside the band.
        const k = (inner - 1) / r;
        const sx = Math.min(w - 1, Math.max(0, cx + (x - cx) * k)), sy = Math.min(h - 1, Math.max(0, cy + (y - cy) * k));
        // Bilinear sample so neighbouring rays don't repeat the same source pixel (that left streaks in the corners).
        const x0 = Math.floor(sx), y0 = Math.floor(sy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1);
        const fx = sx - x0, fy = sy - y0;
        for (let c = 0; c < 3; c++) {
          const v = d[(y0 * w + x0) * 4 + c] * (1 - fx) * (1 - fy) + d[(y0 * w + x1) * 4 + c] * fx * (1 - fy) + d[(y1 * w + x0) * 4 + c] * (1 - fx) * fy + d[(y1 * w + x1) * 4 + c] * fx * fy;
          d[i + c] = Math.round(v);
        }
        d[i + 3] = 255;
      }
    }
  }
  return true;
}

const cache = new Map<string, Promise<string | null>>();
/** Same-origin logo -> data URL with white padding filled, or null when nothing should change. */
export function filledLogoUrl(src: string): Promise<string | null> {
  let hit = cache.get(src); if (hit) return hit;
  hit = new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
        const g = c.getContext("2d"); if (!g) return resolve(null);
        g.drawImage(img, 0, 0);
        const id = g.getImageData(0, 0, c.width, c.height);
        resolve(fillWhitePadding(id.data, c.width, c.height) ? (g.putImageData(id, 0, 0), c.toDataURL("image/png")) : null);
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
  cache.set(src, hit); return hit;
}
