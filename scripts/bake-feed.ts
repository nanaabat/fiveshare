/**
 * Fiveshare feed for the Netflix-style mobile app.
 * Reads the verified events that bake-static wrote (public/data/v1/events.json + data/static/search.json),
 * gives every event a cover (its own official photo when it has one, otherwise a measured candid photo
 * from that school's official pages), renders poster (640w) and hero (1280w) sizes,
 * and writes public/data/v1/feed.json.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import Database from "better-sqlite3";
import { schools } from "../src/lib/config";
import { loadMeasured } from "../src/lib/photos";

const root = process.cwd();
const pub = path.join(root, "public");
const outDir = path.join(pub, "media/fs");
fs.mkdirSync(path.join(outDir, "p"), { recursive: true });
fs.mkdirSync(path.join(outDir, "h"), { recursive: true });

type ApiEvent = {
  id: number; title: string; start: string; end: string | null; allDay: boolean; location: string | null;
  school: { id: string }; category: string | null; description: string | null; url: string | null;
  registrationUrl: string | null; sourceUrl: string | null; imageUrl: string | null;
};
type SearchRow = { id: number; imageUrl: string | null; when: string };

const events = (JSON.parse(fs.readFileSync(path.join(pub, "data/v1/events.json"), "utf8")).events as ApiEvent[]);
const search = JSON.parse(fs.readFileSync(path.join(root, "data/static/search.json"), "utf8")) as SearchRow[];
const posterImg = new Map(search.map((row) => [row.id, row.imageUrl]));
const whenOf = new Map(search.map((row) => [row.id, row.when]));
const schoolIds = new Set(schools.map((s) => s.id));

// Stable public ids: ingest re-creates rows (new numeric ids) on every refresh, but RSVPs and chat
// live in D1 keyed by event id, so key events on school + source + official external id + start time.
const db = new Database(process.env.DATABASE_PATH || path.join(root, "data/fiveshare.sqlite"), { readonly: true });
const stableId = new Map<number, string>();
for (const row of db.prepare("SELECT id, school_id, source_id, external_id, dedupe_key, start_ms FROM events").all() as { id: number; school_id: string; source_id: string; external_id: string | null; dedupe_key: string | null; start_ms: number }[]) {
  const basis = [row.school_id, row.source_id, row.external_id || row.dedupe_key || String(row.id), row.start_ms].join("|");
  stableId.set(row.id, row.school_id + "-" + crypto.createHash("sha256").update(basis).digest("hex").slice(0, 14));
}
db.close();

const hash = (s: string) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 20);

async function source(url: string): Promise<Buffer | null> {
  try {
    if (url.startsWith("/")) {
      const file = path.join(pub, url.split("?")[0]);
      return fs.existsSync(file) ? fs.readFileSync(file) : null;
    }
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; Fiveshare/1.0; static photo)", Accept: "image/*,*/*" }, redirect: "follow" });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

/** Flyers, logos and text graphics: few colours and big flat areas. */
async function isGraphic(buf: Buffer): Promise<boolean> {
  try {
    const { data } = await sharp(buf, { failOn: "none" }).resize(64, 64, { fit: "fill" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const counts = new Map<number, number>();
    for (let i = 0; i < data.length; i += 3) {
      const k = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const total = data.length / 3;
    const sorted = [...counts.values()].sort((a, b) => b - a);
    const top = sorted[0] / total;
    const top3 = (sorted[0] + (sorted[1] ?? 0) + (sorted[2] ?? 0)) / total;
    return counts.size < 140 || top > 0.3 || top3 > 0.5;
  } catch {
    return true;
  }
}

/** Renders poster + hero sizes; returns the key, or null when the image can't be decoded or is too small. */
async function render(url: string, focalY = 40, rejectGraphics = false): Promise<string | null> {
  const key = hash(url);
  const p = path.join(outDir, "p", key + ".jpg");
  const h = path.join(outDir, "h", key + ".jpg");
  if (fs.existsSync(p) && fs.existsSync(h) && !rejectGraphics) return key;
  const buf = await source(url);
  if (!buf) return null;
  if (rejectGraphics && (await isGraphic(buf))) return null;
  try {
    const img = sharp(buf, { failOn: "none" }).rotate();
    const meta = await img.metadata();
    if (!meta.width || !meta.height || meta.width < 480) return null;
    const pos = focalY < 34 ? "top" : focalY > 66 ? "bottom" : "centre";
    await sharp(buf, { failOn: "none" }).rotate().resize({ width: 600, height: 800, fit: "cover", position: pos }).jpeg({ quality: 76, mozjpeg: true }).toFile(p);
    await sharp(buf, { failOn: "none" }).rotate().resize({ width: 1080, height: 1440, fit: "cover", position: pos, withoutEnlargement: false }).jpeg({ quality: 78, mozjpeg: true }).toFile(h);
    return key;
  } catch {
    return null;
  }
}

async function pool<T, R>(items: T[], n: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}

function cleanDescription(text: string | null): string {
  if (!text) return "";
  let t = text.replace(/\s+/g, " ").trim();
  t = t.replace(/^(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,? [A-Z][a-z]{2,8}\.? \d{1,2}(?:, \d{4})?(?: ?[-–] ?(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,? )?(?:[A-Z][a-z]{2,8}\.? )?\d{1,2}(?:, \d{4})?)?,? ?(?:All day|\d{1,2}(?::\d{2})? ?[ap]\.?m\.?(?: ?[-–] ?\d{1,2}(?::\d{2})? ?[ap]\.?m\.?)?)? ?)/i, "");
  return t.slice(0, 1600);
}

async function main() {
  // Candid pool per school: measured, kept, wide enough, people first.
  const measured = loadMeasured().filter((m: any) => !m.reject && schoolIds.has(m.schoolId) && m.width >= 900);
  const bySchool = new Map<string, any[]>();
  for (const m of measured as any[]) {
    const list = bySchool.get(m.schoolId) ?? [];
    list.push(m);
    bySchool.set(m.schoolId, list);
  }
  const poolKeys = new Map<string, string[]>();
  for (const s of schools) {
    const list = (bySchool.get(s.id) ?? [])
      .sort((a, b) => (b.faces?.length ? 1 : 0) - (a.faces?.length ? 1 : 0) || (b.people?.length ?? 0) - (a.people?.length ?? 0) || b.width - a.width)
      .slice(0, 48);
    const keys = (await pool(list, 6, (m) => {
      const face = m.faces?.[0];
      const fy = face ? Math.round(100 * (face.y + face.h / 2)) : 40;
      return render(m.imageUrl, fy);
    })).filter(Boolean) as string[];
    poolKeys.set(s.id, [...new Set(keys)]);
    console.log("pool", s.id, keys.length);
  }

  const now = Date.now() - 3 * 3600e3;
  const upcoming = events.filter((e) => schoolIds.has(e.school.id) && Date.parse(e.end || e.start) >= now);
  const own = await pool(upcoming, 6, async (e) => {
    const img = posterImg.get(e.id) || null;
    return img ? render(img, 40, true) : null;
  });
  const used = new Map<string, number>();
  const feedEvents = upcoming.map((e, i) => {
    let key = own[i];
    const isOwn = Boolean(key);
    if (!key) {
      const keys = poolKeys.get(e.school.id) ?? [];
      if (keys.length) {
        const n = used.get(e.school.id) ?? 0;
        const start = parseInt(hash(String(e.id)).slice(0, 6), 16);
        key = keys[(start + n) % keys.length];
        used.set(e.school.id, n + 1);
      }
    }
    return {
      id: stableId.get(e.id) ?? e.school.id + "-n" + e.id,
      title: e.title,
      school: e.school.id,
      start: e.start,
      end: e.end,
      allDay: e.allDay,
      when: whenOf.get(e.id) ?? "",
      location: e.location,
      category: e.category,
      description: cleanDescription(e.description),
      url: e.url || e.sourceUrl,
      registrationUrl: e.registrationUrl,
      img: key ?? null,
      ownPhoto: isOwn,
    };
  }).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const seenIds = new Set<string>();
  for (const e of feedEvents) { while (seenIds.has(e.id)) e.id += "x"; seenIds.add(e.id); }

  const counts = new Map<string, number>();
  for (const e of feedEvents) counts.set(e.school, (counts.get(e.school) ?? 0) + 1);
  const feed = {
    generatedAt: new Date().toISOString(),
    schools: schools.map((s) => ({ id: s.id, name: s.name, short: s.short, region: s.region, town: s.town, count: counts.get(s.id) ?? 0, pool: poolKeys.get(s.id) ?? [] })),
    events: feedEvents,
  };
  fs.writeFileSync(path.join(pub, "data/v1/feed.json"), JSON.stringify(feed));
  // prune renders nobody references
  const keep = new Set<string>([...feedEvents.map((e) => e.img).filter(Boolean) as string[], ...[...poolKeys.values()].flat()]);
  for (const dir of ["p", "h"]) for (const f of fs.readdirSync(path.join(outDir, dir))) if (!keep.has(f.replace(/\.jpg$/, ""))) fs.rmSync(path.join(outDir, dir, f));
  console.log("feed", feedEvents.length, JSON.stringify(Object.fromEntries(counts)), "own photos", feedEvents.filter((e) => e.ownPhoto).length);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
