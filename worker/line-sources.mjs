/** One registry for every Line source: schools, companies, students, venues, celebrities. */
import base from "../config/line-sources.json" with { type: "json" };
import eventSources from "../config/line-event-sources.json" with { type: "json" };

/** config/line-sources.json plus the December event and movie brands (config/line-event-sources.json). */
const file = { ...base, sources: [...(base.sources || []), ...(eventSources.sources || [])] };

const TYPES = new Set(["school", "company", "student/creator", "celebrity", "venue", "other"]);
const FEEDS = new Set(["sports", "brand", "celebrity"]);

export function sourceType(type) {
  const t = String(type || "").toLowerCase();
  if (t === "student" || t === "creator") return "student/creator";
  return TYPES.has(t) ? t : "other";
}

export function safeIg(handle) {
  const s = String(handle || "").replace(/^@/, "").trim();
  return /^[A-Za-z0-9._]{1,30}$/.test(s) ? s : null;
}

export function safeX(handle) {
  const s = String(handle || "").replace(/^@/, "").trim();
  return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s : null;
}

export function normalizeSource(hit) {
  if (!hit || !hit.id) return null;
  const feed = FEEDS.has(hit.feed) ? hit.feed : null;
  return {
    id: String(hit.id).toLowerCase(),
    type: sourceType(hit.type),
    name: String(hit.name || hit.id).toLowerCase(),
    ig: safeIg(hit.ig),
    avatar: typeof hit.avatar === "string" && /^\/line\/avatars\/[a-z0-9._-]+\.jpg$/.test(hit.avatar) ? hit.avatar : null,
    verified: hit.verified === true,
    x: safeX(hit.x),
    claimed: hit.claimed === false ? false : hit.claimed === true ? true : null,
    profile: Boolean(hit.profile),
    mirror: Boolean(hit.mirror),
    feed,
    adult: Boolean(hit.adult),
    officialDomain: typeof hit.officialDomain === "string" ? hit.officialDomain.toLowerCase().replace(/^@/, "") : null,
  };
}

export function sourceById(id, config = file) {
  const key = String(id || "").replace(/^@/, "").toLowerCase();
  if (!key) return null;
  const hit = (config.sources || []).find((s) => String(s.id || "").toLowerCase() === key);
  return normalizeSource(hit);
}

/** Match a Line to a source by school, world, or username. Account data is not rewritten. */
export function sourceFor(line, config = file) {
  const keys = [line?.school, line?.world, line?.username, line?.userId].map((k) => String(k || "").toLowerCase()).filter(Boolean);
  for (const key of keys) {
    const hit = sourceById(key, config);
    if (hit) return hit;
  }
  return null;
}

/** Sources whose recent public Instagram posts can appear on Line. */
export function mirrorSources(config = file) {
  return (config.sources || []).map(normalizeSource).filter((s) => s && s.profile && s.mirror && s.ig && s.claimed === false);
}

export function profileSources(config = file) {
  return (config.sources || []).map(normalizeSource).filter((s) => s && s.profile);
}
