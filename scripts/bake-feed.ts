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

const legacyFile = fs.existsSync(path.join(root, "data/static/events-legacy.json")) ? path.join(root, "data/static/events-legacy.json") : path.join(pub, "data/v1/events.json");
const events = (JSON.parse(fs.readFileSync(legacyFile, "utf8")).events as ApiEvent[]);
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


/* ------------------------------------------------------------ East Coast expansion */
const ec = JSON.parse(fs.readFileSync(path.join(root, "config/eastcoast.json"), "utf8"));
type XEv = { school: string; sub?: string | null; src: string; xid: string; title: string; start: string; end: string | null; allDay: boolean; location: string | null;
  description: string; url: string; reg: string | null; image: string | null; category: string | null; tags?: string[];
  matchup?: { home: { name: string; short: string; logo: string | null; color: string | null; id?: string }; away: { name: string; short: string; logo: string | null; color: string | null; id?: string }; gender: "M" | "W"; ours: string } | null };
const extraPath = path.join(root, "data/extra-events.json");
const extra: XEv[] = fs.existsSync(extraPath) ? JSON.parse(fs.readFileSync(extraPath, "utf8")).events : [];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
function wrap(text: string, max: number, lines: number): string[] {
  const words = text.split(/\s+/); const out: string[] = []; let cur = "";
  for (const w of words) { if ((cur + " " + w).trim().length > max) { out.push(cur.trim()); cur = w; if (out.length === lines) break; } else cur += " " + w; }
  if (out.length < lines && cur.trim()) out.push(cur.trim());
  if (out.length === lines && words.join(" ").length > out.join(" ").length + 2) out[lines - 1] = out[lines - 1].replace(/.{0,2}$/, "…");
  return out;
}
async function logoBuf(url: string | null, size: number): Promise<Buffer | null> {
  if (!url) return null;
  const b = await source(url);
  if (!b) return null;
  try { return await sharp(b).resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(); } catch { return null; }
}
/** Matchup poster: both official team logos on a dark court gradient. */
async function matchupPoster(m: NonNullable<XEv["matchup"]>, when: string): Promise<string | null> {
  const key = hash("match2:" + m.home.name + "|" + m.away.name + "|" + m.gender + "|" + when);
  const p = path.join(outDir, "p", key + ".jpg"), h = path.join(outDir, "h", key + ".jpg");
  if (fs.existsSync(p) && fs.existsSync(h)) return key;
  const W = 1080, H = 1440;
  const c1 = m.away.color || "#333", c2 = m.home.color || "#FE9301";
  const label = m.gender === "M" ? "MEN'S BASKETBALL" : "WOMEN'S BASKETBALL";
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '"><defs>' +
    '<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset=".5" stop-color="#0b0b0b"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient>' +
    '<radialGradient id="r" cx=".5" cy=".42" r=".6"><stop offset="0" stop-color="#ffffff" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>' +
    '<rect width="100%" height="100%" fill="url(#g)"/><rect width="100%" height="100%" fill="url(#r)"/>' +
    '<circle cx="540" cy="600" r="250" fill="none" stroke="#fff" stroke-opacity=".10" stroke-width="10"/><line x1="0" y1="600" x2="1080" y2="600" stroke="#fff" stroke-opacity=".08" stroke-width="10"/>' +
    '<text x="540" y="170" font-family="Sen, DejaVu Sans, sans-serif" font-weight="800" font-size="46" letter-spacing="6" fill="#FE9301" text-anchor="middle">' + label + '</text>' +
    '<text x="540" y="640" font-family="Sen, DejaVu Sans, sans-serif" font-weight="800" font-size="88" fill="#fff" text-anchor="middle">VS</text>' +
    '<text x="540" y="1010" font-family="Sen, DejaVu Sans, sans-serif" font-weight="800" font-size="64" fill="#fff" text-anchor="middle">' + esc(m.away.short) + ' @ ' + esc(m.home.short) + '</text>' +
    '<text x="540" y="1090" font-family="Sen, DejaVu Sans, sans-serif" font-weight="600" font-size="42" fill="#ddd" text-anchor="middle">' + esc(when) + '</text></svg>';
  try {
    const comps: sharp.OverlayOptions[] = [];
    const a = await logoBuf(m.away.logo, 360), b = await logoBuf(m.home.logo, 360);
    if (a) comps.push({ input: a, left: 60, top: 420 });
    if (b) comps.push({ input: b, left: 660, top: 420 });
    const base = await sharp(Buffer.from(svg)).composite(comps).jpeg({ quality: 82 }).toBuffer();
    await sharp(base).toFile(h);
    await sharp(base).resize(600, 800).jpeg({ quality: 80, mozjpeg: true }).toFile(p);
    return key;
  } catch (e) { console.warn("matchup render", (e as Error).message); return null; }
}
/** Title card for an event with no usable photo and no school photo pool. */
async function titleCard(title: string, school: string, color: string, kicker: string): Promise<string | null> {
  const key = hash("card2:" + school + "|" + title + "|" + kicker);
  const p = path.join(outDir, "p", key + ".jpg"), h = path.join(outDir, "h", key + ".jpg");
  if (fs.existsSync(p) && fs.existsSync(h)) return key;
  const lines = wrap(title, 16, 5);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440"><defs><linearGradient id="g" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="' + color + '"/><stop offset="1" stop-color="#0a0a0a"/></linearGradient></defs>' +
    '<rect width="100%" height="100%" fill="url(#g)"/><circle cx="930" cy="180" r="420" fill="#fff" fill-opacity=".05"/><circle cx="120" cy="1300" r="360" fill="#FE9301" fill-opacity=".08"/>' +
    '<text x="80" y="200" font-family="Sen, DejaVu Sans, sans-serif" font-weight="800" font-size="50" letter-spacing="5" fill="#FE9301">' + esc(school.toUpperCase()) + '</text>' +
    lines.map((l, i) => '<text x="80" y="' + (520 + i * 118) + '" font-family="Fraunces, DejaVu Serif, serif" font-weight="700" font-size="104" fill="#fff">' + esc(l) + '</text>').join("") +
    '<text x="80" y="1330" font-family="Sen, DejaVu Sans, sans-serif" font-weight="600" font-size="44" fill="#eee" fill-opacity=".8">' + esc(kicker) + '</text></svg>';
  try {
    const base = await sharp(Buffer.from(svg)).jpeg({ quality: 82 }).toBuffer();
    await sharp(base).toFile(h);
    await sharp(base).resize(600, 800).jpeg({ quality: 80, mozjpeg: true }).toFile(p);
    return key;
  } catch { return null; }
}
const shortWhen = (iso: string, allDay: boolean) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric", ...(allDay ? {} : { hour: "numeric", minute: "2-digit" }) }).format(new Date(iso)).replace(":00", "");

async function main() {
  const legacyMeta: Record<string, any> = ec.legacyMeta;
  const allSchools: any[] = [
    ...schools.map((s) => ({ id: s.id, name: legacyMeta[s.id]?.name ?? s.name, short: s.short, region: s.region, town: s.town, color: legacyMeta[s.id]?.color ?? "#555", ivy: Boolean(legacyMeta[s.id]?.ivy), city: false })),
    ...ec.schools.map((s: any) => ({ id: s.id, name: s.name, short: s.short, region: s.region, town: s.town, color: s.color, ivy: Boolean(s.ivy), city: Boolean(s.city) })),
  ];
  const allIds = new Set(allSchools.map((s) => s.id));
  const colorOf = new Map(allSchools.map((s) => [s.id, s.color]));
  const shortOf = new Map(allSchools.map((s) => [s.id, s.short]));

  // Legacy candid pools (measured photos) for the original nine schools.
  const measured = loadMeasured().filter((m: any) => !m.reject && schoolIds.has(m.schoolId) && m.width >= 900);
  const bySchool = new Map<string, any[]>();
  for (const m of measured as any[]) { const list = bySchool.get(m.schoolId) ?? []; list.push(m); bySchool.set(m.schoolId, list); }
  const poolKeys = new Map<string, string[]>();
  for (const s of schools) {
    const list = (bySchool.get(s.id) ?? []).sort((a, b) => (b.faces?.length ? 1 : 0) - (a.faces?.length ? 1 : 0) || (b.people?.length ?? 0) - (a.people?.length ?? 0) || b.width - a.width).slice(0, 48);
    const keys = (await pool(list, 8, (m) => { const face = m.faces?.[0]; return render(m.imageUrl, face ? Math.round(100 * (face.y + face.h / 2)) : 40); })).filter(Boolean) as string[];
    poolKeys.set(s.id, [...new Set(keys)]);
  }

  const cutoff = Date.now() - 3 * 3600e3;
  type Row = { id: string; title: string; school: string; sub: string | null; start: string; end: string | null; allDay: boolean; location: string | null; category: string | null;
    description: string; url: string | null; reg: string | null; srcImg: string | null; tags: string[]; matchup?: XEv["matchup"] };
  const rows: Row[] = [];
  for (const e of events) {
    if (!schoolIds.has(e.school.id) || Date.parse(e.end || e.start) < cutoff) continue;
    rows.push({ id: stableId.get(e.id) ?? e.school.id + "-n" + e.id, title: e.title, school: e.school.id, sub: e.school.id === "harvard" ? "Harvard College" : null, start: e.start, end: e.end, allDay: e.allDay,
      location: e.location, category: e.category, description: cleanDescription(e.description), url: e.url || e.sourceUrl, reg: e.registrationUrl, srcImg: posterImg.get(e.id) || null, tags: [] });
  }
  for (const x of extra) {
    if (!allIds.has(x.school) || Date.parse(x.end || x.start) < cutoff) continue;
    const id = x.school + "-" + crypto.createHash("sha256").update([x.school, x.src, x.xid, x.start].join("|")).digest("hex").slice(0, 14);
    rows.push({ id, title: x.title, school: x.school, sub: x.sub ?? (x.school === "harvard" ? "Harvard University" : null), start: x.start, end: x.end, allDay: x.allDay, location: x.location,
      category: x.category, description: cleanDescription(x.description), url: x.url, reg: x.reg, srcImg: x.image, tags: x.tags ?? [], matchup: x.matchup ?? null });
  }
  { // Drop school-calendar basketball listings that duplicate an ESPN game (same school, within 4h).
    const espn = rows.filter((r) => r.matchup);
    for (let i = rows.length - 1; i >= 0; i--) {
      const r = rows[i];
      if (r.matchup || !/basketball/i.test(r.title)) continue;
      const t = Date.parse(r.start);
      if (espn.some((g) => g.school === r.school && Math.abs(Date.parse(g.start) - t) < 4 * 3600e3)) rows.splice(i, 1);
    }
  }
  console.log("rows", rows.length);

  const own = await pool(rows, 12, async (r) => {
    if (r.matchup) return matchupPoster(r.matchup, shortWhen(r.start, r.allDay));
    return r.srcImg ? render(r.srcImg, 40, true) : null;
  });
  // Pools for new schools: their own verified event photos.
  for (const s of allSchools) {
    if (poolKeys.has(s.id) && poolKeys.get(s.id)!.length) continue;
    const keys = [...new Set(rows.map((r, i) => (r.school === s.id && !r.matchup ? own[i] : null)).filter(Boolean) as string[])].slice(0, 24);
    poolKeys.set(s.id, keys);
  }
  const used = new Map<string, number>();
  const feedEvents: any[] = [];
  const details: Record<string, Record<string, string>> = {};
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    let key = own[i];
    const isOwn = Boolean(key);
    if (!key) {
      const keys = poolKeys.get(r.school) ?? [];
      if (keys.length >= 4) {
        const n = used.get(r.school) ?? 0;
        key = keys[(parseInt(hash(r.id).slice(0, 6), 16) + n) % keys.length];
        used.set(r.school, n + 1);
      } else key = await titleCard(r.title, shortOf.get(r.school) || r.school, colorOf.get(r.school) || "#333", shortWhen(r.start, r.allDay));
    }
    feedEvents.push({ id: r.id, title: r.title, school: r.school, ...(r.sub ? { sub: r.sub } : {}), start: r.start, end: r.end, allDay: r.allDay, location: r.location, category: r.category,
      snippet: r.description.slice(0, 110), url: r.url, ...(r.reg ? { reg: r.reg } : {}), img: key ?? null, own: isOwn, ...(r.tags.length ? { tags: r.tags } : {}) });
    (details[r.school] ??= {})[r.id] = r.description;
  }
  feedEvents.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const seenIds = new Set<string>();
  for (const e of feedEvents) { while (seenIds.has(e.id)) e.id += "x"; seenIds.add(e.id); }

  const counts = new Map<string, number>();
  const subs = new Map<string, number>();
  for (const e of feedEvents) { counts.set(e.school, (counts.get(e.school) ?? 0) + 1); if (e.sub) subs.set(e.sub, (subs.get(e.sub) ?? 0) + 1); }
  const outSchools = allSchools.filter((s) => (counts.get(s.id) ?? 0) > 0).map((s) => ({ ...s, count: counts.get(s.id) ?? 0, pool: (poolKeys.get(s.id) ?? []).slice(0, 12) }));
  const generatedAt = new Date().toISOString();
  const feed = { generatedAt, regions: ec.regions, schools: outSchools, harvardSchools: Object.fromEntries(subs), events: feedEvents };
  fs.mkdirSync(path.join(pub, "data/v1/d"), { recursive: true });
  for (const f of fs.readdirSync(path.join(pub, "data/v1/d"))) fs.rmSync(path.join(pub, "data/v1/d", f));
  fs.writeFileSync(path.join(pub, "data/v1/feed.json"), JSON.stringify(feed));
  for (const [s, d] of Object.entries(details)) fs.writeFileSync(path.join(pub, "data/v1/d", s + ".json"), JSON.stringify(d));
  // Public API (same shape the Visuad client reads), descriptions trimmed so it stays light.
  const schoolObj = new Map(outSchools.map((s) => [s.id, { id: s.id, name: s.name, short: s.short, region: s.region, town: s.town }]));
  const apiEvents = feedEvents.map((e) => ({ id: e.id, title: e.title, start: e.start, end: e.end, allDay: e.allDay, location: e.location, school: schoolObj.get(e.school), subSchool: e.sub ?? null,
    category: e.category, tags: e.tags ?? [], description: details[e.school][e.id].slice(0, 240), url: e.url, registrationUrl: e.reg ?? null, sourceUrl: e.url, imageUrl: e.img ? "/media/fs/h/" + e.img + ".jpg" : null }));
  fs.writeFileSync(path.join(pub, "data/v1/events.json"), JSON.stringify({ generatedAt, total: apiEvents.length, page: 1, pages: 1, perPage: apiEvents.length, schools: outSchools.map((s) => ({ id: s.id, name: s.name, region: s.region, count: s.count })), events: apiEvents }));
  fs.writeFileSync(path.join(pub, "data/v1/schools.json"), JSON.stringify({ regions: ec.regions, schools: outSchools.map(({ pool: _p, ...s }) => s) }));
  const keep = new Set<string>([...feedEvents.map((e) => e.img).filter(Boolean) as string[], ...[...poolKeys.values()].flat()]);
  for (const dir of ["p", "h"]) for (const f of fs.readdirSync(path.join(outDir, dir))) if (!keep.has(f.replace(/\.jpg$/, ""))) fs.rmSync(path.join(outDir, dir, f));
  console.log("feed", feedEvents.length, JSON.stringify(Object.fromEntries(counts)), "subs", JSON.stringify(Object.fromEntries(subs)), "own", feedEvents.filter((e) => e.own).length, "basketball", feedEvents.filter((e) => e.tags?.includes("Basketball")).length);
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
