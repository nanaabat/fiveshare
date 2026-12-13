/**
 * East Coast expansion ingester: new schools, Harvard graduate/professional schools, NYC + Boston city
 * calendars and ESPN college basketball. Writes data/extra-events.json, merged by bake-feed.ts.
 * Every record comes from an official public feed; nothing is invented.
 */
import fs from "node:fs";
import path from "node:path";
import { fetchLocalist } from "../src/ingest/localist";
import { fetchLiveWhale } from "../src/ingest/livewhale";
import type { CalendarSource } from "../src/lib/config";
import type { NormalizedEvent } from "../src/ingest/types";

const root = process.cwd();
const cfg = JSON.parse(fs.readFileSync(path.join(root, "config/eastcoast.json"), "utf8"));
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const DAYS = 30;
const now = Date.now();
const winStart = now - 3 * 3600e3;
const winEnd = now + DAYS * 864e5;

export type Extra = {
  school: string; sub?: string | null; src: string; xid: string; title: string; start: string; end: string | null; allDay: boolean;
  location: string | null; description: string; url: string; reg: string | null; image: string | null; category: string | null;
  tags?: string[]; matchup?: { home: Team; away: Team; gender: "M" | "W"; ours: string } | null;
};
type Team = { name: string; short: string; logo: string | null; color: string | null };

async function get(url: string, ms = 30000, accept = "*/*"): Promise<string> {
  try { return await get1(url, ms, accept); }
  catch (e) {
    if (/HTTP 4\d\d/.test((e as Error).message)) throw e;
    await new Promise((r) => setTimeout(r, 2500)); // one retry for 5xx / timeouts
    return get1(url, ms, accept);
  }
}
async function get1(url: string, ms: number, accept: string): Promise<string> {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { signal: ac.signal, redirect: "follow", headers: { "User-Agent": UA, Accept: accept } });
    if (!r.ok) throw new Error("HTTP " + r.status + " " + url);
    return await r.text();
  } finally { clearTimeout(t); }
}
const ent = (s: string) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&ndash;/g, "–").replace(/&mdash;/g, "—");
const strip = (s: unknown) => ent(String(s ?? "").replace(/<br\s*\/?>/gi, ", ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const https = (u: string | null | undefined) => (u && /^https?:\/\//.test(u) ? u.replace(/^http:\/\//, "https://") : null);

/** Offset (minutes) of America/New_York at a UTC instant. */
function nyOffset(utcMs: number): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(utcMs));
  const g = (k: string) => +parts.find((p) => p.type === k)!.value;
  const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
  return Math.round((asUtc - utcMs) / 60000);
}
/** "2026-12-12" + "7:00 pm" in New York -> epoch ms. */
function nyLocal(ymd: string, time?: string | null): number {
  const [y, m, d] = ymd.split("-").map(Number);
  let h = 0, mi = 0;
  const t = (time || "").trim().toLowerCase().match(/^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m?/);
  if (t) { h = (+t[1] % 12) + (t[3] === "p" ? 12 : 0); mi = +(t[2] || 0); }
  const guess = Date.UTC(y, m - 1, d, h, mi);
  return guess - nyOffset(guess) * 60000;
}
const iso = (ms: number) => new Date(ms).toISOString();

function fromNormalized(list: NormalizedEvent[], src: string, sub?: string): Extra[] {
  return list.filter((e) => !/cancel/i.test(String(e.status || ""))).map((e) => ({
    school: e.schoolId, sub: sub ?? null, src, xid: String(e.externalId), title: e.title, start: iso(e.startMs), end: e.endMs ? iso(e.endMs) : null,
    allDay: e.allDay, location: e.location, description: (e.description || "").slice(0, 1600), url: e.url, reg: e.registrationUrl, image: e.imageUrl, category: e.category,
  }));
}
const ymd = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(ms));

function harvardSub(text: string): string {
  const t = text.toLowerCase();
  if (/radcliffe/.test(t)) return "Radcliffe";
  if (/business school|\bhbs\b/.test(t)) return "HBS";
  if (/law school|\bhls\b/.test(t)) return "HLS";
  if (/kennedy school|\bhks\b/.test(t)) return "HKS";
  if (/medical school|\bhms\b/.test(t)) return "HMS";
  if (/public health|chan school|hsph/.test(t)) return "HSPH";
  if (/graduate school of design|\bgsd\b/.test(t)) return "GSD";
  if (/graduate school of education|hgse/.test(t)) return "HGSE";
  if (/divinity|\bhds\b|world religions/.test(t)) return "HDS";
  if (/engineering and applied|\bseas\b/.test(t)) return "SEAS";
  if (/museum|houghton|art|theater|theatre|film archive|repertory|office for the arts|memorial church|archives/.test(t)) return "Arts & Museums";
  return "Harvard University";
}

async function trumba(s: any): Promise<Extra[]> {
  const d = JSON.parse(await get(s.url + "?startdate=" + ymd(now).replace(/-/g, "") + "&days=" + (s.days || DAYS), 60000)) as any[];
  const out: Extra[] = [];
  for (const e of d) {
    if (String(e.canceled) === "true" || String(e.canceled) === "True") continue;
    const off = (o: string) => { const m = /([+-])(\d{2})(\d{2})/.exec(o || "-0500"); return m ? (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +m[3]) : -300; };
    const st = Date.parse(e.startDateTime + "Z") - off(e.startTimeZoneOffset) * 60000;
    const en = e.endDateTime ? Date.parse(e.endDateTime + "Z") - off(e.endTimeZoneOffset) * 60000 : null;
    if (!Number.isFinite(st)) continue;
    const cf: Record<string, string> = {};
    for (const f of e.customFields || []) cf[f.label] = strip(f.value);
    const link = (/href="([^"]+)"/.exec(e.webLink || "") || [])[1] || e.permaLinkUrl;
    const imgv = e.detailImage || e.eventImage;
    const image = typeof imgv === "string" ? imgv : imgv?.url || null;
    const sponsor = cf["Organization/Sponsor"] || cf["Sponsor"] || cf["Sponsor/Organizer"] || "";
    out.push({
      school: s.schoolId, sub: s.harvard ? harvardSub(sponsor + " " + strip(e.location)) : null, src: s.id, xid: String(e.eventID), title: strip(e.title),
      start: iso(st), end: en ? iso(en) : null, allDay: String(e.allDay).toLowerCase() === "true", location: strip(e.location) || null,
      description: strip(e.description).slice(0, 1600), url: https(link) || e.permaLinkUrl, reg: https(cf["Ticket Web Link"] ? (/href="([^"]+)"/.exec(cf["Ticket Web Link"]) || [])[1] : null),
      image: https(image), category: (cf["Gazette Classification"] || cf["Event Type"] || e.template || "").split(",")[0].trim() || null,
    });
  }
  return out;
}

async function tribe(s: any): Promise<Extra[]> {
  const out: Extra[] = [];
  for (let page = 1; page <= 4; page++) {
    const d = JSON.parse(await get(s.url + "?per_page=50&page=" + page + "&start_date=" + ymd(now) + "&end_date=" + ymd(now + (s.days || DAYS) * 864e5)));
    for (const e of d.events || []) {
      const st = nyLocal(e.start_date.slice(0, 10), e.start_date.slice(11, 16).replace(/^(\d\d):(\d\d)$/, (_: string, h: string, m: string) => ((+h % 12) || 12) + ":" + m + (+h >= 12 ? " pm" : " am")));
      const en = e.end_date ? nyLocal(e.end_date.slice(0, 10), e.end_date.slice(11, 16).replace(/^(\d\d):(\d\d)$/, (_: string, h: string, m: string) => ((+h % 12) || 12) + ":" + m + (+h >= 12 ? " pm" : " am"))) : null;
      out.push({ school: s.schoolId, sub: s.sub, src: s.id, xid: String(e.id), title: strip(e.title), start: iso(st), end: en ? iso(en) : null, allDay: Boolean(e.all_day),
        location: strip(e.venue?.venue || "") || null, description: strip(e.excerpt || "").slice(0, 1600) || strip(e.description).replace(/^Home\s*/, "").slice(0, 600), url: e.url, reg: https(e.website), image: https(e.image?.url), category: e.categories?.[0]?.name || null });
    }
    if (!d.next_rest_url) break;
  }
  return out;
}

async function hks(s: any): Promise<Extra[]> {
  const links = new Set<string>();
  for (const p of ["", "?page=1", "?page=2"]) {
    try { const h = await get(s.url + p); for (const m of h.matchAll(/href="(\/events\/[a-z0-9-]+)"/g)) links.add("https://www.hks.harvard.edu" + m[1]); } catch {}
  }
  const out: Extra[] = [];
  const list = [...links].slice(0, 60);
  await pool(list, 6, async (u) => {
    try {
      const h = await get(u);
      const field = (name: string) => strip((new RegExp('field--name-' + name + '[^>]*>([\\s\\S]*?)</div>').exec(h) || [])[1] || "");
      const date = field("field-event-date");
      const times = field("field-event-end-date");
      const dm = /([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(date);
      if (!dm) return;
      const dt = new Date(dm[1] + " 12:00 UTC");
      const day = dt.toISOString().slice(0, 10);
      const tm = /(\d{1,2}:\d{2}\s*[AP]M)\s*-\s*(\d{1,2}:\d{2}\s*[AP]M)/i.exec(times);
      const st = nyLocal(day, tm?.[1] ?? null);
      const en = tm ? nyLocal(day, tm[2]) : null;
      const meta = (p: string) => ent((new RegExp('property="' + p + '" content="([^"]*)"').exec(h) || [])[1] || "");
      const loc = strip((/class="event-location">([\s\S]*?)<\/div>/.exec(h) || [])[1] || "");
      out.push({ school: "harvard", sub: "HKS", src: s.id, xid: u.split("/").pop()!, title: meta("og:title").replace(/\s*\|\s*Harvard Kennedy School\s*$/, "") || u, start: iso(st), end: en ? iso(en) : null,
        allDay: !tm, location: loc || "Harvard Kennedy School", description: meta("og:description").slice(0, 1600), url: u, reg: null, image: https(meta("og:image")), category: "Talks & Ideas" });
    } catch {}
  });
  return out;
}

async function bedework(s: any): Promise<Extra[]> {
  const out: Extra[] = [];
  const seen = new Set<string>();
  for (const [a, b] of [[0, 10], [10, 20], [20, DAYS]]) {
    const t = await get(s.url + "&start=" + ymd(now + a * 864e5) + "&end=" + ymd(now + b * 864e5), 60000);
    const d = JSON.parse(t.replace(/^[^{]*/, ""));
    for (const e of d.bwEventList?.events || []) {
      if (seen.has(e.guid + e.recurrenceId) || e.status === "CANCELLED") continue;
      seen.add(e.guid + e.recurrenceId);
      const x: Record<string, string> = {};
      for (const p of e.xproperties || []) for (const [k, v] of Object.entries<any>(p)) if (!x[k]) x[k] = String(v?.values?.text || "").trim();
      const img = x["X-BEDEWORK-IMAGE"];
      const type = (x["X-BEDEWORK-ALIAS"] || "").split("/").pop() || null;
      out.push({ school: s.schoolId, src: s.id, xid: e.guid + (e.recurrenceId || ""), title: strip(e.summary), start: e.startDate, end: e.endDate || null, allDay: e.start?.allday === "true",
        location: strip(e.location?.address) || null, description: strip(ent(e.description || "")).slice(0, 1600), url: e.eventlink, reg: https(e.link), image: img ? (img.startsWith("http") ? img : "https://events.columbia.edu" + img) : null, category: type });
    }
  }
  return out;
}

async function duke(s: any): Promise<Extra[]> {
  const d = JSON.parse(await get(s.url, 60000));
  return (d.events || []).filter((e: any) => e.status !== "CANCELLED").map((e: any) => ({
    school: "duke", src: s.id, xid: e.id, title: strip(e.summary), start: e.start_timestamp, end: e.end_timestamp || null, allDay: String(e.allday) === "true",
    location: strip(e.location?.address) || null, description: String(e.description || "").replace(/\s+/g, " ").trim().slice(0, 1600), url: https(e.link) || e.event_url, reg: https(e.event_url),
    image: e.image ? encodeURI(e.image.replace(/\/\/+(?=\d{4}\/)/, "/")) : null, category: (e.categories || [])[0] || null,
  }));
}

async function nycparks(s: any): Promise<Extra[]> {
  const x = await get(s.url, 90000);
  const out: Extra[] = [];
  for (const m of x.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const it = m[1];
    const tag = (n: string) => ent(((new RegExp("<" + n + ">(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</" + n + ">").exec(it)) || [])[1] || "").trim();
    const sd = tag("event:startdate"); if (!sd) continue;
    const st = nyLocal(sd, tag("event:starttime"));
    const en = tag("event:enddate") ? nyLocal(tag("event:enddate"), tag("event:endtime")) : null;
    const cats = tag("event:categories");
    const img = tag("event:image");
    out.push({ school: s.schoolId, src: s.id, xid: tag("guid"), title: strip(tag("title")), start: iso(st), end: en ? iso(en) : null, allDay: !tag("event:starttime"),
      location: [strip(tag("event:location")), tag("event:parknames")].filter(Boolean).join(" · ") || null, description: strip(tag("description")).slice(0, 1600),
      url: https(tag("link"))!, reg: https(tag("registration_url")), image: img ? https(img.startsWith("/") ? "https://www.nycgovparks.org" + img : img) : null,
      category: cats.split("|")[0].trim() || "NYC Parks" });
  }
  // Fitness classes repeat all week; favour one-off events with photos.
  return out;
}

async function bostoncal(s: any): Promise<Extra[]> {
  const d = JSON.parse(await get(s.url, 90000)) as any[];
  const out: Extra[] = [];
  for (const e of d) {
    if (!e.event_date) continue;
    const st = nyLocal(e.event_date, e.start_time);
    const en = e.end_date ? nyLocal(e.end_date, e.end_time) : null;
    const cl = e.cloudinary_url ? String(e.cloudinary_url).split("#")[0].replace(/^image\/upload\//, "") : "";
    out.push({ school: s.schoolId, src: s.id, xid: String(e.id), title: strip(e.title), start: iso(st), end: en ? iso(en) : null, allDay: !e.start_time,
      location: [e.location_name, e.address1, e.city].filter((v: any) => v && v !== "None").filter((v: string, i: number, a: string[]) => a.indexOf(v) === i).join(", ") || "Boston, MA",
      description: strip(e.description).slice(0, 1600), url: "https://www.thebostoncalendar.com/events/" + e.slug, reg: https(e.event_website),
      image: cl ? "https://media.thebostoncalendar.com/images/q_auto,fl_lossy/" + cl : null, category: (String(e.tag_list || "").match(/'([^']+)'/) || [])[1] || "Boston" });
  }
  return out;
}

const SHORT: Record<string, string> = Object.fromEntries([...cfg.schools.map((x: any) => [x.id, x.short]), ["harvard", "Harvard"], ["bu", "BU"], ["northeastern", "Northeastern"], ["bc", "Boston College"], ["umass", "UMass"]]);
async function espn(): Promise<Extra[]> {
  const out: Extra[] = [];
  const wanted: Record<string, string> = cfg.espn;
  for (const [g, league] of [["M", "mens-college-basketball"], ["W", "womens-college-basketball"]] as const) {
    const t = JSON.parse(await get("https://site.api.espn.com/apis/site/v2/sports/basketball/" + league + "/teams?limit=1000"));
    const teams = t.sports[0].leagues[0].teams.map((x: any) => x.team);
    const ids: [string, string][] = [];
    for (const [school, loc] of Object.entries(wanted)) {
      const hit = teams.find((x: any) => x.location === loc) || teams.find((x: any) => x.shortDisplayName === loc);
      if (hit) ids.push([school, hit.id]); else console.warn("espn miss", g, school, loc);
    }
    await pool(ids, 6, async ([school, id]) => {
      try {
        const sch = JSON.parse(await get("https://site.api.espn.com/apis/site/v2/sports/basketball/" + league + "/teams/" + id + "/schedule"));
        for (const ev of sch.events || []) {
          const c = ev.competitions?.[0];
          if (!c || c.status?.type?.state !== "pre") continue;
          const st = Date.parse(ev.date);
          if (!(st >= winStart && st <= now + 45 * 864e5)) continue;
          const team = (h: string) => { const k = c.competitors.find((x: any) => x.homeAway === h)?.team || {}; return { name: k.location || k.displayName, short: k.abbreviation || k.location, logo: k.logos?.[0]?.href || k.logo || null, color: k.color ? "#" + k.color : null, id: String(k.id) }; };
          const home = team("home"), away = team("away");
          const oursHome = home.id === id;
          const us = oursHome ? home : away, them = oursHome ? away : home;
          us.name = SHORT[school] || us.name;
          const label = g === "M" ? "Men's Basketball" : "Women's Basketball";
          const v = c.venue || {};
          out.push({ school, src: "espn-" + g, xid: String(ev.id), title: us.name + (oursHome ? " vs. " : " at ") + them.name + " (" + label + ")", start: iso(st),
            end: iso(st + 2 * 3600e3), allDay: c.timeValid === false, location: [v.fullName, [v.address?.city, v.address?.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || null,
            description: label + ": " + away.name + " at " + home.name + (c.neutralSite ? " (neutral site)" : "") + ". " + (c.broadcasts?.[0]?.names?.length ? "TV/stream: " + c.broadcasts[0].names.join(", ") + ". " : "") + "Schedule from ESPN.",
            url: ev.links?.[0]?.href || "https://www.espn.com/" + league + "/team/schedule/_/id/" + id, reg: null, image: null, category: "Basketball", tags: ["Basketball", "Sports"],
            matchup: { home, away, gender: g, ours: school } });
        }
      } catch (e) { console.warn("espn fail", school, (e as Error).message); }
    });
  }
  return out;
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) await fn(items[i++]); }));
}

async function readSource(s: any): Promise<Extra[]> {
  const cs = { ...s, priority: 1, enabled: true, label: s.id, notes: "" } as CalendarSource;
  if (s.type === "localist") return fromNormalized((await fetchLocalist(cs, ymd(now), DAYS, winStart, winEnd)).events, s.id);
  if (s.type === "livewhale") return fromNormalized((await fetchLiveWhale(cs, ymd(now), ymd(winEnd), winStart, winEnd)).events, s.id);
  if (s.type === "trumba") return trumba(s);
  if (s.type === "tribe") return tribe(s);
  if (s.type === "hks") return hks(s);
  if (s.type === "bedework") return bedework(s);
  if (s.type === "duke") return duke(s);
  if (s.type === "nycparks") return nycparks(s);
  if (s.type === "bostoncal") return bostoncal(s);
  throw new Error("unknown " + s.type);
}

function keep(list: Extra[], cap: number, days = DAYS): Extra[] {
  const winEnd = now + days * 864e5;
  const ok = list.filter((e) => {
    const st = Date.parse(e.start), en = e.end ? Date.parse(e.end) : st;
    if (!e.title || !Number.isFinite(st) || !/^https?:\/\//.test(e.url || "")) return false;
    if (en < winStart || st > winEnd) return false;
    if (/cancel+ed|postponed/i.test(e.title)) return false;
    return true;
  });
  const seen = new Set<string>();
  const uniq = ok.filter((e) => { const k = e.school + "|" + e.title.toLowerCase() + "|" + e.start.slice(0, 13); if (seen.has(k)) return false; seen.add(k); return true; });
  const long = (e: Extra) => e.end && Date.parse(e.end) - Date.parse(e.start) > 4 * 864e5;
  const dull = /deadline|no classes|classes (begin|end)|reading period|grades due|last day|holiday|closed|office hours|advent|ramadan|observance/i;
  const titleCount = new Map<string, number>();
  const scoreOf = (e: Extra) => (e.image ? 3 : 0) + (long(e) ? -3 : 0) + (dull.test(e.title) ? -6 : 0) + (e.description.length > 80 ? 1 : 0) - (Date.parse(e.start) - now) / (14 * 864e5);
  const ranked = uniq.sort((a, b) => scoreOf(b) - scoreOf(a));
  const out: Extra[] = [];
  let longs = 0;
  for (const e of ranked) {
    const t = e.title.toLowerCase().replace(/\d+/g, "");
    const n = titleCount.get(t) ?? 0;
    if (n >= 3) continue; // recurring class spam
    if (long(e) && ++longs > 8) continue;
    titleCount.set(t, n + 1);
    out.push(e);
    if (out.length >= cap) break;
  }
  return out;
}

async function main() {
  const all: Extra[] = [];
  const report: Record<string, { ok: boolean; fetched: number; kept: number; error?: string }> = {};
  const CAP: Record<string, number> = { "nyc-city": 160, "boston-city": 160, "harvard-gazette": 70 };
  // Previous run, used as a fallback when a source fails or collapses.
  const prevPath = path.join(root, "data/extra-events.json");
  const prev: Extra[] = fs.existsSync(prevPath) ? (JSON.parse(fs.readFileSync(prevPath, "utf8")).events ?? []) : [];
  const nowMs = Date.now();
  const fallback = (id: string) => prev.filter((e) => e.src === id && Date.parse(e.end || e.start) > nowMs);
  await pool(cfg.sources as any[], 6, async (s) => {
    try {
      const raw = await readSource(s);
      let kept = keep(raw, CAP[s.id] ?? CAP[s.schoolId] ?? 170, s.days || DAYS);
      const old = fallback(s.id);
      if (old.length > 20 && kept.length < old.length * 0.3) { console.warn("source collapsed, keeping previous", s.id, kept.length, old.length); kept = old; }
      all.push(...kept);
      report[s.id] = { ok: true, fetched: raw.length, kept: kept.length };
      console.log("source", s.id, raw.length, "->", kept.length);
    } catch (e) {
      const old = fallback(s.id);
      all.push(...old);
      report[s.id] = { ok: false, fetched: 0, kept: old.length, error: "fallback to previous run: " + (e as Error).message.slice(0, 180) };
      console.warn("source FAIL", s.id, (e as Error).message.slice(0, 200));
    }
  });
  try {
    const games = await espn();
    const seen = new Set<string>();
    const uniq = games.filter((g) => { const k = g.src + g.xid; if (seen.has(k)) return false; seen.add(k); return true; });
    all.push(...uniq);
    report["espn"] = { ok: true, fetched: games.length, kept: uniq.length };
    console.log("espn games", uniq.length);
  } catch (e) { report["espn"] = { ok: false, fetched: 0, kept: 0, error: (e as Error).message }; }
  const counts: Record<string, number> = {};
  for (const e of all) counts[e.school] = (counts[e.school] ?? 0) + 1;
  fs.writeFileSync(path.join(root, "data/extra-events.json"), JSON.stringify({ generatedAt: new Date().toISOString(), report, counts, events: all }));
  console.log("extra total", all.length, JSON.stringify(counts));
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
