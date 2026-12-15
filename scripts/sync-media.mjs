// Puts every event photo the feed points at into the Pages upload: <out>/media/fs/{p,h}/<key>.jpg.
// Event photos are baked by scripts/bake-feed.ts into public/media/fs, which is gitignored, so a deploy built from a
// clean worktree has none of them. This copies them from a local cache and fetches any missing one from the origins
// given (earlier deployments of this same site), then fails if the feed still points at a photo the upload lacks.
// Usage: node scripts/sync-media.mjs <outDir> <feed.json> <cacheDir> [origin ...]
import fs from "node:fs";
import path from "node:path";

const [outDir, feedFile, cacheDir, ...origins] = process.argv.slice(2);
if (!outDir || !feedFile || !cacheDir) { console.error("usage: sync-media.mjs <outDir> <feed.json> <cacheDir> [origin ...]"); process.exit(2); }
const feed = JSON.parse(fs.readFileSync(feedFile, "utf8"));
const keys = [...new Set((feed.events || []).map((e) => e.img).filter((k) => typeof k === "string" && /^[a-f0-9]{8,64}$/.test(k)))];
const want = keys.flatMap((k) => ["p", "h"].map((s) => s + "/" + k + ".jpg"));
let copied = 0, fetched = 0; const missing = [];
const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
async function fetchOne(rel) {
  for (const o of origins) {
    try { const r = await fetch(o.replace(/\/$/, "") + "/media/fs/" + rel); if (!r.ok) continue; const b = Buffer.from(await r.arrayBuffer()); if (isJpeg(b)) return b; } catch { /* next origin */ }
  }
  return null;
}
let i = 0;
await Promise.all(Array.from({ length: 16 }, async () => {
  while (i < want.length) {
    const rel = want[i++]; const dst = path.join(outDir, "media/fs", rel), cache = path.join(cacheDir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    if (fs.existsSync(cache) && fs.statSync(cache).size > 0) { fs.copyFileSync(cache, dst); copied++; continue; }
    const b = await fetchOne(rel);
    if (b) { fs.mkdirSync(path.dirname(cache), { recursive: true }); fs.writeFileSync(cache, b); fs.writeFileSync(dst, b); fetched++; } else missing.push(rel);
  }
}));
console.log(JSON.stringify({ keys: keys.length, files: want.length, copied, fetched, missing: missing.length, sample: missing.slice(0, 5) }));
if (missing.length) process.exit(1);
