"use client";
/* Wine data layer (v10): the WinePost JSON schema (src/fs/wine-post.schema.json), the bundled catalog (src/fs/wine-catalog.json, appended to by a daily job),
   runtime loading from ${API_BASE}/api/wine/feed?city=&from= with the bundled catalog as the fallback, the built-in city list, location helpers
   (IP geo, browser geolocation, nearest city) and the dated feed (today and later, grouped by day, plus the "Worth the trip" mix). Client-side only; no storage of locations beyond localStorage. */
import catalogJson from "./wine-catalog.json";
import { ytPoster, ytWatchUrl } from "./wine-yt";
import type { WinePost, WineClip, WineGroup } from "./wine-feed";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/+$/, "");

/* ---- cities ---- */
export type WineCity = { id: string; name: string; short: string; region: string; lat: number; lon: number; airport: string };
export const CITIES: WineCity[] = [
  { id: "nyc", name: "New York City", short: "New York", region: "NY", lat: 40.7128, lon: -74.006, airport: "NYC" },
  { id: "boston", name: "Boston", short: "Boston", region: "MA", lat: 42.3601, lon: -71.0589, airport: "BOS" },
  { id: "hartford", name: "Hartford / New Haven", short: "Hartford", region: "CT", lat: 41.7658, lon: -72.6734, airport: "BDL" },
  { id: "philly", name: "Philadelphia", short: "Philadelphia", region: "PA", lat: 39.9526, lon: -75.1652, airport: "PHL" },
  { id: "dc", name: "Washington, DC", short: "Washington", region: "DC", lat: 38.9072, lon: -77.0369, airport: "DCA" },
  { id: "atlanta", name: "Atlanta", short: "Atlanta", region: "GA", lat: 33.749, lon: -84.388, airport: "ATL" },
  { id: "miami", name: "Miami", short: "Miami", region: "FL", lat: 25.7617, lon: -80.1918, airport: "MIA" },
  { id: "chicago", name: "Chicago", short: "Chicago", region: "IL", lat: 41.8781, lon: -87.6298, airport: "CHI" },
  { id: "austin", name: "Austin", short: "Austin", region: "TX", lat: 30.2672, lon: -97.7431, airport: "AUS" },
  { id: "houston", name: "Houston", short: "Houston", region: "TX", lat: 29.7604, lon: -95.3698, airport: "HOU" },
  { id: "la", name: "Los Angeles", short: "Los Angeles", region: "CA", lat: 34.0522, lon: -118.2437, airport: "LAX" },
  { id: "sf", name: "San Francisco Bay Area", short: "Bay Area", region: "CA", lat: 37.7749, lon: -122.4194, airport: "SFO" },
  { id: "seattle", name: "Seattle", short: "Seattle", region: "WA", lat: 47.6062, lon: -122.3321, airport: "SEA" },
  { id: "nashville", name: "Nashville", short: "Nashville", region: "TN", lat: 36.1627, lon: -86.7816, airport: "BNA" },
  { id: "nola", name: "New Orleans", short: "New Orleans", region: "LA", lat: 29.9511, lon: -90.0715, airport: "MSY" },
  { id: "accra", name: "Accra, Ghana", short: "Accra", region: "GH", lat: 5.6037, lon: -0.187, airport: "ACC" },
  { id: "lagos", name: "Lagos, Nigeria", short: "Lagos", region: "NG", lat: 6.5244, lon: 3.3792, airport: "LOS" },
];
export const cityById = (id: string | null | undefined) => CITIES.find((c) => c.id === id) || null;
const rad = (d: number) => (d * Math.PI) / 180;
export const kmBetween = (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => { const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
/** Nearest built-in city within 150 km, else null. */
export const nearestCity = (lat: number, lon: number): WineCity | null => { let best: WineCity | null = null, bd = 150; for (const c of CITIES) { const d = kmBetween({ lat, lon }, c); if (d < bd) { bd = d; best = c; } } return best; };
export const cityByName = (name: string): WineCity | null => { const n = name.toLowerCase(); return CITIES.find((c) => n.includes(c.short.toLowerCase()) || c.name.toLowerCase().includes(n) || (c.id === "hartford" && /new haven|hartford/.test(n)) || (c.id === "sf" && /san francisco|oakland|san jose/.test(n)) || (c.id === "nyc" && /brooklyn|manhattan|queens|bronx/.test(n))) || null; };

export const CITY_KEY = "five.wine.city";
export const GEO_ASK_KEY = "five.wine.geoask";
export const TASTE_KEY = "five.wine.taste";
/** Local EXAMPLE taste profile (no account): tags used to pick the "Worth the trip" posts from other cities. */
export const DEFAULT_TASTE = ["seafood", "korean", "italian", "french", "steakhouse", "detty-december"];
export type GeoResult = { city: string; region: string; country: string; lat: number; lon: number };
/** IP-based city from the worker (GET /api/geo from request.cf; the live worker returns latitude / longitude, lat / lon is accepted too). 404 / absent / slow = null (silent fallback). */
export async function fetchGeo(): Promise<GeoResult | null> {
  if (!API_BASE) return null;
  try { const ctl = new AbortController(); const t = window.setTimeout(() => ctl.abort(), 3500); const r = await fetch(API_BASE + "/api/geo", { signal: ctl.signal }); window.clearTimeout(t); if (!r.ok) return null; const j = await r.json(); const lat = typeof j?.lat === "number" ? j.lat : j?.latitude, lon = typeof j?.lon === "number" ? j.lon : j?.longitude; return typeof lat === "number" && typeof lon === "number" ? { city: j.city || "", region: j.region || "", country: j.country || "", lat, lon } : null; } catch { return null; }
}
export const geolocate = (): Promise<{ lat: number; lon: number } | null> => new Promise((res) => { if (typeof navigator === "undefined" || !navigator.geolocation) return res(null); navigator.geolocation.getCurrentPosition((p) => res({ lat: p.coords.latitude, lon: p.coords.longitude }), () => res(null), { timeout: 8000, maximumAge: 600000 }); });
/** The profile city, when the app has one (localStorage "five.wine.profilecity"; the app can set it). */
export const profileCity = (): string | null => { try { return localStorage.getItem("five.wine.profilecity"); } catch { return null; } };

/* ---- schema -> WinePost ---- */
export type CatalogClip = { yt?: { id: string; channel: string }; short?: boolean; creator?: CatalogCreator; theme?: string; still?: { src: string; credit: string; url: string }; poster?: string; video?: string; label: string; handle: string; platform?: "instagram" | "pinterest"; credit?: Record<string, unknown>; moodImage?: boolean };
/** v12: the creator of an embedded traveler clip (experience posts). handle = their real handle, url = their channel / profile, avatar = their official channel thumbnail (saved locally, cropped to fill the frame). */
export type CatalogCreator = { handle: string; name?: string; url: string; avatar?: string; platform?: "youtube" | "tiktok" };
export type CatalogPost = {
  theme?: string; creator?: CatalogCreator; railTheme?: string;  id: string; date: string; group: WineGroup; city: string | null; kind: WinePost["kind"]; category: WinePost["category"]; who: string; verified?: boolean; avatar?: string; avatarCredit?: string; title: string; cta: WinePost["cta"];
  address?: string; media: { type: "yt" | "video" | "photo"; clips: CatalogClip[] }; links?: WinePost["links"]; engagement: NonNullable<WinePost["engagement"]>; rating?: WinePost["rating"];
  sources: NonNullable<WinePost["sources"]>; trip?: WinePost["trip"]; recipe?: WinePost["recipe"]; tags?: string[]; local?: boolean;
};
const HOST = { instagram: "https://www.instagram.com/", pinterest: "https://www.pinterest.com/" };
export function toWinePost(c: CatalogPost): WinePost {
  const clips: WineClip[] = c.media.clips.map((m, i) => m.yt
    ? { id: c.id + "-" + (i + 1), short: m.short || undefined, creator: m.creator ? { ...m.creator, avatar: m.creator.avatar ? (/^https?:/.test(m.creator.avatar) ? m.creator.avatar : BASE + "/" + m.creator.avatar) : undefined } : undefined, theme: m.theme, poster: m.still ? BASE + "/" + m.still.src : m.short ? "https://i.ytimg.com/vi/" + m.yt.id + "/oar2.jpg" : ytPoster(m.yt.id), still: m.still ? { credit: m.still.credit, url: m.still.url } : undefined, video: "", label: m.label, platform: "instagram", creatorHandle: m.yt.channel, profileUrl: ytWatchUrl(m.yt.id), postUrl: ytWatchUrl(m.yt.id), source: "example", example: true, yt: m.yt }
    : { id: c.id + "-" + (i + 1), poster: /^https?:|^data:/.test(m.poster || "") ? m.poster! : BASE + "/" + m.poster, video: m.video ? BASE + "/" + m.video : "", label: m.label, platform: m.platform || "instagram", creatorHandle: m.handle, profileUrl: HOST[m.platform || "instagram"] + m.handle + "/", postUrl: HOST[m.platform || "instagram"] + m.handle + "/", source: "example", example: true, credit: m.credit as WineClip["credit"], mood: !!m.moodImage });
  return { id: c.id, date: c.date, group: c.group, theme: c.theme, creator: c.creator ? { ...c.creator, avatar: c.creator.avatar ? (/^https?:/.test(c.creator.avatar) ? c.creator.avatar : BASE + "/" + c.creator.avatar) : undefined } : undefined, railTheme: c.railTheme, city: c.city, kind: c.kind, category: c.category, who: c.who, verified: c.verified, avatar: c.avatar ? (/^https?:/.test(c.avatar) ? c.avatar : BASE + "/" + c.avatar) : undefined, avatarCredit: c.avatarCredit, title: c.title, cta: c.cta, address: c.address, clips, loves: c.engagement.loves, sends: c.engagement.sends,
    watchOn: c.links?.watchOn, links: c.links, engagement: c.engagement, rating: c.rating, sources: c.sources, trip: c.trip, recipe: c.recipe, tags: c.tags, local: c.local };
}
export const BUNDLED: WinePost[] = (catalogJson.posts as unknown as CatalogPost[]).map(toWinePost);
/** Runtime catalog: ${API_BASE}/api/wine/feed?city=&from=; any failure (missing endpoint, 404, bad JSON) = bundled catalog only. Remote posts override bundled ones with the same id. */
export async function loadWinePosts(city: string | null, from: string): Promise<{ posts: WinePost[]; remote: boolean }> {
  if (API_BASE) {
    try {
      const ctl = new AbortController(); const t = window.setTimeout(() => ctl.abort(), 4000);
      const r = await fetch(API_BASE + "/api/wine/feed?city=" + encodeURIComponent(city || "") + "&from=" + from, { signal: ctl.signal }); window.clearTimeout(t);
      if (r.ok) { const j = await r.json(); const arr = (Array.isArray(j) ? j : j?.posts) as CatalogPost[] | undefined; if (Array.isArray(arr) && arr.length) { const remote = arr.map(toWinePost); const ids = new Set(remote.map((p) => p.id)); return { posts: [...remote, ...BUNDLED.filter((p) => !ids.has(p.id))], remote: true }; } }
    } catch { /* endpoint missing: bundled catalog */ }
  }
  return { posts: BUNDLED, remote: false };
}

/* ---- dated feed ---- */
export const ymd = (d: Date) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
export const addDays = (s: string, n: number) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return ymd(d); };
export function dayLabel(date: string, today: string): string {
  const d = new Date(date + "T12:00:00"); const w = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  return date === today ? "Today · " + w : date === addDays(today, 1) ? "Tomorrow · " + w : w;
}
export type FeedItem = { kind: "day"; key: string; label: string } | { kind: "post"; post: WinePost };
const ORDER: Record<string, number> = { list: 0, prime: 1, kdrama: 2, game: 3, theater: 4, restaurant: 5, event: 6, recipe: 7, trip: 8, music: 4.5 };
export function buildFeed(posts: WinePost[], o: { city: string | null; today: string; taste: string[]; keep: (p: WinePost) => boolean; worth: boolean }): FeedItem[] {
  const live = posts.filter((p) => (p.date || o.today) >= o.today && o.keep(p));
  const mine = live.filter((p) => !p.city || p.city === o.city).sort((a, b) => (a.date || "").localeCompare(b.date || "") || (ORDER[a.group || "music"] ?? 9) - (ORDER[b.group || "music"] ?? 9) || a.id.localeCompare(b.id));
  const score = (p: WinePost) => (p.tags || []).filter((t) => o.taste.includes(t)).length;
  const picks = !o.worth || !o.city ? [] : live.filter((p) => p.city && p.city !== o.city && (p.group === "restaurant" || p.group === "event") && score(p) > 0).sort((a, b) => score(b) - score(a) || (a.date || "").localeCompare(b.date || "") || a.id.localeCompare(b.id));
  const out: FeedItem[] = []; let last = ""; let n = 0, pi = 0;
  const seenPickCity = new Set<string>();
  const take = (): WinePost | null => { while (pi < picks.length) { const p = picks[pi++]; if (seenPickCity.has(p.city!)) continue; seenPickCity.add(p.city!); const c = cityById(p.city); const why = (p.tags || []).find((t) => o.taste.includes(t)) || "your taste"; return { ...p, worth: { city: c?.short || p.city || "", why: why.replace(/-/g, " ") } }; } return null; };
  for (const p of mine) {
    const d = p.date || o.today; if (d !== last) { last = d; out.push({ kind: "day", key: "day-" + d, label: dayLabel(d, o.today) }); }
    out.push({ kind: "post", post: p }); n++;
    if (n % 5 === 0) { const w = take(); if (w) out.push({ kind: "post", post: w }); }
  }
  return out;
}
export const GROUP_LABEL: Record<string, string> = { prime: "Prime Video", kdrama: "K-drama", game: "Games", theater: "Theater", restaurant: "Restaurants", event: "Events", trip: "Trips", recipe: "Recipes", music: "Music", list: "Lists" };

/* ---- v11: the side rail. Every post's rail has at least 5 similar items (same group, then same city / cuisine / tags, then same category), each with its own image: the post's own clips first, then
   related posts' first clip. Posters are never repeated inside a rail. Tapping an item shows that item's media in the card. ---- */
export type RailItem = { id: string; poster: string; title: string; postId: string; clip: WineClip; head?: { name: string; avatar?: string; group?: string } };
export const shortTitle = (t: string) => t.split(" · ")[0];
export function railFor(post: WinePost, all: WinePost[], min = 5, max = 8): RailItem[] {
  const out: RailItem[] = []; const seen = new Set<string>();
  const push = (p: WinePost, c0: WineClip) => { if (!c0.poster || seen.has(c0.poster)) return; seen.add(c0.poster); const c = post.theme && p.id !== post.id && p.theme && !c0.theme ? { ...c0, theme: p.theme } : c0; out.push({ id: c.id, poster: c.poster, title: p.title, postId: p.id, clip: c, head: { name: lcName(featuredName(p)), avatar: p.avatar, group: p.group } }); };
  post.clips.forEach((c) => push(post, c));
  const tags = new Set(post.tags || []);
  const score = (p: WinePost) => (p.group === post.group ? 40 : 0) + (p.city && p.city === post.city ? 20 : 0) + (p.category === post.category ? 5 : 0) + (p.tags || []).filter((t) => tags.has(t)).length * 3;
  const pool = all.filter((p) => p.id !== post.id && !p.local && !p.playlist && p.clips.length && (!post.railTheme || p.railTheme === post.railTheme)).sort((a, b) => score(b) - score(a) || (a.date || "").localeCompare(b.date || "") || a.id.localeCompare(b.id));
  for (const p of pool) { if (out.length >= max) break; if (score(p) < 5 && out.length >= min) break; if (post.railTheme) p.clips.forEach((c) => push(p, c)); else push(p, p.clips[0]); }
  return out;
}

/** v12 header rule: the header is the real featured thing (restaurant, streaming service for shows, venue / event, recipe author, game studio), never a theme account.
    Trip / theme clips use the traveler who filmed them (handled in the post view). */
const SERVICE_NAMES: Record<string, string> = { primevideo: "Prime Video", primevideoin: "Prime Video India", "primevideo.sg": "Prime Video", netflixkcontent: "Netflix K-Content", coupangplay: "Coupang Play", tvndrama: "tvN drama", playstation: "PlayStation", xbox: "XBOX" };
/** t83u: on five every profile/header name is lowercase (like "turkson"). */
export const lcName = (s: string) => (s || "").toLocaleLowerCase();
export function featuredName(p: WinePost): string {
  if (p.group === "restaurant" || p.group === "event") return p.title.split(" · ")[0];
  if (p.group === "prime" || p.group === "kdrama" || p.group === "theater" || p.group === "game") return SERVICE_NAMES[p.who] || p.who;
  return p.who;
}
