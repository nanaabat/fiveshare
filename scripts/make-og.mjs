// Share image for link previews (og:image / twitter:image): public/og.png, 1200x630.
// Lowercase five wordmark on the app's light background, with the tagline. Run: node scripts/make-og.mjs
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const src = fs.readFileSync(path.join(root, "src/fs/wordmark-path.ts"), "utf8");
const W = Number(/WORDMARK_W = ([\d.]+)/.exec(src)[1]);
const D = /WORDMARK_D = "([^"]+)"/.exec(src)[1];
const ink = "#1d1d1f", muted = "#6e6e73", bg = "#f5f5f7";
const markH = 168, scale = markH / 100, markW = W * scale, x0 = 96, y0 = 150;
const drop = "M12 3.2c0 0 6.4 7.1 6.4 11.2A6.4 6.4 0 0 1 12 20.8 6.4 6.4 0 0 1 5.6 14.4C5.6 10.3 12 3.2 12 3.2Z";
const pills = [["Dine", 0], ["Line", 1], ["Wine", 0], ["Pine", 0]];
let px = x0; const pillY = 470;
const pillSvg = pills.map(([t, on]) => { const w = 34 + t.length * 17; const s = '<rect x="' + px + '" y="' + pillY + '" width="' + w + '" height="52" rx="26" fill="' + (on ? ink : "#fff") + '"' + (on ? "" : ' stroke="#dcdce0" stroke-width="2"') + '/><text x="' + (px + w / 2) + '" y="' + (pillY + 34) + '" font-family="Inter" font-weight="600" font-size="24" fill="' + (on ? "#fff" : ink) + '" text-anchor="middle">' + t + "</text>"; px += w + 12; return s; }).join("");
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">' +
  '<rect width="1200" height="630" fill="' + bg + '"/>' +
  // soft drop motif on the right, monochrome like the app
  '<circle cx="1020" cy="315" r="160" fill="#fff"/><circle cx="1020" cy="315" r="160" fill="none" stroke="#e6e6ea" stroke-width="2"/>' +
  '<g transform="translate(948 243) scale(6)"><path d="' + drop + '" fill="' + ink + '"/></g>' +
  '<g transform="translate(' + x0 + " " + y0 + ") scale(" + scale + ')"><path d="' + D + '" fill="' + ink + '"/></g>' +
  '<text x="' + (x0 + 2) + '" y="392" font-family="Inter" font-weight="650" font-size="46" letter-spacing="-0.6" fill="' + ink + '">what’s happening, near you</text>' +
  '<text x="' + (x0 + 2) + '" y="440" font-family="Inter" font-weight="500" font-size="25" fill="' + muted + '">Campus events, the Line and Rooms across the East Coast</text>' +
  pillSvg + "</svg>";
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(path.join(root, "public/og.png"));
console.log("public/og.png", Math.round(markW) + "px wordmark");
