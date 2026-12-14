/**
 * Source avatars via Meta's Instagram Graph API Business Discovery.
 * Reads profile_picture_url for a public professional account through the owner's own IG account.
 * Off when IG_ACCESS_TOKEN or IG_BUSINESS_ACCOUNT_ID is unset. Never scrapes instagram.com.
 * Does not replace a Line's post or event image.
 */
import handlesFile from "../config/line-instagram.json" with { type: "json" };

const GRAPH = "https://graph.facebook.com";
const VERSION = "v21.0";
/** profile_picture_url expires, so refresh a few times a day rather than storing it for good. */
const TTL_MS = 6 * 60 * 60 * 1000;
const FAIL_TTL_MS = 30 * 60 * 1000;
const MAX_CALLS = 6;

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

function profileOf(raw, handle) {
  const url = raw?.profile_picture_url || raw?.profilePictureUrl;
  if (!url || !/^https:\/\//i.test(url)) return null;
  return { url, permalink: `https://www.instagram.com/${handle}/` };
}

function cacheGet(handle, now) {
  const hit = memory.get(handle);
  if (!hit) return undefined;
  if (now - hit.at > (hit.ok ? TTL_MS : FAIL_TTL_MS)) {
    memory.delete(handle);
    return undefined;
  }
  return hit.profile;
}

function cacheSet(handle, profile, ok, now) {
  memory.set(handle, { at: now, profile, ok });
}

export function resetIgCache() {
  memory.clear();
}

async function discover(handle, env, fetchFn, now) {
  const cached = cacheGet(handle, now);
  if (cached !== undefined) return cached;
  const version = env.IG_GRAPH_VERSION || VERSION;
  const fields = `business_discovery.username(${handle}){username,profile_picture_url}`;
  const endpoint = `${GRAPH}/${version}/${encodeURIComponent(env.IG_BUSINESS_ACCOUNT_ID)}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(env.IG_ACCESS_TOKEN)}`;
  try {
    const res = await fetchFn(endpoint);
    if (!res.ok) {
      cacheSet(handle, null, false, now);
      return null;
    }
    const json = await res.json();
    const profile = profileOf(json?.business_discovery, handle);
    cacheSet(handle, profile, Boolean(profile), now);
    return profile;
  } catch {
    cacheSet(handle, null, false, now);
    return null;
  }
}

/** Use the source's Instagram profile picture as the Line card avatar. Post images are left alone. */
export async function attachInstagramAvatars(lines, env, opts = {}) {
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
    let profile = cacheGet(handle, now);
    if (profile === undefined) {
      if (calls >= MAX_CALLS) continue;
      calls += 1;
      profile = await discover(handle, env, fetchFn, now);
    }
    if (!profile) continue;
    for (const line of group) {
      line.avatar_url = profile.url;
      line.avatarUrl = profile.url;
      line.avatarPermalink = profile.permalink;
    }
  }
  return lines;
}
