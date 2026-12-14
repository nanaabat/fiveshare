/**
 * Line avatars from official profile APIs, then the plain black-person fallback.
 * Instagram Graph API Business Discovery (profile_picture_url) first, then
 * X API v2 users/by/username (profile_image_url, _normal swapped for _400x400).
 * Off for a network when its env vars are missing. Never scrapes instagram.com or x.com.
 * Does not replace a Line's post or event image.
 */
import { safeIg, safeX, sourceFor } from "./line-sources.mjs";

const IG_GRAPH = "https://graph.facebook.com";
const IG_VERSION = "v21.0";
const X_API = "https://api.x.com/2/users/by/username";
const TTL_MS = 6 * 60 * 60 * 1000;
const FAIL_TTL_MS = 30 * 60 * 1000;
const MAX_CALLS = 6;

const memory = new Map();

export function avatarProviders(env) {
  return {
    ig: Boolean(env && env.IG_ACCESS_TOKEN && env.IG_BUSINESS_ACCOUNT_ID),
    x: Boolean(env && env.X_BEARER_TOKEN),
  };
}

/** X returns a small _normal file. The larger public variant is _400x400. */
export function xImageUrl(url) {
  if (!url || !/^https:\/\//i.test(url)) return null;
  return String(url).replace("_normal", "_400x400");
}

function cacheGet(key, now) {
  const hit = memory.get(key);
  if (!hit) return undefined;
  if (now - hit.at > (hit.ok ? TTL_MS : FAIL_TTL_MS)) {
    memory.delete(key);
    return undefined;
  }
  return hit.profile;
}

function cacheSet(key, profile, ok, now) {
  memory.set(key, { at: now, profile, ok });
}

export function resetAvatarCache() {
  memory.clear();
}

async function discoverIg(handle, env, fetchFn, now) {
  const key = "ig:" + handle;
  const cached = cacheGet(key, now);
  if (cached !== undefined) return { profile: cached, called: false };
  const version = env.IG_GRAPH_VERSION || IG_VERSION;
  const fields = `business_discovery.username(${handle}){username,profile_picture_url}`;
  const endpoint = `${IG_GRAPH}/${version}/${encodeURIComponent(env.IG_BUSINESS_ACCOUNT_ID)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(env.IG_ACCESS_TOKEN)}`;
  try {
    const res = await fetchFn(endpoint, {});
    if (!res.ok) {
      cacheSet(key, null, false, now);
      return { profile: null, called: true };
    }
    const json = await res.json();
    const url = json?.business_discovery?.profile_picture_url;
    const profile = url && /^https:\/\//i.test(url) ? { url, permalink: `https://www.instagram.com/${handle}/`, from: "instagram" } : null;
    cacheSet(key, profile, Boolean(profile), now);
    return { profile, called: true };
  } catch {
    cacheSet(key, null, false, now);
    return { profile: null, called: true };
  }
}

async function discoverX(handle, env, fetchFn, now) {
  const key = "x:" + handle;
  const cached = cacheGet(key, now);
  if (cached !== undefined) return { profile: cached, called: false };
  const endpoint = `${X_API}/${encodeURIComponent(handle)}?user.fields=profile_image_url`;
  try {
    const res = await fetchFn(endpoint, { headers: { Authorization: "Bearer " + env.X_BEARER_TOKEN } });
    if (!res.ok) {
      cacheSet(key, null, false, now);
      return { profile: null, called: true };
    }
    const json = await res.json();
    const url = xImageUrl(json?.data?.profile_image_url);
    const profile = url ? { url, permalink: `https://x.com/${handle}`, from: "x" } : null;
    cacheSet(key, profile, Boolean(profile), now);
    return { profile, called: true };
  } catch {
    cacheSet(key, null, false, now);
    return { profile: null, called: true };
  }
}

function applyProfile(group, profile) {
  for (const line of group) {
    if (profile) {
      line.avatar_url = profile.url;
      line.avatarUrl = profile.url;
      line.avatarPermalink = profile.permalink;
      line.avatarFrom = profile.from;
    } else {
      line.avatar_url = null;
      line.avatarUrl = null;
      line.avatarPermalink = null;
      line.avatarFrom = null;
    }
  }
}

/**
 * Resolve each source avatar: Instagram, then X, then no picture so the Line page
 * draws the black person with no circle. A missing token skips that network only.
 */
export async function attachSourceAvatars(lines, env, opts = {}) {
  const fetchFn = opts.fetch || fetch;
  const now = opts.now || Date.now();
  const on = avatarProviders(env);
  const groups = new Map();
  for (const line of lines) {
    const source = sourceFor(line);
    if (source) line.source = { id: source.id, type: source.type, name: source.name };
    if (!source || (!on.ig && !on.x)) continue;
    const ig = on.ig ? source.ig : null;
    const x = on.x ? source.x : null;
    if (!ig && !x) continue;
    if (!groups.has(source.id)) groups.set(source.id, { ig, x, lines: [] });
    groups.get(source.id).lines.push(line);
  }
  let calls = 0;
  for (const { ig, x, lines: group } of groups.values()) {
    let profile = null;
    let igSettled = !ig;
    let xSettled = !x;
    if (ig) {
      const cached = cacheGet("ig:" + ig, now);
      if (cached !== undefined) {
        profile = cached;
        igSettled = true;
      } else if (calls < MAX_CALLS) {
        const found = await discoverIg(ig, env, fetchFn, now);
        if (found.called) calls += 1;
        profile = found.profile;
        igSettled = true;
      }
    }
    if (!profile && x) {
      const cached = cacheGet("x:" + x, now);
      if (cached !== undefined) {
        profile = cached;
        xSettled = true;
      } else if (calls < MAX_CALLS) {
        const found = await discoverX(x, env, fetchFn, now);
        if (found.called) calls += 1;
        profile = found.profile;
        xSettled = true;
      }
    }
    if (profile || (igSettled && xSettled)) applyProfile(group, profile);
  }
  return lines;
}
