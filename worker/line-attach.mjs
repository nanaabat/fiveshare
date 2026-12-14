/**
 * What a real person can attach to their own Line so it gets the same buttons as seeded posts:
 * an event or game (Tap In), a restaurant (Join + Reserve), or a trailer/video (Watch together).
 * Stored in its own table (created on first use) so line_posts stays unchanged.
 */
/** Caption limits: a Line with a photo or video gets one short line above the media; text-only Lines get more room. Longer goes in follow-up lines (Add on / Seal). */
export const LINE_LIMITS = Object.freeze({ media: 80, text: 280 });
const KINDS = new Set(["event", "game", "restaurant", "trailer"]);
const https = (v, max = 500) => (typeof v === "string" && /^https:\/\/[^\s<>"]+$/i.test(v.trim()) && v.trim().length <= max ? v.trim() : null);
const text = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

export function youtubeId(url) {
  const m = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i.exec(String(url || ""));
  return m ? m[1] : null;
}

export function videoFrom(url) {
  const u = https(url);
  if (!u) return null;
  const yt = youtubeId(u);
  if (yt) return { provider: "youtube", id: yt, url: "https://www.youtube.com/watch?v=" + yt };
  if (/^https:\/\/(www\.)?instagram\.com\/(p|reel)\//i.test(u)) return { provider: "instagram", id: null, url: u };
  if (/^https:\/\/(www\.|vm\.)?tiktok\.com\//i.test(u) || /^https:\/\/(x|twitter)\.com\//i.test(u)) return { provider: "link", id: null, url: u };
  return { provider: "link", id: null, url: u };
}

/** Clean an attach object from the composer. Returns null (none), undefined (invalid), or the clean object. */
export function cleanAttach(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "object") return undefined;
  const kind = String(raw.kind || "").toLowerCase();
  if (!KINDS.has(kind)) return undefined;
  const title = text(raw.title, 80);
  if (title.length < 2) return undefined;
  const startsAt = typeof raw.startsAt === "string" && !Number.isNaN(Date.parse(raw.startsAt)) ? new Date(raw.startsAt).toISOString() : null;
  const out = { kind, title, place: text(raw.place, 80) || null, startsAt, link: https(raw.link), reserveUrl: kind === "restaurant" ? https(raw.reserveUrl) : null, video: raw.videoUrl ? videoFrom(raw.videoUrl) : null };
  if (raw.videoUrl && !out.video) return undefined;
  if (kind === "trailer" && !out.video) return undefined;
  return out;
}

/** The card shape the client renders (same as seeded posts). */
export function attachCard(postId, a) {
  if (!a) return null;
  const actions = a.kind === "restaurant" ? ["join"].concat(a.reserveUrl ? ["reserve"] : []) : a.kind === "trailer" ? ["watch"] : ["tapin"].concat(a.video ? ["watch"] : []);
  return { kind: a.kind, title: a.title, startsAt: a.startsAt, endsAt: null, place: a.place, city: null, sourceUrl: a.link, actions, reserveUrl: a.reserveUrl, reserveAlt: [], imageCredit: null, video: a.video, igPosts: [], tapinId: "ln:" + postId, roomId: "room:watch:" + postId };
}

async function ensure(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS line_attach (post_id TEXT PRIMARY KEY, kind TEXT NOT NULL, json TEXT NOT NULL, created_at TEXT NOT NULL)").run();
}

export async function saveAttach(env, postId, a) {
  if (!a) return;
  await ensure(env);
  await env.DB.prepare("INSERT OR REPLACE INTO line_attach (post_id, kind, json, created_at) VALUES (?1, ?2, ?3, ?4)").bind(postId, a.kind, JSON.stringify(a), new Date().toISOString()).run();
}

/** Adds card to each row that has an attachment. Quietly does nothing before the table exists. */
export async function withAttachments(env, rows) {
  const ids = rows.filter((r) => r && r.id && !r.card).map((r) => r.id).slice(0, 100);
  if (!ids.length || !env?.DB) return rows;
  try {
    const ph = ids.map((_, i) => "?" + (i + 1)).join(",");
    const r = await env.DB.prepare("SELECT post_id, json FROM line_attach WHERE post_id IN (" + ph + ")").bind(...ids).all();
    const map = new Map((r.results || []).map((x) => [x.post_id, JSON.parse(x.json)]));
    return rows.map((row) => (map.has(row.id) ? { ...row, card: attachCard(row.id, map.get(row.id)) } : row));
  } catch {
    return rows;
  }
}
