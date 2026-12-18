/**
 * Ladder pages: GET /api/line?scope=all&limit=20&cursor=<offset>&seed=<n>.
 * The ranked Ladder is one fixed order for a given seed, deduped by id, so pages never repeat.
 * Pull-to-refresh sends a new seed: fresh around-town NYC festivals lead the top, pinned posts follow,
 * and the rest is shuffled inside windows of 12 so quality order holds while each refresh feels fresh.
 */
export const PAGE_SIZE = 20;
export const PAGE_MAX = 100;
export const DEFAULT_TOWN = "nyc";

const NYC_PLACE_RE = /\b(new york|nyc|manhattan|brooklyn|bronx|queens|staten island|soho|tribeca|chelsea|midtown|harlem|central park|bryant park|wave hill|snug harbor|botanic|botanical|lincoln center|rockefeller|madison square garden|barclays|fifth ave|5th ave|broome st|spring st|greenwich st)\b/i;
const OUTSIDE_NYC_RE = /\b(new zealand|gisborne|australia|victoria|melbourne|ghana|accra|nigeria|lagos|london|manchester|paris|dublin|hanoi|vietnam|colorado|boulder|rio|brazil|los angeles|boston|cambridge|pittsburgh|burlington|syracuse|miami|chicago|philadelphia|washington,?\s*d\.?c\.?|south hadley|joburg|johannesburg|gqeberha)\b/i;

/** Deterministic 32-bit PRNG (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Windowed Fisher-Yates: items only move inside their window, so the ranking roughly holds. */
function shuffleWindows(list, size, rnd) {
  for (let w = 0; w < list.length; w += size) {
    for (let i = Math.min(list.length, w + size) - 1; i > w; i -= 1) { const j = w + Math.floor(rnd() * (i - w + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  }
  return list;
}

export const PINNED_FIXED = 3;
/**
 * items: [{ line: { id, featured? } }]. No seed = the ranked order as is.
 * With a seed: the first 3 pinned Ladder posts stay put, the other pinned posts mix in windows of 6 (still above everything else),
 * and the ranked rest mixes in windows of 12. So every refresh opens on the same top of the Ladder but a different first screen below it.
 */
export function mixWithSeed(items, seed, windowSize = 12) {
  if (!seed) return items;
  const rnd = rng(seed);
  const pinned = items.filter((it) => it.line.featured), rest = items.filter((it) => !it.line.featured);
  const top = pinned.slice(0, PINNED_FIXED), more = shuffleWindows(pinned.slice(PINNED_FIXED), 6, rnd);
  return [...top, ...more, ...shuffleWindows(rest, windowSize, rnd)];
}

const cityOf = (line) => String((line && ((line.card && line.card.city) || line.city)) || "").toLowerCase();
const placeOf = (line) => String((line && ((line.card && line.card.place) || line.place)) || "");

export const isVideoLine = (line) => Boolean(line && ((line.card && line.card.video) || line.video));
export const isFestivalEvent = (line) => Boolean(line && (line.festivalEvent || (line.card && line.card.festivalEvent) || line.feed === "festival" || line.seedKind === "popup"));

/** True only when a post is located in the target town (default: New York City). */
export function isLocalAroundTown(line, town = DEFAULT_TOWN) {
  if (!line) return false;
  const c = cityOf(line);
  const place = placeOf(line);
  if (c) return c === town;
  if (OUTSIDE_NYC_RE.test(place)) return false;
  return town === "nyc" && NYC_PLACE_RE.test(place);
}

/** True when a post is a festival/event clearly outside the target town (e.g. Rhythm & Vines NZ, Accra Fashion Week). */
export function isOutOfTownFestival(line, town = DEFAULT_TOWN) {
  if (!line) return false;
  if (isLocalAroundTown(line, town)) return false;
  const id = String(line.id || "");
  const place = placeOf(line);
  const c = cityOf(line);
  const festLike = isFestivalEvent(line) || /seed-dn-fest-|seed-dn-detty-|seed-dn-world-|afrofuture|rhythm-vines|accra/i.test(id + " " + (line.username || ""));
  return Boolean(festLike && ((c && c !== town) || OUTSIDE_NYC_RE.test(place)));
}

/**
 * Freshness (Jesse, Dec 16 evening: "line ladder feed to be popping with the latest and the videos";
 * Dec 18: around-town NYC festivals & events lead fresh at the top).
 * Higher is fresher: recently posted or updated posts, and events coming up soonest. Far-future events score low.
 * Video posts get a large boost so they rise toward the top of their stretch of the feed.
 */
export function freshScore(line, now = Date.now(), town = DEFAULT_TOWN) {
  const H = 36e5, D = 24 * H;
  const posted = Date.parse(line.updatedAt || line.updated_at || line.createdAt || line.created_at || "") || now;
  const ageH = Math.max(0, (now - posted) / H);
  let s = 10 * Math.exp(-ageH / 72); // posted/updated recently
  const start = Date.parse((line.card && line.card.startsAt) || line.startsAt || "");
  if (Number.isFinite(start)) {
    const days = (start - now) / D;
    if (days >= -1) s += 8 * Math.exp(-Math.max(0, days) / 10); // coming up soonest
    else s -= 2;
  }
  if (isFestivalEvent(line) && isLocalAroundTown(line, town)) {
    const upcoming = !Number.isFinite(start) || (start - now) / D <= 21;
    s += upcoming ? 10 : 5;
  } else if (isOutOfTownFestival(line, town)) {
    s -= 8;
  }
  if (isVideoLine(line)) s += 12;
  return s;
}

/** Stable sort of a stretch by freshScore (ties keep the curated order). */
export function orderFresh(items, now = Date.now(), town = DEFAULT_TOWN) {
  return items.map((it, i) => ({ it, i, s: freshScore(it.line, now, town) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.it);
}

/**
 * Spread videos so each page of "page" has about the same share, and videos are spaced inside a page.
 * Keeps the relative order of videos and of non-videos.
 */
const clubOf = (line) => String((line && line.runclub && line.runclub.club) || (line && line.username) || "");
export const isRunClub = (line) => Boolean(line && String(line.id || "").startsWith("seed-run-"));

/** Round-robin run club videos by city, and never let one club take two slots in a row while another club is waiting. */
export function mixCities(vids) {
  const runs = vids.filter((it) => isRunClub(it.line)), others = vids.filter((it) => !isRunClub(it.line));
  if (runs.length < 2) return vids;
  const byCity = new Map();
  for (const it of runs) { const c = cityOf(it.line); if (!byCity.has(c)) byCity.set(c, []); byCity.get(c).push(it); }
  const mixed = [];
  while ([...byCity.values()].some((a) => a.length)) for (const a of byCity.values()) if (a.length) mixed.push(a.shift());
  // put the mixed run clubs back into the video slots they occupied, in mixed order
  let k = 0;
  const out = vids.map((it) => (isRunClub(it.line) ? mixed[k++] : it));
  return out.length === vids.length ? out : [...others, ...mixed];
}

/**
 * Videos per page: page 1 gets up to 6 (the 3 fixed pinned posts may already be videos), pages 2 and 3 up to 5, later pages
 * up to 3 while videos last. Inside a page the videos are spaced out. Relative order of videos and of other posts is kept.
 */
export const VIDEO_QUOTA = (p) => (p === 0 ? 6 : p <= 2 ? 5 : 3);
export function spreadVideos(items, page = PAGE_SIZE, area = null) {
  let vids = items.filter((it) => isVideoLine(it.line));
  const rest = items.filter((it) => !isVideoLine(it.line));
  if (!vids.length || !rest.length) return items;
  vids = mixCities(vids);
  if (area) vids = localFirst(vids, area);
  // Run club videos are new and should be seen: put them first among the videos, still mixed by city.
  vids = [...vids.filter((it) => isRunClub(it.line)), ...vids.filter((it) => !isRunClub(it.line))];
  const pages = Math.max(1, Math.ceil(items.length / page));
  const out = []; let vi = 0, ri = 0;
  for (let p = 0; p < pages && (vi < vids.length || ri < rest.length); p++) {
    const want = Math.min(vids.length - vi, VIDEO_QUOTA(p));
    const nRest = Math.min(rest.length - ri, page - want);
    const chunkV = vids.slice(vi, vi + want), chunkR = rest.slice(ri, ri + nRest);
    vi += want; ri += nRest;
    const total = chunkV.length + chunkR.length;
    let vUsed = 0, rUsed = 0;
    const chunk = [];
    for (let k = 0; k < total; k++) {
      const vTarget = Math.floor(((k + 1) * chunkV.length) / total);
      if (vUsed < vTarget && vUsed < chunkV.length) chunk.push(chunkV[vUsed++]);
      else if (rUsed < chunkR.length) chunk.push(chunkR[rUsed++]);
      else chunk.push(chunkV[vUsed++]);
    }
    out.push(...chunk);
  }
  out.push(...vids.slice(vi), ...rest.slice(ri));
  return out;
}

/**
 * The Ladder order for a seed:
 * - Fresh local around-town NYC festivals & events lead the very top of the Ladder (above older pinned posts).
 * - Pinned posts follow (first 3 fixed, rest mixed in windows of 6).
 * - The remaining feed is ordered freshest first, mixed per seed in windows of 12, with videos spread across every page.
 * Dedupe happens before this.
 */
export function freshLadder(items, seed, now = Date.now(), area = null) {
  const town = DEFAULT_TOWN;
  const localFestsRaw = items.filter((it) => !it.line.featured && isFestivalEvent(it.line) && isLocalAroundTown(it.line, town));
  const localIds = new Set(localFestsRaw.map((it) => it.line.id));
  const pinned = items.filter((it) => it.line.featured && !localIds.has(it.line.id));
  const rest = items.filter((it) => !it.line.featured && !localIds.has(it.line.id));

  let localFests = orderFresh(localFestsRaw, now, town);
  const topPinned = pinned.slice(0, PINNED_FIXED);
  let morePinned = orderFresh(pinned.slice(PINNED_FIXED), now, town);
  let body = orderFresh(rest, now, town);

  if (seed) {
    const rnd = rng(seed);
    if (localFests.length > 3) localFests = shuffleWindows(localFests, 6, rnd);
    morePinned = shuffleWindows(morePinned, 6, rnd);
    body = shuffleWindows(body, 12, rnd);
  }
  const below = spreadVideos([...morePinned, ...body], PAGE_SIZE, area);
  return [...localFests, ...topPinned, ...below];
}

/** Read cursor / limit / seed from the query, clamped. */
export function pageParams(searchParams) {
  const n = (k) => Number(searchParams.get(k));
  const limit = Math.min(Math.max(Math.floor(n("limit")) || 40, 1), PAGE_MAX);
  const cursor = Math.max(0, Math.min(Math.floor(n("cursor")) || 0, 100000));
  const seed = Math.floor(Math.abs(n("seed"))) % 4294967296 || 0;
  return { limit, cursor, seed };
}

/** One page of the ordered Ladder: dedupes by id first, then slices. */
export function pageOf(items, { cursor = 0, limit = PAGE_SIZE, seed = 0, now = Date.now(), area = null } = {}) {
  const seen = new Set();
  const deduped = items.filter((it) => { const id = it?.line?.id; if (!id || seen.has(id)) return false; seen.add(id); return true; });
  const order = freshLadder(deduped, seed, now, area);
  const page = order.slice(cursor, cursor + limit);
  return { page, nextCursor: cursor + limit < order.length ? cursor + limit : null, total: order.length };
}

/** Run club city tags by the viewer's metro (src/fs/location.ts METROS) or a plain city name. */
const METRO_CITY = { "metro:boston": "boston", "metro:nyc": "nyc", "metro:philly": "philly", "metro:dc": "dc", "metro:atl": "atlanta" };
const SCHOOL_METRO = { "boston-city": "metro:boston", mit: "metro:boston", harvard: "metro:boston", bu: "metro:boston", northeastern: "metro:boston", bc: "metro:boston", tufts: "metro:boston", brandeis: "metro:boston",
  "nyc-city": "metro:nyc", columbia: "metro:nyc", nyu: "metro:nyc", fordham: "metro:nyc", villanova: "metro:philly", "dc-city": "metro:dc", georgetown: "metro:dc", gwu: "metro:dc", emory: "metro:atl", uga: "metro:atl" };
const NAME_CITY = { boston: "boston", cambridge: "boston", "new york": "nyc", nyc: "nyc", brooklyn: "nyc", philadelphia: "philly", philly: "philly", washington: "dc", "washington dc": "dc", dc: "dc",
  chicago: "chicago", "los angeles": "la", la: "la", atlanta: "atlanta" };
/** The viewer's run club city from their saved location, school, or profile location text; null when unknown. */
export function viewerArea(user) {
  if (!user) return null;
  for (const v of [user.location, user.school]) {
    if (!v || typeof v !== "string") continue;
    const k = v.trim().toLowerCase();
    const metro = METRO_CITY[k] ? k : SCHOOL_METRO[k];
    if (metro && METRO_CITY[metro]) return METRO_CITY[metro];
    if (NAME_CITY[k]) return NAME_CITY[k];
    for (const [name, city] of Object.entries(NAME_CITY)) if (name.length > 3 && k.includes(name)) return city;
  }
  return null;
}
/** Light boost: the viewer's own city's first run club leads the run club videos; the others stay mixed by city behind it. */
export function localFirst(vids, area) {
  const i = vids.findIndex((it) => isRunClub(it.line) && cityOf(it.line) === area);
  if (i < 0) return vids;
  const first = vids.findIndex((it) => isRunClub(it.line));
  if (i === first) return vids;
  const out = vids.slice(); const [it] = out.splice(i, 1); out.splice(first, 0, it);
  return out;
}
