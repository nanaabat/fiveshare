/**
 * Live auto-refreshing Line Ladder feed (Dine live items.json + verified around-town NYC festivals).
 * Follows the same TTL-cached Worker fetch pattern as worker/line-worlds.mjs:
 *   - Caches live results in memory for 10 minutes (refreshed on demand by GET /api/line and every 5 minutes by scheduled()).
 *   - Pulls live Dine items from https://five.omanano.com/dine/d/items.json (auto-picking up new NYC pop-ups, events, videos, premieres).
 *   - Merges verified around-town NYC festivals (config/line-festivals.json) and live NYC Parks cultural events with verified photos and official logos.
 *   - Keeps out-of-town festivals (e.g. Rhythm & Vines in New Zealand, Accra/Lagos Detty December) out of the around-town NYC festival tier.
 *   - Never throws: on network failure, falls back cleanly to the last cached result or bundled config/line-pool.json.
 */
import festivalsFile from "../config/line-festivals.json" with { type: "json" };
import { dineItemPosts, dineCaption } from "./line-dine.mjs";
import { seedIndex, setExtraSeeds } from "./line-seed.mjs";

export const DINE_ITEMS_URL = "https://five.omanano.com/dine/d/items.json";
export const DINE_IMAGE_BASE = "https://five.omanano.com/dine/d/h/";
export const NYC_PARKS_RSS_URL = "https://www.nycgovparks.org/xml/events_300_rss.xml";
export const LIVE_TTL_MS = 10 * 60e3;

const OUT_OF_TOWN_FEST_ROWS = new Set(["festivals", "detty", "world"]);
const LOCAL_EVENT_ROWS = new Set(["festivals", "popups", "line"]);
const SOURCE_AVATARS = {
  nybg: "/line/avatars/nybg.jpg",
  bbg: "/line/avatars/bbg.jpg",
  bryantpark: "/line/avatars/bryantpark.jpg",
  nycparks: "/line/avatars/nycparks.jpg",
  loveshackfancy: "/line/avatars/loveshackfancy.jpg",
};

const CITY_PATTERNS = [
  [/\b(new york|nyc|manhattan|brooklyn|soho|bronx|queens|staten island|tribeca|chelsea|midtown|harlem|bryant park|central park|wave hill|snug harbor|msg|madison square garden|barclays center|gotham hall|fifth ave|5th ave|broome st|spring st)\b/i, "nyc"],
  [/\b(new zealand|gisborne)\b/i, "gisborne"],
  [/\b(australia|victoria|melbourne|sydney)\b/i, "melbourne"],
  [/\b(boston|cambridge|seaport|fenway|td garden)\b/i, "boston"],
  [/\b(washington,?\s*d\.?c\.?|\bdc\b)\b/i, "dc"],
  [/\b(los angeles|\bla\b|hollywood|inglewood)\b/i, "la"],
  [/\b(london|manchester|uk)\b/i, "london"],
  [/\b(lagos|nigeria)\b/i, "lagos"],
  [/\b(accra|ghana)\b/i, "accra"],
  [/\b(paris|dublin|hanoi|rio|boulder|miami|atlanta|chicago|providence|philadelphia)\b/i, null],
];

export function inferCity(place) {
  const s = String(place || "");
  if (!s) return null;
  for (const [re, code] of CITY_PATTERNS) {
    const m = re.exec(s);
    if (m) return code || m[1].toLowerCase();
  }
  return null;
}

export function isNycLocation(city, place) {
  const c = String(city || "").toLowerCase();
  if (c) return c === "nyc";
  return inferCity(place) === "nyc";
}

async function fetchWithTimeout(fetchFn, url, opts = {}, timeoutMs = 4500) {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  try {
    return await fetchFn(url, {
      ...opts,
      headers: { "user-agent": "Mozilla/5.0 (compatible; FiveLineBot/1.0)", ...(opts.headers || {}) },
      signal: ctl ? ctl.signal : undefined,
      cf: { cacheTtl: 300 },
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Parse NYC Parks RSS into upcoming around-town festival/cultural events (strictly filtered; photo verified >= 25 KB). */
export async function fetchNycParksFestivals(fetchFn, now = Date.now()) {
  const r = await fetchWithTimeout(fetchFn, NYC_PARKS_RSS_URL, {}, 4000);
  if (!r || !r.ok) return [];
  const xml = await r.text();
  const today = new Date(now).toISOString().slice(0, 10);
  const seen = new Set();
  const candidates = [];
  const ALLOW = /\b(festival|lantern|solstice|concert|music|jazz|symphony|market|celebration|holiday|winter|dance|film|art show|cultural|kwanzaa|new year|nye|parade|light)\b/i;
  const BLOCK = /\b(fitness|zumba|exercise|aerobics|senior|volunteer|cleanup|stewardship|hiking|birding|open call|ongoing museum|open hours|visit santa|best for kids|brunch with santa|skate with santa|toddler|storytime|workshop|blood drive|shap[e]? up)\b/i;

  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const b = m[1];
    const tag = (t) => (new RegExp("<" + t + "[^>]*>([\\s\\S]*?)<\\/" + t + ">").exec(b)?.[1] || "").replace(/<!\[CDATA\[|\]\]>/g, "").trim();
    const title = tag("title").replace(/&#8217;|&rsquo;|&#039;/g, "’").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
    const cats = tag("event:categories");
    const rawImg = tag("event:image");
    const startdate = tag("event:startdate");
    const link = tag("link").replace(/^http:\/\//i, "https://");
    const loc = tag("event:location") || tag("event:parknames") || "New York, NY";
    if (!title || !rawImg || !startdate || startdate < today || !/^https:\/\//i.test(link)) continue;
    const hay = title + " " + cats;
    if (!ALLOW.test(hay) || BLOCK.test(hay)) continue;
    const key = title.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (seen.has(key)) continue;
    seen.add(key);
    const caption = dineCaption(title);
    if (!caption) continue;
    const imgUrl = rawImg.replace(/^http:\/\//i, "https://");
    const desc = tag("description").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220);
    candidates.push({ title, caption, link, loc, startdate, imgUrl, desc, key });
    if (candidates.length >= 12) break;
  }

  // Verify each photo actually returns 200 and is not a tiny broken thumbnail (< 25 KB).
  const verified = await Promise.all(candidates.map(async (c) => {
    try {
      const h = await fetchWithTimeout(fetchFn, c.imgUrl, { method: "HEAD" }, 2500);
      const len = Number(h?.headers?.get?.("content-length") || 0);
      const ct = String(h?.headers?.get?.("content-type") || "");
      if (!h || !h.ok || !ct.startsWith("image/") || (len > 0 && len < 25000)) return null;
      return c;
    } catch { return null; }
  }));

  const out = [];
  for (const c of verified.filter(Boolean)) {
    const startIso = c.startdate + "T17:00:00.000Z";
    const endIso = c.startdate + "T23:59:00.000Z";
    const id = "seed-nycparks-" + c.key.slice(0, 40);
    out.push({
      id,
      source: "nycparks",
      author: { id: "nycparks", type: "company", name: "nyc parks", ig: "nycparks", avatar: SOURCE_AVATARS.nycparks, verified: true, claimed: false, adult: false },
      kind: "event",
      seedKind: "event",
      category: "festival",
      festivalEvent: true,
      eventId: null,
      caption: c.caption,
      thread: c.desc ? [c.desc] : [],
      startsAt: startIso,
      endsAt: endIso,
      expiresAt: endIso,
      place: c.loc + (/,\s*ny\b|new york/i.test(c.loc) ? "" : ", New York, NY"),
      city: "nyc",
      sourceUrl: c.link,
      imageUrl: c.imgUrl,
      image: null,
      postedAt: new Date(now).toISOString(),
      actions: ["tapin"],
      cardExtra: {
        title: c.title,
        festivalEvent: true,
        imageCredit: { label: "photo via nycgovparks.org", url: c.link },
        together: { kind: "event", refId: id, label: "Go together" },
      },
    });
  }
  return out;
}

/** Curated verified around-town NYC festivals (config/line-festivals.json) that have not expired. */
export function curatedFestivals(now = Date.now(), config = festivalsFile) {
  if (!config || config.enabled === false || !Array.isArray(config.posts)) return [];
  const stampedAt = new Date(now).toISOString();
  return config.posts
    .filter((p) => !p.expiresAt || Date.parse(p.expiresAt) > now)
    .map((p) => {
      const avatar = p.author?.avatar || SOURCE_AVATARS[p.source] || null;
      return {
        ...p,
        city: p.city || "nyc",
        festivalEvent: true,
        postedAt: p.postedAt || stampedAt,
        author: p.author ? { ...p.author, avatar } : p.author,
      };
    });
}

/** Fetch live Dine items.json and convert qualifying items into Line posts (only NYC events get around-town festivalEvent). */
export async function fetchLiveDinePosts(fetchFn, { url = DINE_ITEMS_URL, imageBase = DINE_IMAGE_BASE, now = Date.now() } = {}) {
  const r = await fetchWithTimeout(fetchFn, url, {}, 4500);
  if (!r || !r.ok) return { posts: [], ok: false, etag: null };
  const items = await r.json();
  if (!Array.isArray(items) || !items.length) return { posts: [], ok: false, etag: null };
  const etag = r.headers?.get?.("etag") || null;
  const lastMod = r.headers?.get?.("last-modified");
  const syncedAt = lastMod && Number.isFinite(Date.parse(lastMod)) ? new Date(lastMod).toISOString() : new Date(now).toISOString();
  const snap = {
    syncedAt,
    items: items.map((it) => ({
      ...it,
      image: imageBase + it.id + ".jpg",
      imageSource: /^https?:/.test(it.src || "") ? it.src : null,
    })),
  };
  const built = dineItemPosts(snap, { now, existing: seedIndex() });
  const posts = [];
  for (const p of built.posts) {
    const city = p.city || inferCity(p.place);
    const inNyc = isNycLocation(city, p.place);
    const row = p.dine?.row || "";
    // Never pull out-of-town festivals (Rhythm & Vines, Beyond The Valley, Detty December Accra/Lagos, etc.) into the NYC around-town feed.
    if (OUT_OF_TOWN_FEST_ROWS.has(row) && !inNyc) continue;
    const isOnline = /^online$/i.test(String(p.place || "").trim());
    const isLocalFest = inNyc && !isOnline && (
      LOCAL_EVENT_ROWS.has(row) ||
      p.kind === "popup" ||
      /fest|carnival|gala|concert|residency|market|holiday|nye|new year|winter/i.test(p.cardExtra?.title || p.caption || "")
    );
    const knownAvatar = SOURCE_AVATARS[p.source] || null;
    const author = p.author && knownAvatar && !p.author.avatar ? { ...p.author, avatar: knownAvatar } : p.author;
    posts.push({
      ...p,
      author,
      city,
      festivalEvent: isLocalFest,
      cardExtra: { ...(p.cardExtra || {}), ...(isLocalFest ? { festivalEvent: true } : {}) },
    });
  }
  return { posts, ok: true, etag, skipped: built.skipped.length };
}

let cache = null; // { at, refreshedAt, posts, counts, live }

export function resetLiveCache() {
  cache = null;
}

/**
 * Load live Ladder posts (cached LIVE_TTL_MS in memory).
 * Registers them via setExtraSeeds() so seedLines(), seedById(), and seedThread() all serve them cleanly.
 */
export async function syncLiveLadder(env, { fetchFn = fetch, now = Date.now(), force = false } = {}) {
  if (!force && cache && now - cache.at < LIVE_TTL_MS) {
    setExtraSeeds(cache.posts);
    return cache;
  }
  const url = (env && env.DINE_ITEMS_URL) || DINE_ITEMS_URL;
  const [dineRes, parksPosts] = await Promise.all([
    fetchLiveDinePosts(fetchFn, { url, now }).catch(() => ({ posts: [], ok: false, etag: null })),
    fetchNycParksFestivals(fetchFn, now).catch(() => []),
  ]);
  const fests = curatedFestivals(now);
  const combined = [...fests, ...parksPosts, ...(dineRes.posts || [])];
  if (combined.length || !cache) {
    const refreshedAt = new Date(now).toISOString();
    cache = {
      at: now,
      refreshedAt,
      live: Boolean(dineRes.ok || parksPosts.length),
      posts: combined,
      counts: {
        festivals: fests.length,
        nycParks: parksPosts.length,
        dine: (dineRes.posts || []).length,
        total: combined.length,
      },
    };
  }
  setExtraSeeds(cache.posts);
  return cache;
}
