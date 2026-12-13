#!/usr/bin/env node
// Harvard GSD + Harvard Law School events -> merged into public/data/v1/{feed,events}.json + d/harvard.json.
// Sources (official, public, verified):
//   GSD: https://www.gsd.harvard.edu/wp-json/gsd/v1/events   (the JSON behind gsd.harvard.edu/events)
//   HLS: https://hls.harvard.edu/calendar/?start=YYYY-MM-DD&scope=week (server-rendered weekly listing),
//        then each event page's Google Calendar link (exact UTC dates + location).
// Never invents events: every row has an official event URL and a date read from the source.
// Usage: node scripts/ingest-gsd-hls.mjs [--days 60]   (run from the repo root, after bake-feed)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const sharp = require("sharp");

const ROOT = process.cwd();
const DATA = path.join(ROOT, "public/data/v1");
const MEDIA = path.join(ROOT, "public/media/fs");
const DAYS = Number(process.argv[process.argv.indexOf("--days") + 1]) || 60;
const UA = "Mozilla/5.0 (compatible; FiveshareBot/1.0; +https://fiveshare.pages.dev)";
const now = Date.now();
const sha = (s) => crypto.createHash("sha1").update(s).digest("hex");
const ent = (s) => String(s || "").replace(/&#8217;|&rsquo;/g, "’").replace(/&#8216;/g, "‘").replace(/&#8220;|&#8221;/g, '"').replace(/&#038;|&amp;/g, "&").replace(/&#8211;/g, "–").replace(/&#8212;/g, "—").replace(/&hellip;|&#8230;/g, "…").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const strip = (h) => ent(String(h || "").replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
async function get(url, kind = "text") {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: kind === "json" ? "application/json" : "text/html,*/*" } });
      if (!r.ok) throw new Error(r.status + " " + url);
      return kind === "json" ? r.json() : kind === "buf" ? Buffer.from(await r.arrayBuffer()) : r.text();
    } catch (e) { if (i === 2) throw e; await new Promise((s) => setTimeout(s, 800 * (i + 1))); }
  }
}
/** Download a poster and write the two crops the app uses (p 600x800, h 1080x1440). Returns the media key or null. */
async function poster(url) {
  if (!url) return null;
  const key = sha(url).slice(0, 20);
  const p = path.join(MEDIA, "p", key + ".jpg"), h = path.join(MEDIA, "h", key + ".jpg");
  if (fs.existsSync(p) && fs.existsSync(h)) return key;
  try {
    const buf = await get(url, "buf");
    await sharp(buf).resize(600, 800, { fit: "cover", position: "attention" }).jpeg({ quality: 82, mozjpeg: true }).toFile(p);
    await sharp(buf).resize(1080, 1440, { fit: "cover", position: "attention" }).jpeg({ quality: 82, mozjpeg: true }).toFile(h);
    return key;
  } catch (e) { console.error("poster failed", url, e.message); return null; }
}

async function gsd() {
  const list = await get("https://www.gsd.harvard.edu/wp-json/gsd/v1/events?per_page=100", "json");
  const out = [];
  for (const e of list) {
    const occ = (e.occurrences || []).filter((o) => o.time_start);
    if (!occ.length) continue;
    const start = new Date(occ[0].time_start).toISOString();
    const end = new Date(occ[occ.length - 1].time_end || occ[occ.length - 1].time_start).toISOString();
    if (Date.parse(end) < now) continue;
    const img = (/<img[^>]+src="([^"]+)"/.exec(e.card_html || "") || [])[1] || null;
    const desc = strip(e.description?.rendered).replace(/^\s*\S.*?\s{0}/, "");
    const loc = String(occ[0].location || "").trim();
    out.push({
      id: "harvard-gsd" + e.id, title: ent(e.title?.rendered), sub: "GSD", start, end, allDay: Boolean(occ[0].is_all_day),
      location: loc ? (/various|coming soon/i.test(loc) ? loc : loc + ", Harvard Graduate School of Design, 48 Quincy St, Cambridge") : "Harvard Graduate School of Design, 48 Quincy St, Cambridge",
      category: occ[0].type || "Talks & Ideas", description: desc.replace(ent(e.title?.rendered), "").trim().slice(0, 1200), url: e.link, reg: e.registration_url || null, imgUrl: img,
    });
  }
  return out;
}

async function hls() {
  const links = new Set();
  for (let d = 0; d < DAYS; d += 7) {
    const day = new Date(now + d * 864e5).toISOString().slice(0, 10);
    const html = await get("https://hls.harvard.edu/calendar/?start=" + day + "&scope=week");
    for (const m of html.matchAll(/href="(https:\/\/hls\.harvard\.edu\/events\/[^"#?]+)"/g)) links.add(m[1]);
  }
  const out = [];
  for (const url of links) {
    const h = await get(url);
    const gcal = /href="([^"]*google\.com\/calendar\/event\?[^"]*)"/.exec(h);
    if (!gcal) { console.error("no date on", url); continue; }
    const q = new URL(ent(gcal[1]).replace(/^http:/, "https:")).searchParams;
    const [a, b] = (q.get("dates") || "").split("/");
    const iso = (s) => (s && /^\d{8}T\d{6}Z$/.test(s) ? s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8) + "T" + s.slice(9, 11) + ":" + s.slice(11, 13) + ":" + s.slice(13, 15) + ".000Z" : null);
    const start = iso(a), end = iso(b);
    if (!start || Date.parse(end || start) < now) continue;
    const meta = (p) => ent((new RegExp('<meta property="' + p + '" content="([^"]*)"').exec(h) || [])[1] || "");
    const title = meta("og:title").replace(/\s*-\s*Harvard Law School\s*$/, "") || q.get("text") || url;
    const loc = (q.get("location") || "").replace(/,\s*United States$/, "").trim();
    out.push({ id: "harvard-hls" + sha(url).slice(0, 10), title, sub: "HLS", start, end, allDay: false, location: loc || "Harvard Law School, 1585 Massachusetts Ave, Cambridge",
      category: "Talks & Ideas", description: meta("og:description").replace(/\s*\[…\]\s*$/, "…"), url, reg: null, imgUrl: meta("og:image") || null });
  }
  return out;
}

const [g, l] = await Promise.all([gsd().catch((e) => { console.error("GSD failed:", e.message); return []; }), hls().catch((e) => { console.error("HLS failed:", e.message); return []; })]);
const rows = [...g, ...l];
for (const r of rows) r.img = await poster(r.imgUrl);

// Merge (idempotent: drops previous GSD/HLS rows from this script first).
const feedPath = path.join(DATA, "feed.json"), evPath = path.join(DATA, "events.json"), dPath = path.join(DATA, "d", "harvard.json");
const feed = JSON.parse(fs.readFileSync(feedPath, "utf8"));
const api = JSON.parse(fs.readFileSync(evPath, "utf8"));
const desc = fs.existsSync(dPath) ? JSON.parse(fs.readFileSync(dPath, "utf8")) : {};
const mine = (id) => /^harvard-(gsd|hls)/.test(id);
feed.events = feed.events.filter((e) => !mine(e.id));
api.events = api.events.filter((e) => !mine(e.id));
for (const k of Object.keys(desc)) if (mine(k)) delete desc[k];
const hs = feed.schools.find((s) => s.id === "harvard");
const schoolObj = { id: hs.id, name: "Harvard University", short: hs.short, region: hs.region, town: hs.town };
for (const r of rows) {
  feed.events.push({ id: r.id, title: r.title, school: "harvard", sub: r.sub, start: r.start, end: r.end, allDay: r.allDay, location: r.location, category: r.category,
    snippet: r.description.slice(0, 110), url: r.url, ...(r.reg ? { reg: r.reg } : {}), img: r.img, own: true });
  api.events.push({ id: r.id, title: r.title, start: r.start, end: r.end, allDay: r.allDay, location: r.location, school: schoolObj, subSchool: r.sub, category: r.category, tags: [],
    description: r.description.slice(0, 240), url: r.url, registrationUrl: r.reg, sourceUrl: r.url, imageUrl: r.img ? "/media/fs/h/" + r.img + ".jpg" : null });
  if (r.description) desc[r.id] = r.description;
}
feed.events.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
api.events.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
const subs = {};
for (const e of feed.events) if (e.school === "harvard" && e.sub) subs[e.sub] = (subs[e.sub] || 0) + 1;
feed.harvardSchools = subs;
hs.count = feed.events.filter((e) => e.school === "harvard").length;
api.total = api.perPage = api.events.length;
fs.writeFileSync(feedPath, JSON.stringify(feed));
fs.writeFileSync(evPath, JSON.stringify(api));
fs.writeFileSync(dPath, JSON.stringify(desc));
console.log(JSON.stringify({ gsd: g.length, hls: l.length, total: feed.events.length, rows: rows.map((r) => ({ sub: r.sub, title: r.title, start: r.start, url: r.url, img: Boolean(r.img) })) }, null, 1));
