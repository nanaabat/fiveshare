/**
 * five Wrapped slides, drawn on a 1080x1920 canvas (the Story size). The viewer shows these exact PNGs and the share sheet sends them,
 * so what you tap through is what lands in Stories. Flat colour blocks and big type only: no blur, no gradients, no shadows.
 * Every slide carries the lowercase five wordmark and the link as text.
 * Safe zones: the top ~170px sit under the viewer's progress bars, the bottom ~150px hold the wordmark and link.
 */
import { avatar, cardFont, cover, ellipsize, fit, linkText, rr, wordmark, wordmarkW } from "./share-card";
import { C, MONTHS, plural, type Slide } from "./wrapped-model";

export const WRAPPED_W = 1080, WRAPPED_H = 1920;
const W = WRAPPED_W, H = WRAPPED_H, M = 84, CW = W - M * 2;
type G = CanvasRenderingContext2D;
type Align = "left" | "center" | "right";
const F = (weight: number, px: number) => weight + " " + Math.round(px) + "px " + cardFont();

function text(g: G, s: string, x: number, y: number, weight: number, px: number, color: string, align: Align = "left", maxW?: number) {
  g.font = F(weight, px); g.fillStyle = color; g.textAlign = align; g.fillText(maxW ? ellipsize(g, s, maxW) : s, x, y); g.textAlign = "left";
}
/** Largest size (down from max) at which s fits maxW. */
function sizeFor(g: G, s: string, maxW: number, max: number, weight = 900, min = 40) { let px = max; for (; px > min; px -= 6) { g.font = F(weight, px); if (g.measureText(s).width <= maxW) break; } return px; }
function pill(g: G, x: number, y: number, label: string, bg: string, fg: string, px = 44, align: Align = "left") {
  g.font = F(800, px); const w = g.measureText(label).width + px * 1.3, h = px * 1.9; const x0 = align === "center" ? x - w / 2 : align === "right" ? x - w : x;
  g.fillStyle = bg; rr(g, x0, y, w, h, h / 2); g.fill(); text(g, label, x0 + w / 2, y + h / 2 + px * 0.35, 800, px, fg, "center"); return w;
}
function circle(g: G, cx: number, cy: number, r: number, color: string) { g.fillStyle = color; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); }
function footer(g: G, s: Slide, url: string) {
  const wh = 76; wordmark(g, M, 1744, wh, s.theme.ink);
  text(g, linkText(url), W - M, 1812, 700, 40, s.theme.sub, "right", W - M * 2 - wordmarkW(wh) - 30);
}
/** big number with unit below, left aligned; returns the next free baseline */
function stat(g: G, s: Slide, pre: string | null, n: number | string, post: string, y: number, maxNum: number, numColor: string) {
  const str = String(n);
  if (pre) { text(g, pre, M, y, 800, 76, s.theme.ink); y += 40; }
  const px = sizeFor(g, str, CW, maxNum); y += px * 0.78; text(g, str, M - 8, y, 900, px, numColor);
  y += 104; text(g, post, M, y, 800, 92, s.theme.ink, "left", CW); return y;
}

export function drawWrappedSlide(s: Slide, url: string, extra: (CanvasImageSource | null)[] = []): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!; g.textBaseline = "alphabetic";
  g.fillStyle = s.theme.bg; g.fillRect(0, 0, W, H);
  const t = s.theme;
  switch (s.kind) {
    case "intro": {
      circle(g, W - 60, 300, 440, t.shape); circle(g, 40, 1420, 330, t.shape);
      circle(g, W / 2, 560, 214, C.white); avatar(g, extra[0] ?? null, s.name, W / 2, 560, 196, "#FFE1D0", C.ink);
      text(g, s.name, W / 2, 900, 800, sizeFor(g, s.name, CW, 84, 800), t.ink, "center", CW);
      if (s.handle) text(g, "@" + s.handle, W / 2, 972, 700, 48, t.sub, "center", CW);
      text(g, "your", M, 1190, 800, 120, t.ink);
      const px = sizeFor(g, String(s.year), CW, 480); text(g, String(s.year), M - 12, 1190 + px * 0.74, 900, px, C.white);
      text(g, "on five", M, 1190 + px * 0.74 + 150, 800, 120, t.ink);
      break;
    }
    case "lines": {
      circle(g, W - 40, 260, 470, t.shape);
      let y = stat(g, s, "you posted", s.count, plural(s.count, "line"), 330, 520, t.accent);
      if (s.pace) { y += 100; text(g, s.pace, M, y, 700, 58, t.sub, "left", CW); }
      y += 90; let x = M;
      if (s.photos > 0) x += pill(g, x, y, s.photos + " with " + plural(s.photos, "photo"), t.shape, t.ink) + 20;
      if (s.loves > 0) pill(g, x, y, s.loves + " " + plural(s.loves, "love"), t.accent, C.ink);
      for (let i = 0; i < 5; i++) circle(g, M + 60 + i * 150, 1560, 56, i % 2 ? t.accent : t.shape);
      break;
    }
    case "topline": {
      text(g, "your top line", M, 270, 900, 84, t.ink);
      const pad = 56, cx = M, cw = CW, inner = cw - pad * 2; let ch = pad;
      const parts: { h: number; draw: (y: number) => void }[] = [];
      const add = (h: number, draw: (y: number) => void) => { parts.push({ h, draw }); ch += h; };
      add(112, (y) => { avatar(g, extra[0] ?? null, s.name, cx + pad + 48, y + 48, 48, "#EFEFEC", C.ink); text(g, s.name, cx + pad + 120, y + (s.handle ? 44 : 62), 800, 42, C.ink, "left", inner - 120); if (s.handle) text(g, "@" + s.handle, cx + pad + 120, y + 88, 600, 34, "rgba(22,22,22,0.56)", "left", inner - 120); });
      const img = extra[1] ?? null;
      if (s.body.trim()) { const f = fit(g, s.body.trim(), (px) => F(700, px), inner, img ? 300 : 700, img ? 64 : 92, 38, 1.22); add(f.lines.length * f.px * 1.22 + 36, (y) => { g.font = F(700, f.px); g.fillStyle = C.ink; f.lines.forEach((l, i) => g.fillText(l, cx + pad, y + 28 + f.px + i * f.px * 1.22 - 8)); }); }
      if (img) add(620 + 20, (y) => cover(g, img, cx + pad, y + 20, inner, 620, 36));
      ch += pad;
      const top = Math.max(350, Math.round((350 + 1480 - (ch + 170)) / 2));
      g.fillStyle = C.white; rr(g, cx, top, cw, ch, 56); g.fill();
      let y = top + pad; for (const p of parts) { p.draw(y); y += p.h; }
      let px = M; const py = top + ch + 56;
      px += pill(g, px, py, s.seals + " " + plural(s.seals, "seal"), C.ink, C.white, 46) + 18;
      pill(g, px, py, s.loves + " " + plural(s.loves, "love"), t.accent, C.white, 46);
      break;
    }
    case "seals": {
      circle(g, 80, 1500, 360, t.shape); circle(g, W - 60, 420, 300, t.shape);
      const both = s.given > 0 && s.received > 0;
      if (s.given > 0) {
        const y = stat(g, s, "you sealed", s.given, plural(s.given, "line") + (both ? "" : " from others"), both ? 300 : 460, both ? 330 : 500, C.white);
        if (both) text(g, "from other people", M, y + 70, 700, 50, t.sub);
        if (both) { const y2 = stat(g, s, "and got", s.received, plural(s.received, "seal") + " back", 1040, 330, C.white); void y2; }
      } else stat(g, s, "you got", s.received, plural(s.received, "seal") + " on your lines", 460, 500, C.white);
      break;
    }
    case "chains": {
      const lw = 250, lh = 150;
      for (let i = 0; i < 4; i++) { g.lineWidth = 26; g.strokeStyle = i % 2 ? C.white : C.ink; rr(g, M + i * 190, 260, lw, lh, 75); g.stroke(); }
      const y = stat(g, s, "you joined", s.joined, plural(s.joined, "chain"), 560, 480, C.white);
      if (s.biggest > 1) pill(g, M, y + 80, "the biggest has " + s.biggest + " people", C.ink, C.white, 48);
      circle(g, W - 80, 1500, 300, t.shape);
      break;
    }
    case "tapins": {
      text(g, "you tapped in to", M, 290, 800, 76, t.ink);
      const px = sizeFor(g, String(s.count), 600, 340); text(g, String(s.count), M - 8, 290 + 30 + px * 0.78, 900, px, t.accent);
      let y = 290 + 30 + px * 0.78 + 100; text(g, plural(s.count, "event"), M, y, 800, 92, t.ink);
      if (s.past > 0) { y += 80; text(g, s.past + (s.past === 1 ? " has" : " have") + " already happened", M, y, 700, 50, t.sub, "left", CW); }
      const top = y + 90, bot = 1650, gap = 24, n = s.tiles.length;
      const cells: { x: number; y: number; w: number; h: number }[] = [];
      const colW = (CW - gap) / 2, rowH = (bot - top - gap) / 2;
      if (n === 1) cells.push({ x: M, y: top, w: CW, h: bot - top });
      else if (n === 2) { cells.push({ x: M, y: top, w: colW, h: bot - top }, { x: M + colW + gap, y: top, w: colW, h: bot - top }); }
      else if (n === 3) { cells.push({ x: M, y: top, w: colW, h: bot - top }, { x: M + colW + gap, y: top, w: colW, h: rowH }, { x: M + colW + gap, y: top + rowH + gap, w: colW, h: rowH }); }
      else for (let i = 0; i < n; i++) cells.push({ x: M + (i % 2) * (colW + gap), y: top + Math.floor(i / 2) * (rowH + gap), w: colW, h: rowH });
      const cols = [C.orange, C.blue, C.pink, C.green];
      s.tiles.forEach((tile, i) => {
        const b = cells[i]; const im = extra[i] ?? null;
        if (im) { cover(g, im, b.x, b.y, b.w, b.h, 40); g.save(); rr(g, b.x, b.y, b.w, b.h, 40); g.clip(); g.fillStyle = C.ink; g.fillRect(b.x, b.y + b.h - 104, b.w, 104); g.restore(); text(g, tile.title, b.x + 28, b.y + b.h - 40, 800, 36, C.white, "left", b.w - 56); }
        else { g.fillStyle = cols[i % 4]; rr(g, b.x, b.y, b.w, b.h, 40); g.fill(); const f = fit(g, tile.title, (p) => F(800, p), b.w - 64, b.h - 100, 64, 34, 1.15); g.font = F(800, f.px); g.fillStyle = i % 4 === 1 ? C.white : C.ink; f.lines.forEach((l, k) => g.fillText(l, b.x + 32, b.y + 32 + f.px + k * f.px * 1.15)); }
      });
      break;
    }
    case "spots": {
      circle(g, W - 20, 200, 330, t.shape);
      text(g, "your top spots", M, 300, 900, 100, t.ink, "left", CW);
      s.items.forEach((it, i) => {
        const y = 440 + i * 250;
        text(g, String(i + 1), M - 6, y + 190, 900, 210, i === 0 ? t.accent : C.white);
        const f = fit(g, it.name, (p) => F(800, p), CW - 210, 130, 78, 44, 1.1); g.font = F(800, f.px); g.fillStyle = t.ink; f.lines.forEach((l, k) => g.fillText(l, M + 200, y + 92 + k * f.px * 1.1));
        text(g, it.n + " " + plural(it.n, "time"), M + 200, y + 92 + f.lines.length * f.px * 1.1 + 14, 700, 44, t.sub);
      });
      break;
    }
    case "rhythm": {
      text(g, "you were on five most in", M, 290, 800, 64, t.ink);
      const px = sizeFor(g, s.month, CW, 250); text(g, s.month, M - 8, 290 + 40 + px * 0.76, 900, px, t.accent);
      const base = 1090, maxH = 380, bw = 63, gap = (CW - bw * 12) / 11, max = Math.max(...s.months, 1);
      s.months.forEach((v, i) => {
        const h = v > 0 ? Math.max(16, Math.round((v / max) * maxH)) : 8, x = M + i * (bw + gap);
        g.fillStyle = i === s.topIdx ? t.accent : C.ink; rr(g, x, base - h, bw, h, 16); g.fill();
        text(g, MONTHS[i][0], x + bw / 2, base + 62, 800, 40, i === s.topIdx ? t.accent : t.sub, "center");
      });
      let y = 1290;
      if (s.weekday) { text(g, "usually on", M, y, 700, 44, t.sub); text(g, s.weekday, M, y + 100, 900, sizeFor(g, s.weekday, 470, 96, 900), t.ink, "left", 470); }
      if (s.hour) { text(g, "around", W / 2 + 30, y, 700, 44, t.sub); text(g, s.hour, W / 2 + 30, y + 100, 900, 96, t.ink); }
      y += 200;
      if (s.busiest) pill(g, M, y, "busiest day: " + s.busiest, C.ink, C.white, 42);
      break;
    }
    case "people": {
      circle(g, 40, 1560, 320, t.shape);
      text(g, "your people", M, 300, 900, 100, t.ink);
      text(g, "the ones you sealed back and forth with", M, 372, 700, 42, t.sub, "left", CW);
      s.items.forEach((p, i) => {
        if (i === 0) {
          g.fillStyle = t.accent; rr(g, M, 450, CW, 330, 56); g.fill();
          avatar(g, extra[0] ?? null, p.name, M + 56 + 100, 450 + 165, 100, "#FFF", C.ink);
          text(g, p.name, M + 300, 450 + 150, 800, sizeFor(g, p.name, CW - 300 - 40, 72, 800, 40), C.ink, "left", CW - 340);
          if (p.handle) text(g, "@" + p.handle, M + 300, 450 + 206, 700, 42, "rgba(22,22,22,0.6)", "left", CW - 340);
          text(g, p.n + " " + plural(p.n, "seal"), M + 300, 450 + 268, 800, 44, C.ink);
        } else {
          const y = 830 + (i - 1) * 200;
          avatar(g, extra[i] ?? null, p.name, M + 64, y + 80, 64, "#FFF", C.ink);
          text(g, p.name, M + 164, y + 76, 800, 54, t.ink, "left", CW - 164 - 150);
          if (p.handle) text(g, "@" + p.handle, M + 164, y + 128, 600, 38, t.sub, "left", CW - 164 - 150);
          text(g, String(p.n), W - M, y + 112, 900, 96, t.accent, "right");
        }
      });
      break;
    }
    case "followers": {
      circle(g, W - 20, 1420, 420, t.shape); circle(g, 20, 330, 240, t.shape);
      const str = "+" + s.gained; const px = sizeFor(g, str, CW, 540);
      text(g, "this year", M, 390, 800, 76, t.ink);
      text(g, str, M - 10, 390 + 40 + px * 0.78, 900, px, t.accent);
      const y = 390 + 40 + px * 0.78 + 110; text(g, plural(s.gained, "person followed", "people followed"), M, y, 800, 84, t.ink, "left", CW); text(g, "you", M, y + 96, 800, 84, t.ink);
      pill(g, M, y + 190, s.total + " " + plural(s.total, "follower") + " in all", C.ink, C.white, 48);
      break;
    }
    case "summary": {
      circle(g, W - 20, 120, 300, t.shape);
      text(g, "your five", M, 330, 900, 156, t.ink); text(g, "of " + s.year, M, 330 + 156, 900, 156, C.white);
      const lists: [string, string[]][] = []; if (s.spots.length) lists.push(["top spots", s.spots]); if (s.people.length) lists.push(["top people", s.people]);
      let y = 600;
      if (lists.length) {
        const rows = Math.max(...lists.map((l) => l[1].length)), ch = 130 + rows * 86 + 20;
        g.fillStyle = C.white; rr(g, M, y, CW, ch, 56); g.fill();
        const inner = CW - 112, gapC = 30, ws = lists.length === 2 ? [(inner - gapC) * 0.6, (inner - gapC) * 0.4] : [inner]; // spots have long names, people are @handles
        lists.forEach(([title, items], k) => {
          const colW = ws[k], x = M + 56 + (k ? ws[0] + gapC : 0);
          text(g, title, x, y + 90, 800, 38, "rgba(22,22,22,0.5)");
          items.forEach((it, i) => { text(g, String(i + 1), x, y + 168 + i * 86, 900, 44, C.orange); text(g, it, x + 52, y + 168 + i * 86, 800, 44, C.ink, "left", colW - 52); });
        });
        y += ch + 56;
      }
      const big = lists.length === 0, cols = big ? 2 : 3, cell = CW / cols, stats = s.stats.slice(0, 6), rowH = big ? 330 : 190, numMax = big ? 230 : 110, top0 = big ? 700 : y;
      stats.forEach((st, i) => { const x = M + (i % cols) * cell, yy = top0 + Math.floor(i / cols) * rowH; text(g, String(st.n), x, yy + numMax * 0.85, 900, sizeFor(g, String(st.n), cell - 24, numMax, 900), C.ink); text(g, st.label, x, yy + numMax * 0.85 + (big ? 64 : 50), 700, big ? 48 : 36, C.white, "left", cell - 20); });
      break;
    }
  }
  footer(g, s, url);
  return c;
}
