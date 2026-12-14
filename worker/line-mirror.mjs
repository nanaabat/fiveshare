/**
 * Recent public posts for celebrity and unclaimed profiles.
 * Instagram Graph API Business Discovery for the media, then the official oEmbed
 * for display. Permalink stays on every post. Off when IG_ACCESS_TOKEN and
 * IG_BUSINESS_ACCOUNT_ID are missing. Does not scrape instagram.com.
 */
import { mirrorSources } from "./line-sources.mjs";

const GRAPH = "https://graph.facebook.com/v21.0";
const TTL_MS = 60 * 60 * 1000;
const FAIL_TTL_MS = 15 * 60 * 1000;
const MAX_SOURCES = 6;
const MAX_EMBEDS = 4;

const memory = new Map();

export function mirrorEnabled(env) {
  return Boolean(env && env.IG_ACCESS_TOKEN && env.IG_BUSINESS_ACCOUNT_ID);
}

export function resetMirrorCache() {
  memory.clear();
}

function cacheGet(key, now) {
  const hit = memory.get(key);
  if (!hit) return undefined;
  if (now - hit.at > (hit.ok ? TTL_MS : FAIL_TTL_MS)) {
    memory.delete(key);
    return undefined;
  }
  return hit.value;
}

function cacheSet(key, value, ok, now) {
  memory.set(key, { at: now, value, ok });
}

export function sanitizeEmbed(html) {
  if (!html || !/instagram\.com/i.test(html)) return null;
  const stripped = String(html).replace(/<script[\s\S]*?<\/script>/gi, "").replace(/\son\w+=(?:"[^"]*"|'[^']*')/gi, "");
  if (/<script/i.test(stripped)) return null;
  return stripped;
}

/** One Business Discovery media item becomes a Line the ranker can score. */
export function mediaToLine(source, item) {
  const permalink = String(item?.permalink || "");
  if (!/^https:\/\/(www\.)?instagram\.com\//i.test(permalink)) return null;
  const type = item.media_type || item.mediaType;
  const image = type === "VIDEO" ? item.thumbnail_url || item.thumbnailUrl : item.media_url || item.mediaUrl;
  const caption = String(item.caption || "").replace(/\s+/g, " ").trim().slice(0, 240);
  const idPart = String(item.id || permalink).replace(/[^A-Za-z0-9]/g, "").slice(-24) || "post";
  return {
    id: "igm-" + source.id + "-" + idPart,
    userId: "src-" + source.id,
    world: source.id,
    school: source.id,
    username: source.id,
    name: source.name,
    body: caption ? caption + "\n" + permalink : permalink,
    image_url: image && /^https:\/\//i.test(image) ? image : null,
    createdAt: item.timestamp || new Date().toISOString(),
    created_at: item.timestamp || new Date().toISOString(),
    parentId: null,
    parent_id: null,
    eventId: null,
    event_id: null,
    likes: 0,
    omg: 0,
    reposts: 0,
    views: 0,
    seals: 0,
    addons: 0,
    forks: 0,
    liked: false,
    saved: false,
    omgByMe: false,
    repostedByMe: false,
    mirrored: true,
    external: true,
    feed: source.feed,
    adult: source.adult,
    permalink,
    unclaimed: source.claimed === false,
    verified: false,
  };
}

async function discoverMedia(source, env, fetchFn, now) {
  const key = "media:" + source.ig;
  const cached = cacheGet(key, now);
  if (cached !== undefined) return { media: cached, called: false };
  const fields = `business_discovery.username(${source.ig}){media.limit(6){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp}}`;
  const endpoint = `${GRAPH}/${encodeURIComponent(env.IG_BUSINESS_ACCOUNT_ID)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(env.IG_ACCESS_TOKEN)}`;
  try {
    const res = await fetchFn(endpoint, {});
    if (!res.ok) {
      cacheSet(key, [], false, now);
      return { media: [], called: true };
    }
    const json = await res.json();
    const data = json?.business_discovery?.media?.data;
    const media = Array.isArray(data) ? data : [];
    cacheSet(key, media, true, now);
    return { media, called: true };
  } catch {
    cacheSet(key, [], false, now);
    return { media: [], called: true };
  }
}

export async function oembedPost(permalink, env, fetchFn, now = Date.now()) {
  const key = "oembed:" + permalink;
  const cached = cacheGet(key, now);
  if (cached !== undefined) return cached;
  const url = new URL(GRAPH + "/instagram_oembed");
  url.searchParams.set("url", permalink);
  url.searchParams.set("omitscript", "true");
  if (env?.IG_ACCESS_TOKEN) url.searchParams.set("access_token", env.IG_ACCESS_TOKEN);
  try {
    const res = await fetchFn(url.toString(), {});
    if (!res.ok) {
      cacheSet(key, null, false, now);
      return null;
    }
    const json = await res.json();
    const html = sanitizeEmbed(json?.html);
    cacheSet(key, html, Boolean(html), now);
    return html;
  } catch {
    cacheSet(key, null, false, now);
    return null;
  }
}

/** Recent posts for mirrored sources. Empty when the Instagram env vars are missing. */
export async function mirrorPosts(env, opts = {}) {
  if (!mirrorEnabled(env)) return [];
  const fetchFn = opts.fetch || fetch;
  const now = opts.now || Date.now();
  const skip = opts.skipIds || new Set();
  const sources = (opts.sources || mirrorSources()).filter((s) => !skip.has(s.id));
  const lines = [];
  let calls = 0;
  for (const source of sources) {
    let media = cacheGet("media:" + source.ig, now);
    if (media === undefined) {
      if (calls >= MAX_SOURCES) continue;
      const found = await discoverMedia(source, env, fetchFn, now);
      if (found.called) calls += 1;
      media = found.media;
    }
    for (const item of media || []) {
      const line = mediaToLine(source, item);
      if (line) lines.push(line);
    }
  }
  return lines;
}

/** Official oEmbed HTML for posts that will be shown. CDN image URLs are not sent to the client. */
export async function attachEmbeds(lines, env, opts = {}) {
  const fetchFn = opts.fetch || fetch;
  const now = opts.now || Date.now();
  let calls = 0;
  for (const line of lines) {
    if (!line.mirrored || !line.permalink) continue;
    let html = cacheGet("oembed:" + line.permalink, now);
    if (html === undefined && calls < MAX_EMBEDS && mirrorEnabled(env)) {
      html = await oembedPost(line.permalink, env, fetchFn, now);
      calls += 1;
    }
    line.embedHtml = html || null;
    line.image_url = null;
    line.imageUrl = null;
  }
  return lines;
}
