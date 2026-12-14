/**
 * Recent public photos via Meta's Instagram Graph API Business Discovery.
 * Reads a business/creator account through the owner's own IG professional account.
 * Off when IG_ACCESS_TOKEN or IG_BUSINESS_ACCOUNT_ID is unset. Never scrapes instagram.com.
 */
import handlesFile from "../config/line-instagram.json" with { type: "json" };
import { aesthetic } from "./line-curate.mjs";

const GRAPH = "https://graph.facebook.com";
const VERSION = "v21.0";
const TTL_MS = 30 * 60 * 1000;
const FAIL_TTL_MS = 10 * 60 * 1000;
const MAX_CALLS = 6;
const STOP = new Set(["the", "a", "an", "at", "of", "and", "for", "with", "from", "to", "in", "on", "vs", "mens", "womens"]);

const memory = new Map();

export function igEnabled(env) {
  return Boolean(env && env.IG_ACCESS_TOKEN && env.IG_BUSINESS_ACCOUNT_ID);
}

export function safeHandle(handle) {
  const s = String(handle || "").replace(/^@/, "").trim();
  return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s : null;
}

export function handleFor(line, config = handlesFile) {
  const keys = [line.school, line.world, line.username].map((k) => String(k || "").toLowerCase()).filter(Boolean);
  for (const key of keys) {
    const row = config.sources?.[key];
    const handle = safeHandle(row?.handle);
    if (handle) return handle;
  }
  return null;
}

function tokens(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
}

function titleOf(line) {
  return String(line.body || "").split("\n")[0];
}

/** Pick a recent image whose caption shares words with the Line, and whose URL passes the aesthetic check. */
export function pickMedia(media, line) {
  const want = new Set(tokens(titleOf(line)));
  if (!want.size) return null;
  let best = null;
  let bestScore = 0;
  for (const item of media || []) {
    const type = item.media_type || item.mediaType;
    const url = type === "VIDEO" ? item.thumbnail_url || item.thumbnailUrl : item.media_url || item.mediaUrl;
    const permalink = item.permalink;
    if (!url || !permalink || !/^https:\/\/(www\.)?instagram\.com\//i.test(permalink)) continue;
    if (aesthetic({ imageUrl: url }).hide) continue;
    const score = tokens(item.caption).reduce((n, w) => n + (want.has(w) ? 1 : 0), 0);
    const need = want.size <= 2 ? 1 : 2;
    if (score >= need && score > bestScore) {
      best = { url, permalink, score };
      bestScore = score;
    }
  }
  return best;
}

function cacheGet(handle, now) {
  const hit = memory.get(handle);
  if (!hit) return undefined;
  if (now - hit.at > (hit.ok ? TTL_MS : FAIL_TTL_MS)) {
    memory.delete(handle);
    return undefined;
  }
  return hit.media;
}

function cacheSet(handle, media, ok, now) {
  memory.set(handle, { at: now, media, ok });
}

export function resetIgCache() {
  memory.clear();
}

async function discover(handle, env, fetchFn, now) {
  const cached = cacheGet(handle, now);
  if (cached !== undefined) return cached;
  const version = env.IG_GRAPH_VERSION || VERSION;
  const fields = `business_discovery.username(${handle}){media.limit(12){caption,media_type,media_url,thumbnail_url,permalink,timestamp}}`;
  const endpoint = `${GRAPH}/${version}/${encodeURIComponent(env.IG_BUSINESS_ACCOUNT_ID)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(env.IG_ACCESS_TOKEN)}`;
  try {
    const res = await fetchFn(endpoint);
    if (!res.ok) {
      cacheSet(handle, [], false, now);
      return [];
    }
    const json = await res.json();
    const data = json?.business_discovery?.media?.data;
    const media = Array.isArray(data) ? data : [];
    cacheSet(handle, media, true, now);
    return media;
  } catch {
    cacheSet(handle, [], false, now);
    return [];
  }
}

/** Swap in a matching Instagram photo when the feature is configured. Existing images stay otherwise. */
export async function attachInstagramImages(lines, env, opts = {}) {
  if (!igEnabled(env)) return lines;
  const fetchFn = opts.fetch || fetch;
  const now = opts.now || Date.now();
  const groups = new Map();
  for (const line of lines) {
    const handle = handleFor(line);
    if (!handle) continue;
    if (!groups.has(handle)) groups.set(handle, []);
    groups.get(handle).push(line);
  }
  let calls = 0;
  for (const [handle, group] of groups) {
    let media = cacheGet(handle, now);
    if (media === undefined) {
      if (calls >= MAX_CALLS) continue;
      calls += 1;
      media = await discover(handle, env, fetchFn, now);
    }
    for (const line of group) {
      const pick = pickMedia(media, line);
      if (!pick) continue;
      line.image_url = pick.url;
      line.imageUrl = pick.url;
      line.imagePermalink = pick.permalink;
      if (line.curation) line.curation = { ...line.curation, reason: line.curation.reason + " · instagram photo from @" + handle };
    }
  }
  return lines;
}
