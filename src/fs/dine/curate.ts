/* Dine curation: a short, hand-picked-feeling set from the real feed.json.
   Rule (runs in the browser on every load, so it stays current):
   1. upcoming only: starts after now, within 10 days (widens to 21 if fewer than 6 qualify); timed events only (no all-day listings),
      and nothing that runs longer than 3 days (so no standing exhibits or "ongoing" listings)
   2. drop admin/academic noise (seminars, defenses, applications, trainings, fitness classes, rehearsals ...)
   3. must read as something to go to: music, food and drink, party/social, stage, film, festive/holiday, or a basketball game (max 2)
   4. must have a poster image key (events with their own photo score higher)
   5. dedupe: same normalized title, same image, or same venue appear once; at most 2 per school (3 per city feed)
   6. rank by kind weight + own photo + evening start + sooner-is-better; curate() returns them best-first. The screen drops any whose poster fails to load (a missing image never makes the cut) and shows the top N in time order */
export type DEv = {
  id: string; title: string; school: string; start: string; end: string | null; allDay: boolean; location: string | null;
  category: string | null; snippet: string; url: string | null; img: string | null; own: boolean; tags?: string[]; imageUrl?: string | null;
  mp4?: string | null; mode?: "go" | "watch" | null; airs?: string | null; video?: string | null; vids?: string[] | null; vstart?: number | null; xs?: number | null; tix?: string | null; when?: string | null; pick?: [string, string] | null; cta?: string | null; dateonly?: boolean;
  vs?: { a: { name: string; vid: string; rank: number | null; ig: string | null; credit: string }; b: { name: string; vid: string; rank: number | null; ig: string | null; credit: string } } | null;
};
export type Kind = "music" | "food" | "party" | "stage" | "film" | "fest" | "game";
export type Pick = { ev: DEv; t: number; kind: Kind; title: string; venue: string; host: string; score: number; row?: string; top?: number; nodate?: boolean; tier?: "photo" | "poster" };
export const TZ = "America/New_York";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
export const posterUrl = (e: DEv, size: "p" | "h" = "h") => (e.imageUrl ? (e.imageUrl.includes("/dine/d/") ? e.imageUrl.replace("/dine/d/p/", "/dine/d/" + (size === "h" && e.tags?.includes("poster") ? "f" : size) + "/") : e.imageUrl) : "") || (e.img ? BASE + "/media/fs/" + size + "/" + e.img + ".jpg" : "");
export const decode = (s: string | null | undefined) =>
  (s || "").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "\u2019").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");

const BAD = /seminar|defen[cs]e|application|\bapply\b|training|webinar|info(?:rmation)? session|deadline|exam|final|lecture|colloquium|workshop|orientation|office hours|virtual|zoom|committee|meeting|tabling|symposium|admission|grades|registration|closed|closure|advising|research|policy|career|faculty|staff|online|study break|cohort|retreat|panel|fitness|yoga|zumba|cardio|sculpt|rehearsal|audition|food drive|donation|test exhibition|class\b|tour\b/i;
const KINDS: [Kind, RegExp, number][] = [
  ["music", /concert|live music|jazz|a cappella|acapella|choir|chorale|orchestra|symphony|recital|carol|\bband\b|\bdj\b|karaoke|open mic|ensemble|sounds of|hell.s kitchen/i, 3],
  ["food", /tasting|wine|beer|cocktail|brunch|dinner|supper|cocoa|cider|market|pop-?up|chocolate|\bsip\b|feast|pizza|taco|ramen|bake/i, 3.2],
  ["party", /party|mixer|\bsocial\b|gala|\bball\b|\bnight\b|rave|drag|gathering|game night|trivia|bingo|bash|holiday gathering/i, 3],
  ["stage", /theat(?:er|re)|musical|comedy|stand-?up|improv|ballet|nutcracker|dance|\bshow\b|showcase|performance|opera|cabaret|christmas carol/i, 2.6],
  ["fest", /festival|lights|lantern|wonderland|wonderlights|winter|holiday|skating|tree lighting|menorah|ornament|snow/i, 2.6],
  ["film", /\bfilm\b|movie|screening|cinema/i, 2],
];
const KIND_LABEL: Record<Kind, string> = { music: "Live music", food: "Food & drink", party: "Social", stage: "On stage", film: "Film", fest: "Seasonal", game: "Game day" };
export const kindLabel = (k: Kind) => KIND_LABEL[k];

const hourET = (t: number) => Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(new Date(t))) % 24;
const venueOf = (e: DEv, host: string) => {
  let v = decode(e.location || "").split(" \u00b7 ")[0].replace(/\s*\(in [^)]*\)/i, "").trim();
  v = v.split(",")[0].trim();
  if (!v || /^\d/.test(v) || v.length > 38) return host;
  return v;
};

export function curate(events: DEv[], now: number, hosts: Map<string, { short: string; city: boolean }>, n = 9, wide = false): Pick[] {
  const run = (days: number) => {
    const out: Pick[] = [];
    for (const e of events) {
      if (!e.img && !e.imageUrl) continue;
      if (e.allDay) continue;
      const t = Date.parse(e.start); if (!(t > now) || t > now + days * 864e5) continue;
      const end = e.end ? Date.parse(e.end) : t; if (end - t > 3 * 864e5) continue;
      const title = decode(e.title).replace(/\s*[|\u2013-]\s*(West End|Seaport)$/i, "").trim();
      const hay = title + " " + decode(e.category || "");
      if (BAD.test(hay)) continue;
      const isHoops = Boolean(e.tags?.includes("Basketball")) || /basketball/i.test(e.title);
      let kind: Kind | null = null, w = 0;
      if (isHoops) { kind = "game"; w = 2.2; }
      else for (const [k, re, kw] of KINDS) if (re.test(hay)) { kind = k; w = kw; break; }
      if (!kind) continue;
      const h = hourET(t);
      const host = hosts.get(e.school);
      const score = w + (e.own ? 1 : 0) + (h >= 17 || h < 2 ? 0.6 : 0) + (host?.city ? 0.8 : 0) - ((t - now) / 864e5) * 0.12;
      out.push({ ev: e, t, kind, title, venue: venueOf(e, host?.short || ""), host: host?.short || "", score });
    }
    out.sort((a, b) => b.score - a.score);
    const seenT = new Set<string>(), seenI = new Set<string>(), seenV = new Set<string>(), per: Record<string, number> = {};
    let hoops = 0; const keep: Pick[] = [];
    for (const p of out) {
      const tk = p.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 22), ik = p.ev.img || p.ev.id, vk = p.venue.toLowerCase();
      if (seenT.has(tk) || seenI.has(ik) || (seenV.has(vk) && p.venue !== p.host)) continue;
      const cap = (hosts.get(p.ev.school)?.city ? 3 : 2) + (wide ? 3 : 0);
      if ((per[p.ev.school] ?? 0) >= cap) continue;
      if (p.kind === "game" && hoops >= 2) continue;
      seenT.add(tk); seenI.add(ik); seenV.add(vk); per[p.ev.school] = (per[p.ev.school] ?? 0) + 1; if (p.kind === "game") hoops++;
      keep.push(p); if (keep.length >= n) break;
    }
    return keep;
  };
  let r = run(wide ? 14 : 10);
  if (r.length < 6) r = run(21);
  return r;
}

const dayKey = (t: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
export const dayId = dayKey;
export function dayWord(t: number, now: number) {
  const k = dayKey(t);
  if (k === dayKey(now)) return Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(new Date(t))) % 24 < 17 ? "Today" : "Tonight";
  if (k === dayKey(now + 864e5)) return "Tomorrow";
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long" }).format(new Date(t));
}
export const dayShort = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short" }).format(new Date(t));
export const dayNum = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, day: "numeric" }).format(new Date(t));
export const monthShort = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short" }).format(new Date(t));
export const timeWord = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(t)).replace(":00", "");
export const fullDate = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric" }).format(new Date(t));

export const ROW_LABEL: Record<string, string> = { premieres: "Premiere", festivals: "Festival", onsale: "On sale now", popups: "Pop-up", sports: "Game day", line: "On the Line", wine: "Wine", matchups: "This vs this", detty: "Detty December", bignights: "Big night", world: "Around the world" };
const monthDay = (t: number) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" }).format(new Date(t));
/* "Fri 7 PM" style for timed items, a plain date for date-only items, the printed range (or nothing) for undated ones. */
export const whenWord = (p: Pick, now: number) => (p.nodate ? p.ev.when || "" : p.ev.dateonly ? p.ev.when || monthDay(p.t) : dayWord(p.t, now) + " · " + timeWord(p.t));
