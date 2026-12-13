#!/usr/bin/env node
// City & off-campus events for more East Coast metros -> merged into public/data/v1/{feed,events}.json + d/<city>.json.
// Sources (official public tourism calendars; each event page carries schema.org Event JSON-LD with dates):
//   Washington, DC: https://washington.org/find-dc-listings/dc-events   (Destination DC)
//   Providence, RI: https://www.goprovidence.com/events/               (GoProvidence)
// Never invents events: every row keeps its official event URL and the dates read from the source page.
// Resilient: a failing source keeps that city's rows from the previous run.
// Usage: node scripts/ingest-city-events.mjs [--days 45]   (run from the repo root, after bake-feed)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const sharp = require("sharp");

const ROOT = process.cwd();
const DATA = path.join(ROOT, "public/data/v1");
const MEDIA = path.join(ROOT, "public/media/fs");
const DAYS = Number(process.argv[process.argv.indexOf("--days") + 1]) || 45;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const now = Date.now();
const sha = (s) => crypto.createHash("sha1").update(s).digest("hex");
const ent = (s) => String(s || "").replace(/&#8217;|&rsquo;|&#039;|&#39;/g, "’").replace(/&#8216;/g, "‘").replace(/&#8220;|&#8221;|&quot;/g, '"').replace(/&#038;|&amp;/g, "&").replace(/&#8211;/g, "–").replace(/&#8212;/g, "—").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const strip = (h) => ent(String(h || "").replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

async function get(url, kind = "text") {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": UA, Accept: kind === "buf" ? "image/*" : "text/html,*/*" } });
      if (!r.ok) throw new Error(r.status + " " + url);
      return kind === "buf" ? Buffer.from(await r.arrayBuffer()) : r.text();
    } catch (e) { if (i === 2) throw e; await new Promise((s) => setTimeout(s, 800 * (i + 1))); }
  }
}
async function poster(url) {
  if (!url) return null;
  const key = sha(url).slice(0, 20);
  const p = path.join(MEDIA, "p", key + ".jpg"), h = path.join(MEDIA, "h", key + ".jpg");
  if (fs.existsSync(p) && fs.existsSync(h)) return key;
  try {
    const buf = await get(url, "buf");
    fs.mkdirSync(path.dirname(p), { recursive: true }); fs.mkdirSync(path.dirname(h), { recursive: true });
    await sharp(buf).resize(600, 800, { fit: "cover", position: "attention" }).jpeg({ quality: 82, mozjpeg: true }).toFile(p);
    await sharp(buf).resize(1080, 1440, { fit: "cover", position: "attention" }).jpeg({ quality: 82, mozjpeg: true }).toFile(h);
    return key;
  } catch (e) { console.error("poster failed", url, e.message); return null; }
}
async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const x = list[i++]; await fn(x); } })); }

/** Pull schema.org Event objects out of a page's JSON-LD blocks. */
function ldEvents(html) {
  const out = [];
  const walk = (o) => { if (!o || typeof o !== "object") return; if (Array.isArray(o)) { o.forEach(walk); return; } const t = o["@type"]; if (t === "Event" || (Array.isArray(t) && t.includes("Event"))) out.push(o); if (o["@graph"]) walk(o["@graph"]); };
  for (const m of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) { try { walk(JSON.parse(m[1].trim())); } catch {} }
  return out;
}
const meta = (html, prop) => { const m = new RegExp('<meta[^>]+(?:property|name)="' + prop + '"[^>]+content="([^"]*)"').exec(html) || new RegExp('<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="' + prop + '"').exec(html); return m ? ent(m[1]) : null; };
const imgOf = (v) => (typeof v === "string" ? v : Array.isArray(v) ? imgOf(v[0]) : v && typeof v === "object" ? v.url || null : null);
function locOf(l) {
  if (!l) return null;
  const p = Array.isArray(l) ? l[0] : l;
  if (typeof p === "string") return strip(p);
  const a = p.address; const addr = typeof a === "string" ? a : a ? [a.streetAddress, a.addressLocality].filter(Boolean).join(", ") : "";
  return [strip(p.name || ""), strip(addr)].filter(Boolean).filter((v, i, arr) => arr.indexOf(v) === i).join(" · ") || null;
}
const isoOrNull = (s) => { const t = Date.parse(s || ""); return Number.isFinite(t) ? new Date(t).toISOString() : null; };

async function fromDetail(url, city) {
  const html = await get(url);
  const ev = ldEvents(html).find((e) => e.startDate);
  if (!ev) return null;
  const start = isoOrNull(ev.startDate);
  if (!start) return null;
  let end = isoOrNull(ev.endDate);
  if (end && Date.parse(end) < Date.parse(start)) end = null;
  const title = strip(ev.name || meta(html, "og:title") || "");
  if (!title) return null;
  const allDay = /^\d{4}-\d{2}-\d{2}$/.test(String(ev.startDate));
  return { city, title, start, end, allDay, location: locOf(ev.location) || city.town, description: strip(ev.description || meta(html, "og:description") || "").slice(0, 1600),
    url, imgUrl: imgOf(ev.image) || meta(html, "og:image"), category: city.short };
}

const CITIES = [
  { id: "dc-city", name: "Washington, DC (City)", short: "DC", town: "Washington, DC", color: "#b31942",
    list: "https://washington.org/find-dc-listings/dc-events", link: /href="(\/event\/[^"#?]+)"/g, abs: (h) => "https://washington.org" + h },
  { id: "providence-city", name: "Providence (City)", short: "Providence", town: "Providence, RI", color: "#1f6f8b",
    list: "https://www.goprovidence.com/events/", link: /href="(https:\/\/www\.goprovidence\.com\/events\/(?!category\/|submission|tag\/)[^"#?/]+)"/g, abs: (h) => h },
];

async function cityEvents(c) {
  const html = await get(c.list);
  const links = [...new Set([...html.matchAll(c.link)].map((m) => c.abs(m[1])))].slice(0, 60);
  const out = [];
  await pool(links, 5, async (u) => { try { const r = await fromDetail(u, c); if (r) out.push(r); } catch (e) { console.error("detail failed", u, e.message); } });
  return { links: links.length, events: out };
}

const feedPath = path.join(DATA, "feed.json"), evPath = path.join(DATA, "events.json");
const feed = JSON.parse(fs.readFileSync(feedPath, "utf8"));
const api = JSON.parse(fs.readFileSync(evPath, "utf8"));
const report = {};
const winEnd = now + DAYS * 864e5;
for (const c of CITIES) {
  const prev = feed.events.filter((e) => e.school === c.id);
  let rows = [];
  try {
    const { links, events } = await cityEvents(c);
    const seen = new Set();
    for (const r of events) {
      const en = r.end ? Date.parse(r.end) : Date.parse(r.start);
      if (en < now - 3 * 3600e3 || Date.parse(r.start) > winEnd) continue;
      if (/cancel+ed|postponed/i.test(r.title)) continue;
      const k = r.title.toLowerCase() + "|" + r.start.slice(0, 10);
      if (seen.has(k)) continue; seen.add(k);
      rows.push(r);
    }
    report[c.id] = { ok: true, links, dated: events.length, kept: rows.length };
    if (!rows.length && prev.length) { report[c.id].keptPrevious = prev.length; continue; }
  } catch (e) { report[c.id] = { ok: false, error: e.message, keptPrevious: prev.length }; continue; }
  // Replace this city's rows.
  const ids = new Set(prev.map((e) => e.id));
  feed.events = feed.events.filter((e) => e.school !== c.id);
  api.events = api.events.filter((e) => (e.school?.id ?? e.school) !== c.id);
  const dPath = path.join(DATA, "d", c.id + ".json");
  const desc = {};
  const schoolObj = { id: c.id, name: c.name, short: c.short, region: "city", town: c.town };
  for (const r of rows) {
    const id = c.id + "-" + sha(r.url + "|" + r.start).slice(0, 14);
    const img = await poster(r.imgUrl);
    feed.events.push({ id, title: r.title, school: c.id, start: r.start, end: r.end, allDay: r.allDay, location: r.location, category: r.category,
      snippet: r.description.slice(0, 110), url: r.url, img, own: Boolean(img) });
    api.events.push({ id, title: r.title, start: r.start, end: r.end, allDay: r.allDay, location: r.location, school: schoolObj, subSchool: null, category: r.category, tags: [],
      description: r.description.slice(0, 240), url: r.url, registrationUrl: null, sourceUrl: r.url, imageUrl: img ? "/media/fs/h/" + img + ".jpg" : null });
    if (r.description) desc[id] = r.description;
  }
  void ids;
  fs.writeFileSync(dPath, JSON.stringify(desc));
  const count = feed.events.filter((e) => e.school === c.id).length;
  const s = feed.schools.find((x) => x.id === c.id);
  if (s) s.count = count; else feed.schools.push({ id: c.id, name: c.name, short: c.short, region: "city", town: c.town, color: c.color, ivy: false, city: true, count, pool: [] });
}
feed.events.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
api.events.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
api.total = api.perPage = api.events.length;
fs.writeFileSync(feedPath, JSON.stringify(feed));
fs.writeFileSync(evPath, JSON.stringify(api));
console.log(JSON.stringify({ cities: report, total: feed.events.length }));
