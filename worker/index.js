import { handleDine, sendDueReminders, dineEventEnd } from "./dine-plans.mjs";
import { pageOf, pageParams, viewerArea } from "./line-page.mjs";
import { curateLadder } from "./line-curate.mjs";
import { attachSourceAvatars } from "./line-avatars.mjs";
import { mirrorPosts, attachEmbeds, mirrorEnabled } from "./line-mirror.mjs";
import { adminSourceBoard, approvedClaim, buildClaim, buildOutreachClaim, buildTakedown, reviewRequest, saveRequest, sourceForRoute } from "./line-claims.mjs";
import { sourceById } from "./line-sources.mjs";
import { seedLines, seedById, seedThread, hiddenSeeds, isSeedId } from "./line-seed.mjs";
import { syncLiveLadder } from "./line-live.mjs";
import { cleanAttach, saveAttach, withAttachments } from "./line-attach.mjs";
import { LINE_LIMITS, mediaCaptionOk } from "./line-rules.mjs";
import { handleChains } from "./line-chains.mjs";
import { worldFeed, WORLDS } from "./line-worlds.mjs";
import worldsSnapshot from "../config/line-worlds-snapshot.json" with { type: "json" };
import { handleEventChains, attachEventChains, onTapOut } from "./event-chains.mjs";
import { handleChainMedia } from "./chains-media.mjs";
import { handleSharedChains } from "./chains-shared.mjs";
import { ensureMembers, inviteGate, chainRootOf, UNAVAILABLE } from "./line-invite.mjs";
import { BOT_UA, isBot, lineVisibility, lineMeta, profileMeta, placeMeta, genericMeta, shareHtml, lineCard, profileCard } from "./share-meta.mjs";
import { renderCard, avatarData } from "./og-render.mjs";
import { buildWrapped, parseWrappedQuery, wrappedOpen } from "./wrapped.mjs";
import { validateBirthday, validateSex, passwordProblem, needsProfile } from "./auth-rules.mjs";

// fiveshare-api: sign-in, RSVP, event chat, Rooms, the Line (Ladder / Worlds / Yours / Chains / Drop),
// activity recording and an admin dashboard for https://five.omanano.com
// Cloudflare Worker bound to D1 database "fiveshare-db" as env.DB.
const SCHOOL_RE = /^[a-z0-9-]{2,32}$/;
const LOC_RE = /^[a-z0-9:-]{2,48}$/; // "mit" (campus) or "metro:boston" (city / area)
const cleanLoc = (v) => (v === null || v === "" ? null : typeof v === "string" && LOC_RE.test(v.trim().toLowerCase()) ? v.trim().toLowerCase() : undefined);
const ADMIN_EMAILS = new Set(["turkson.nanaabaa@gmail.com", "nanaabaaturkson@gmail.com"]);
const ITER = 100000; // Workers' PBKDF2 maximum
const SESSION_DAYS = 30;
const enc = new TextEncoder();
const isAdminEmail = (e) => ADMIN_EMAILS.has(String(e || "").trim().toLowerCase());

function corsOrigin(origin) {
  if (!origin) return null;
  try {
    const u = new URL(origin);
    if (u.protocol === "https:" && (u.hostname === "five.omanano.com" || u.hostname === "fiveshare.pages.dev" || u.hostname.endsWith(".fiveshare.pages.dev"))) return origin; // five.omanano.com is the canonical site; fiveshare.pages.dev (and its previews) stay allowed so the old host and rollbacks keep working
    if ((u.protocol === "http:" || u.protocol === "https:") && (u.hostname === "localhost" || u.hostname === "127.0.0.1")) return origin;
  } catch {}
  return null;
}
function headers(req, extra = {}) {
  const h = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", Vary: "Origin", ...extra };
  const o = corsOrigin(req.headers.get("Origin"));
  if (o) {
    h["Access-Control-Allow-Origin"] = o;
    h["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}
const json = (req, data, status = 200) => new Response(JSON.stringify(data), { status, headers: headers(req) });
// extra: machine-readable { code, field } so the app can put the message on the right step.
const fail = (req, status, error, extra) => json(req, extra ? { error, ...extra } : { error }, status);

const b64 = (buf) => { let s = ""; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const randomToken = (n = 32) => { const a = crypto.getRandomValues(new Uint8Array(n)); return [...a].map((x) => x.toString(16).padStart(2, "0")).join(""); };
const nowIso = () => new Date().toISOString();

async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256);
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await pbkdf2(password, salt, ITER);
  return "pbkdf2_sha256$" + ITER + "$" + b64(salt) + "$" + b64(bits);
}
async function verifyPassword(password, stored) {
  const [alg, iter, salt, hash] = String(stored).split("$");
  if (alg !== "pbkdf2_sha256") return false;
  const bits = new Uint8Array(await pbkdf2(password, unb64(salt), Number(iter)));
  const want = unb64(hash);
  if (bits.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ want[i];
  return diff === 0;
}
// Verified against when the account does not exist, so "no such account" and "wrong password" take the same time.
let dummyHash = null;
async function burnVerify(password) { dummyHash = dummyHash || hashPassword("not-a-real-password-" + randomToken(8)); await verifyPassword(password, await dummyHash); }
async function sha(s) { const d = await crypto.subtle.digest("SHA-256", enc.encode(s)); return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join(""); }

async function body(req, max = 8192) {
  const len = Number(req.headers.get("Content-Length") || 0);
  if (len > max) return null;
  try { const t = await req.text(); if (t.length > max) return null; const v = JSON.parse(t); return v && typeof v === "object" ? v : null; } catch { return null; }
}
/* ------------------------------------------------ user-created events (Create Event station) */
const UE_SELECT = "SELECT e.*, u.name AS host_name, u.username AS host_username, u.avatar_url AS host_avatar, u.school AS host_school, tm.kind AS tm_kind, tm.provider AS tm_provider, tm.media_type AS tm_media_type, tm.media_url AS tm_media_url, tm.embed_url AS tm_embed_url, tm.art_url AS tm_art, tm.game AS tm_game, tm.platform AS tm_platform, tm.crew AS tm_crew, tm.invite_code AS tm_code, tm.link AS tm_link, tm.chain_root AS tm_root FROM user_events e JOIN users u ON u.id = e.user_id LEFT JOIN tapin_meta tm ON tm.event_id = e.id ";
const shapeUE = (origin) => (r) => ({
  id: r.id, title: r.title, school: r.school_id || r.host_school || "other", sub: null, start: r.start_iso, end: r.end_iso || null, allDay: false,
  location: [r.venue, r.location_label].filter(Boolean).join(" · ") || null, category: r.category || "Student event", snippet: r.description || "", url: r.url || null, img: null,
  imageUrl: imgUrl(origin, "event-image", r.id, r.image_url), own: true, userEvent: true, price: r.price || null, createdAt: r.created_at,
  host: { name: r.host_name, username: r.host_username, avatarUrl: imgUrl(origin, "avatar", r.user_id, r.host_avatar), school: r.host_school },
  tapin: r.tm_kind ? { kind: r.tm_kind, provider: r.tm_provider, mediaType: r.tm_media_type, mediaUrl: r.tm_media_url, embedUrl: r.tm_embed_url, art: r.tm_art, game: r.tm_game, platform: r.tm_platform, crew: r.tm_crew, inviteCode: r.tm_code, link: r.tm_link, chainRoot: r.tm_root } : null,
});
async function createUserEvent(req, env, user, origin) {
  const b = await body(req, 420000);
  if (!b) return fail(req, 400, "Invalid JSON body (poster must be under ~300KB)");
  const title = cleanText(b.title, 140);
  if (title.length < 3 || title.length > 140) return fail(req, 400, "Give your event a title (3–140 characters)");
  const st = Date.parse(b.start);
  if (isNaN(st)) return fail(req, 400, "Pick a date and time");
  if (st < Date.now() - 3600e3 || st > Date.now() + 400 * 864e5) return fail(req, 400, "Pick an upcoming date (within a year)");
  let en = b.end ? Date.parse(b.end) : NaN;
  if (b.end && (isNaN(en) || en <= st)) return fail(req, 400, "End time must be after the start");
  const school = typeof b.school === "string" && /^[a-z0-9-]{2,32}$/.test(b.school) ? b.school : user.school || null;
  const url = typeof b.url === "string" && b.url.trim() ? b.url.trim().slice(0, 500) : null;
  if (url && !/^https:\/\/[^\s<>"]+$/.test(url)) return fail(req, 400, "Links must start with https://");
  const image = cleanImage(b.image ?? null, 300000);
  if (image === undefined) return fail(req, 400, "Poster must be a JPEG/PNG/WebP under ~300KB");
  if (limited("ue:" + user.id, 6)) return fail(req, 429, "Slow down a little");
  const id = "ue-" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  await env.DB.prepare("INSERT INTO user_events (id, user_id, title, start_iso, end_iso, school_id, location_label, venue, category, price, description, url, image_url, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)")
    .bind(id, user.id, title, new Date(st).toISOString(), isNaN(en) ? null : new Date(en).toISOString(), school, cleanText(b.locationLabel, 80) || null, cleanText(b.venue, 140) || null,
      cleanText(b.category, 40) || null, cleanText(b.price, 20) || null, cleanText(b.description, 2000) || null, url, image, nowIso()).run();
  await logActivity(env, "event_create", user, id, { title, school });
  const r = await env.DB.prepare(UE_SELECT + "WHERE e.id = ?1").bind(id).first();
  return json(req, { event: shapeUE(origin)(r) }, 201);
}

const cleanEmail = (v) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const cleanBio = (v) => (v === null || v === "" ? null : typeof v === "string" ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 161) : undefined);
const cleanName = (v) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim() : "");
const cleanText = (v, n) => (typeof v === "string" ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, n + 1) : "");
const EVENT_ID = /^[A-Za-z0-9_:-]{1,64}$/;
// Instagram-style handles: lowercase letters, numbers, periods, underscores; 1-30 chars; no leading/trailing/consecutive periods.
const USERNAME = /^(?!\.)(?!.*\.\.)(?!.*\.$)[a-z0-9_.]{1,30}$/;
const USERNAME_MSG = "Usernames use letters, numbers, periods and underscores (max 30), with no leading, trailing or double periods";
const RESERVED_NAMES = new Set(["admin", "api", "five", "support", "help", "root", "me", "u", "tap", "settings", "aba", "turkson", "esi", "doud", "dood", "ooo", "nana", "nanaaba"]);
// Reserved handles for Samuel. Where an owner is listed, only that account may switch to the handle; the others are closed to everyone except whoever already holds them.
const SAMUEL = ["turksongroup@gmail.com", "turkson.nanaabaa@gmail.com"];
const RESERVED_OWNERS = { aba: SAMUEL, nanaaba: SAMUEL, turkson: SAMUEL, esi: SAMUEL, doud: SAMUEL, dood: SAMUEL, ooo: SAMUEL, nana: SAMUEL };
async function reservedBlocked(env, h, userId) {
  if (!h || !RESERVED_NAMES.has(h)) return false;
  if (userId) { const cur = await env.DB.prepare("SELECT lower(username) AS u, lower(email) AS e FROM users WHERE id = ?1").bind(userId).first(); if (cur && (cur.u === h || (RESERVED_OWNERS[h] || []).includes(cur.e))) return false; }
  return true;
}
async function usernameState(env, raw, selfId) {
  const h = String(raw || "").trim().replace(/^@/, "").toLowerCase();
  if (!h) return { valid: false, available: false, reason: "Pick a username" };
  if (!USERNAME.test(h)) return { valid: false, available: false, reason: USERNAME_MSG };
  const reservedProfile = sourceById(h);
  if (reservedProfile?.profile && reservedProfile.claimed === false && !(await approvedClaim(env, h))) return { valid: true, available: false, username: h, reason: "@" + h + " is reserved until that profile is claimed" };
  const row = await env.DB.prepare("SELECT id FROM users WHERE lower(username) = ?1").bind(h).first();
  const own = Boolean(row && selfId && row.id === selfId);
  if (RESERVED_NAMES.has(h) && !own && (await reservedBlocked(env, h, selfId))) return { valid: true, available: false, username: h, reason: "@" + h + " is taken" };
  const free = !row || own;
  return { valid: true, available: Boolean(free), username: h, reason: free ? null : "@" + h + " is taken" };
}
async function usernameSuggestions(env, base) {
  const b = String(base || "").toLowerCase().replace(/[^a-z0-9_.]/g, "").replace(/\.{2,}/g, ".").replace(/^\.+|\.+$/g, "").slice(0, 24) || "five";
  const cands = [b + "_", b + ".five", b + "1", b + "_" + (new Date().getFullYear() % 100), b + "2", b + "_x", "the." + b, b + "." + Math.floor(Math.random() * 90 + 10)].filter((c) => USERNAME.test(c) && !RESERVED_NAMES.has(c));
  const out = [];
  for (const c of cands) { if (out.length >= 4) break; const row = await env.DB.prepare("SELECT 1 AS x FROM users WHERE lower(username) = ?1").bind(c).first(); if (!row) out.push(c); }
  return out;
}
const WORLD = /^[a-z0-9-]{2,32}$/;
const DATA_IMG = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

/** Avatar / image value: a small data URL (<= limit chars) or an https URL. Returns undefined when invalid. */
function cleanImage(v, limit) {
  if (v === null || v === "") return null;
  if (typeof v !== "string") return undefined;
  if (v.startsWith("data:")) return v.length <= limit && DATA_IMG.test(v) ? v : undefined;
  try { const u = new URL(v); return u.protocol === "https:" && v.length <= 600 ? v : undefined; } catch { return undefined; }
}
const imgUrl = (origin, kind, id, v) => (!v ? null : v.startsWith("data:") ? origin + "/api/" + kind + "/" + encodeURIComponent(id) + "?v=" + v.length.toString(36) + v.slice(-8).replace(/[^A-Za-z0-9]/g, "") : v);
const profile = (u, origin) => ({ id: u.id, email: u.email, name: u.name, school: u.school, username: u.username || null, avatarUrl: imgUrl(origin, "avatar", u.id, u.avatar_url), location: u.location || null, bio: u.bio || null, createdAt: u.created_at, isAdmin: isAdminEmail(u.email), verified: Boolean(u.verified), verifiedType: u.verified ? (u.verified_type || "school") : null, eduConfirmed: Boolean(u.edu_confirmed), showSchool: Boolean(u.edu_confirmed && u.show_school),
  // Owner-only: profile() is called for the signed-in user's own row and never for anyone else. Public routes select their own explicit columns.
  birthday: u.birthday || null, sex: u.sex || null, sexOther: u.sex_other || null, needsProfile: needsProfile(u) });

async function newSession(env, userId) {
  const token = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?1, ?2, ?3)").bind(token, userId, expires).run();
  return { token, expiresAt: expires };
}
async function currentUser(req, env) {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.get("Authorization") || "");
  if (!m) return null;
  const row = await env.DB.prepare("SELECT u.id, u.email, u.name, u.school, u.username, u.avatar_url, u.verified, u.verified_type, u.edu_confirmed, u.show_school, u.location, u.bio, u.created_at, u.birthday, u.sex, u.sex_other, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?1").bind(m[1]).first();
  if (!row) return null;
  if (row.expires_at < nowIso()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token = ?1").bind(m[1]).run();
    return null;
  }
  // Sliding session: anyone who keeps using five stays signed in. One write per ~10 days at most.
  if (row.expires_at < new Date(Date.now() + (SESSION_DAYS - 10) * 864e5).toISOString()) {
    row.expires_at = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
    try { await env.DB.prepare("UPDATE sessions SET expires_at = ?1 WHERE token = ?2").bind(row.expires_at, m[1]).run(); } catch {}
  }
  return { ...row, token: m[1] };
}

/** Server-side activity record. Never receives passwords, hashes or tokens. */
async function logActivity(env, type, user, targetId, meta) {
  try {
    await env.DB.prepare("INSERT INTO activity_log (id, event_type, user_id, school, target_id, metadata_json, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
      .bind(crypto.randomUUID(), type, user ? user.id : null, user ? user.school : (meta && meta.school) || null, targetId || null, meta ? JSON.stringify(meta).slice(0, 2000) : null, nowIso()).run();
  } catch {}
}
const hits = new Map();
function limited(key, max, windowMs = 60000) {
  const t = Date.now();
  const h = hits.get(key) || { n: 0, t };
  if (t - h.t > windowMs) { h.n = 0; h.t = t; }
  h.n += 1; hits.set(key, h);
  if (hits.size > 5000) hits.clear();
  return h.n > max;
}

async function social(env, eventId, user, origin) {
  const [count, attendees, messages, mine] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM rsvps WHERE event_id = ?1").bind(eventId),
    env.DB.prepare("SELECT u.id, u.name, u.school, u.username, u.avatar_url FROM rsvps r JOIN users u ON u.id = r.user_id WHERE r.event_id = ?1 ORDER BY r.created_at ASC LIMIT 50").bind(eventId),
    env.DB.prepare("SELECT * FROM (SELECT m.id, m.user_id AS userId, u.name, u.school, u.username, u.avatar_url, m.body, m.created_at AS createdAt FROM messages m JOIN users u ON u.id = m.user_id WHERE m.event_id = ?1 ORDER BY m.created_at DESC LIMIT 100) ORDER BY createdAt ASC").bind(eventId),
    env.DB.prepare("SELECT 1 AS yes FROM rsvps WHERE event_id = ?1 AND user_id = ?2").bind(eventId, user ? user.id : ""),
  ]);
  const face = (r) => { const { avatar_url, ...rest } = r; return { ...rest, avatarUrl: imgUrl(origin, "avatar", r.userId || r.id, avatar_url) }; };
  return { eventId, goingCount: count.results[0]?.n ?? 0, attendees: attendees.results.map(face), messages: messages.results.map(face), isGoing: Boolean(user && mine.results.length) };
}

/* ------------------------------------------------------------------ the Line */
async function lineEngagement(env, id, user) {
  const me = user ? user.id : "";
  const r = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM line_likes WHERE post_id = ?1) AS loves, (SELECT COUNT(*) FROM line_omg WHERE post_id = ?1) AS omg, (SELECT COUNT(*) FROM line_reposts WHERE post_id = ?1) + (SELECT COUNT(*) FROM line_posts WHERE quote_of = ?1) AS reposts, (SELECT COUNT(*) FROM line_views WHERE post_id = ?1) AS views, (SELECT COUNT(*) FROM line_saves WHERE post_id = ?1) AS saves, (SELECT COUNT(*) FROM line_posts WHERE root_id = ?1 AND is_addon = 0) AS seals, EXISTS(SELECT 1 FROM line_likes WHERE post_id = ?1 AND user_id = ?2) AS lovedByMe, EXISTS(SELECT 1 FROM line_omg WHERE post_id = ?1 AND user_id = ?2) AS omgByMe, EXISTS(SELECT 1 FROM line_reposts WHERE post_id = ?1 AND user_id = ?2) AS repostedByMe, EXISTS(SELECT 1 FROM line_saves WHERE post_id = ?1 AND user_id = ?2) AS savedByMe").bind(id, me).first();
  return { loves: r.loves, omg: r.omg, reposts: r.reposts, views: r.views, saves: r.saves, seals: r.seals, lovedByMe: Boolean(r.lovedByMe), verified: Boolean(r.verified), omgByMe: Boolean(r.omgByMe), repostedByMe: Boolean(r.repostedByMe), savedByMe: Boolean(r.savedByMe) };
}
async function followCounts(env, id) {
  const r = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM user_follows WHERE followee_id = ?1) AS followers, (SELECT COUNT(*) FROM user_follows WHERE follower_id = ?1) AS following").bind(id).first();
  return { followers: r.followers, following: r.following };
}
const LINE_SELECT = "SELECT p.id, p.user_id AS userId, p.world, p.event_id AS eventId, p.body, p.image_url, p.created_at AS createdAt, p.parent_id AS parentId, p.root_id AS rootId, " +
  "p.fork_from_id AS forkFromId, p.is_addon AS isAddon, p.expires_at AS expiresAt, u.name, u.username, u.school, u.avatar_url, (u.verified = 1 OR lower(u.email) IN ('turkson.nanaabaa@gmail.com','nanaabaaturkson@gmail.com')) AS verified, (CASE WHEN u.verified = 1 OR lower(u.email) IN ('turkson.nanaabaa@gmail.com','nanaabaaturkson@gmail.com') THEN COALESCE(u.verified_type, 'school') END) AS verifiedType, " +
  "(SELECT COUNT(*) FROM line_likes l WHERE l.post_id = p.id) AS likes, " +
  "(SELECT COUNT(*) FROM line_posts c WHERE c.root_id = p.id AND c.is_addon = 0) AS seals, " +
  "(SELECT COUNT(*) FROM line_posts c WHERE c.root_id = p.id AND c.is_addon = 1) AS addons, " +
  "(SELECT COUNT(*) FROM line_posts f WHERE f.fork_from_id = p.id) AS forks, " +
  "EXISTS(SELECT 1 FROM line_likes l WHERE l.post_id = p.id AND l.user_id = ?1) AS liked, " +
  "EXISTS(SELECT 1 FROM line_saves s WHERE s.post_id = p.id AND s.user_id = ?1) AS saved, " +
  "(SELECT COUNT(*) FROM line_omg o WHERE o.post_id = p.id) AS omg, " +
  "(SELECT COUNT(*) FROM line_reposts rp WHERE rp.post_id = p.id) + (SELECT COUNT(*) FROM line_posts q WHERE q.quote_of = p.id) AS reposts, " +
  "(SELECT COUNT(*) FROM line_views v WHERE v.post_id = p.id) AS views, " +
  "EXISTS(SELECT 1 FROM line_omg o WHERE o.post_id = p.id AND o.user_id = ?1) AS omgByMe, " +
  "EXISTS(SELECT 1 FROM line_reposts rp WHERE rp.post_id = p.id AND rp.user_id = ?1) AS repostedByMe, " +
  "p.quote_of AS quoteOf, qp.body AS quoteBody, qp.created_at AS quoteAt, qu.name AS quoteName, qu.username AS quoteHandle, " +
  "fu.username AS forkHandle, fu.name AS forkName " +
  "FROM line_posts p JOIN users u ON u.id = p.user_id LEFT JOIN line_posts fp ON fp.id = p.fork_from_id LEFT JOIN users fu ON fu.id = fp.user_id " +
  "LEFT JOIN line_posts qp ON qp.id = p.quote_of LEFT JOIN users qu ON qu.id = qp.user_id " +
  "WHERE (p.expires_at IS NULL OR p.expires_at > ?2) ";
const shapeLine = (origin) => (r) => {
  const { image_url, avatar_url, ...rest } = r;
  return { ...rest, card: r.card || null, seeded: Boolean(r.seeded), isAddon: Boolean(r.isAddon), liked: Boolean(r.liked), saved: Boolean(r.saved), omgByMe: Boolean(r.omgByMe), repostedByMe: Boolean(r.repostedByMe), quote: r.quoteOf && r.quoteBody != null ? { id: r.quoteOf, body: r.quoteBody, name: r.quoteName, username: r.quoteHandle, createdAt: r.quoteAt } : null, imageUrl: imgUrl(origin, "line-image", r.id, image_url), avatarUrl: imgUrl(origin, "avatar", r.userId, avatar_url) };
};

/** Engagement for the seeded posts on one page only (D1 binds at most 100 values, so in chunks). */
async function engageSeeds(env, rows, me) {
  const seeded = rows.filter((r) => r.seeded);
  if (!seeded.length) return rows;
  const done = new Map();
  for (let i = 0; i < seeded.length; i += 60) for (const x of await seedEngagement(env, seeded.slice(i, i + 60), me)) done.set(x.id, x);
  return rows.map((r) => done.get(r.id) || r);
}

/** Loves, saves, seals and views for seeded posts live in D1 under the seed id, like any Line. */
async function seedEngagement(env, seeds, me) {
  if (!seeds.length) return seeds;
  try {
    const ids = seeds.map((s) => s.id);
    const ph = ids.map((_, i) => "?" + (i + 2)).join(",");
    const q = (sql) => env.DB.prepare(sql.replace("IDS", ph)).bind(me, ...ids);
    const [lk, om, rp, vw, se, mine] = await env.DB.batch([
      q("SELECT post_id AS id, COUNT(*) AS n FROM line_likes WHERE post_id IN (IDS) AND ?1 = ?1 GROUP BY post_id"),
      q("SELECT post_id AS id, COUNT(*) AS n FROM line_omg WHERE post_id IN (IDS) AND ?1 = ?1 GROUP BY post_id"),
      q("SELECT post_id AS id, COUNT(*) AS n FROM line_reposts WHERE post_id IN (IDS) AND ?1 = ?1 GROUP BY post_id"),
      q("SELECT post_id AS id, COUNT(*) AS n FROM line_views WHERE post_id IN (IDS) AND ?1 = ?1 GROUP BY post_id"),
      q("SELECT root_id AS id, COUNT(*) AS n FROM line_posts WHERE root_id IN (IDS) AND is_addon = 0 AND ?1 = ?1 GROUP BY root_id"),
      q("SELECT post_id AS id, 'like' AS k FROM line_likes WHERE user_id = ?1 AND post_id IN (IDS) UNION ALL SELECT post_id, 'save' FROM line_saves WHERE user_id = ?1 AND post_id IN (IDS) UNION ALL SELECT post_id, 'omg' FROM line_omg WHERE user_id = ?1 AND post_id IN (IDS) UNION ALL SELECT post_id, 'repost' FROM line_reposts WHERE user_id = ?1 AND post_id IN (IDS)"),
    ]);
    const m = (res) => new Map((res.results || []).map((x) => [x.id, x.n]));
    const L = m(lk), O = m(om), R = m(rp), V = m(vw), S = m(se);
    const flags = new Set((mine.results || []).map((x) => x.id + ":" + x.k));
    return seeds.map((s) => ({ ...s, likes: L.get(s.id) || 0, omg: O.get(s.id) || 0, reposts: R.get(s.id) || 0, views: V.get(s.id) || 0, seals: S.get(s.id) || 0,
      liked: flags.has(s.id + ":like"), saved: flags.has(s.id + ":save"), omgByMe: flags.has(s.id + ":omg"), repostedByMe: flags.has(s.id + ":repost") }));
  } catch {
    return seeds;
  }
}

/* Pine dock icon: the most recent things you engaged with, newest first. People you followed or replied to, posts you liked or saved (with the post's media as the preview), and events you tapped in to / RSVP'd to.
   Real rows only: never yourself, no empty photos, one item per person / post / event. Events come back as ids; the app resolves their image from the feed. (There is no DM table, so DMs are not included.) */
async function pineRecent(env, user, origin) {
  const me = user.id, now = nowIso();
  const postEng = (table, col) => env.DB.prepare("SELECT p.id AS postId, p.event_id AS eventId, p.image_url AS img, u.id AS uid, u.username, u.name, u.avatar_url AS av, e." + col + " AS at FROM " + table + " e JOIN line_posts p ON p.id = e.post_id JOIN users u ON u.id = p.user_id WHERE e.user_id = ?1 AND p.user_id != ?1 AND (p.expires_at IS NULL OR p.expires_at > ?2) ORDER BY e." + col + " DESC LIMIT 12").bind(me, now);
  const [fol, lik, sav, rep, rsv] = await env.DB.batch([
    env.DB.prepare("SELECT x.id AS uid, x.username, x.name, x.avatar_url AS av, f.created_at AS at FROM user_follows f JOIN users x ON x.id = f.followee_id WHERE f.follower_id = ?1 AND x.id != ?1 AND x.username IS NOT NULL AND x.avatar_url IS NOT NULL ORDER BY f.created_at DESC LIMIT 12").bind(me),
    postEng("line_likes", "created_at"),
    postEng("line_saves", "created_at"),
    env.DB.prepare("SELECT p.id AS postId, p.event_id AS eventId, p.image_url AS img, u.id AS uid, u.username, u.name, u.avatar_url AS av, c.created_at AS at FROM line_posts c JOIN line_posts p ON p.id = c.parent_id JOIN users u ON u.id = p.user_id WHERE c.user_id = ?1 AND c.parent_id IS NOT NULL AND p.user_id != ?1 AND (p.expires_at IS NULL OR p.expires_at > ?2) ORDER BY c.created_at DESC LIMIT 12").bind(me, now),
    env.DB.prepare("SELECT event_id AS eventId, created_at AS at FROM rsvps WHERE user_id = ?1 AND event_id NOT LIKE 'room:%' ORDER BY created_at DESC LIMIT 12").bind(me),
  ]);
  const raw = [];
  const person = (r, why) => r.av ? { kind: "user", key: "u:" + r.uid, at: r.at, why, username: r.username, name: r.name, imageUrl: imgUrl(origin, "avatar", r.uid, r.av) } : null;
  for (const r of fol.results) raw.push(person(r, "follow"));
  for (const [rows, why] of [[lik.results, "like"], [sav.results, "save"], [rep.results, "reply"]]) {
    for (const r of rows) {
      if (r.img) raw.push({ kind: "post", key: r.eventId ? "e:" + r.eventId : "p:" + r.postId, at: r.at, why, eventId: r.eventId || null, username: r.username, name: r.name, imageUrl: imgUrl(origin, "line-image", r.postId, r.img) });
      else if (r.eventId) raw.push({ kind: "event", key: "e:" + r.eventId, at: r.at, why, eventId: r.eventId });
      else raw.push(person(r, why));
    }
  }
  for (const r of rsv.results) raw.push({ kind: "event", key: "e:" + r.eventId, at: r.at, why: "tap-in", eventId: r.eventId });
  const rows = raw.filter(Boolean).sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const out = [], seen = new Map();
  for (const it of rows) {
    const prev = seen.get(it.key);
    if (prev) { if (!prev.imageUrl && it.imageUrl) prev.imageUrl = it.imageUrl; continue; }
    seen.set(it.key, it); out.push(it);
  }
  return out.slice(0, 24).map(({ kind, key, at, why, username, name, imageUrl, eventId }) => ({ kind, key, at, why, username: username || null, name: name || null, imageUrl: imageUrl || null, eventId: eventId || null }));
}

/** Rows for these post ids (seeded or D1), the same shape the Ladder query returns. */
async function resolveLineRows(env, ids, me) {
  const seedIds = ids.filter((id) => isSeedId(id)), dbIds = ids.filter((id) => !isSeedId(id) && EVENT_ID.test(id)).slice(0, 20);
  const hidden = seedIds.length ? await hiddenSeeds(env) : null;
  const seeds = await seedEngagement(env, seedIds.map((id) => seedById(id, { hidden })).filter(Boolean), me);
  let db = [];
  if (dbIds.length) {
    const ph = dbIds.map((_, i) => "?" + (i + 3)).join(",");
    db = (await env.DB.prepare(LINE_SELECT + "AND p.parent_id IS NULL AND p.id IN (" + ph + ") AND (p.world != 'followers' OR p.user_id = ?1 OR EXISTS(SELECT 1 FROM user_follows vf WHERE vf.follower_id = ?1 AND vf.followee_id = p.user_id))").bind(me, nowIso(), ...dbIds).all()).results || [];
  }
  const by = new Map([...seeds, ...db].map((r) => [r.id, r]));
  return ids.map((id) => by.get(id)).filter(Boolean);
}
/** Tap in the way POST /api/events/:id/rsvp does (used when a chain approval taps someone in). */
async function tapIn(env, user, eventId) {
  const r = await env.DB.prepare("INSERT OR IGNORE INTO rsvps (event_id, user_id, created_at) VALUES (?1, ?2, ?3)").bind(eventId, user.id, nowIso()).run();
  if (r && r.meta && r.meta.changes) { await joinChain(env, user, eventId, true); await logActivity(env, "rsvp_on", user, eventId, { via: "event-chain" }); }
}

async function listLines(env, url, user, origin) {
  const me = user ? user.id : "";
  const view = url.searchParams.get("view") || "ladder";
  const scope = (url.searchParams.get("scope") || "all").toLowerCase();
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 40, 1), 100);
  let where = "", binds = [me, nowIso()];
  if (view === "chain") {
    const root = url.searchParams.get("root") || "";
    if (!EVENT_ID.test(root)) return { error: "Bad root" };
    const r = await env.DB.prepare(LINE_SELECT + "AND (p.id = ?3 OR p.root_id = ?3) ORDER BY p.created_at ASC LIMIT 200").bind(me, nowIso(), root).all();
    let chain = r.results;
    if (isSeedId(root)) {
      await syncLiveLadder(env).catch(() => null);
      const hidden = await hiddenSeeds(env);
      const head = seedById(root, { hidden });
      if (!head) return { view, lines: [] };
      chain = [head, ...seedThread(root, { hidden }), ...chain];
    }
    chain = await withAttachments(env, chain);
    return { view, lines: chain.map(shapeLine(origin)) };
  }
  if (view === "yours" || view === "saved") {
    if (!user) return { error: "Sign in to see Yours", status: 401 };
    where = view === "yours" ? "AND p.user_id = ?3 " : "AND EXISTS(SELECT 1 FROM line_saves s2 WHERE s2.post_id = p.id AND s2.user_id = ?3) ";
    binds.push(me);
  } else if (view === "reposts") {
    const h = (url.searchParams.get("handle") || "").replace(/^@/, "").toLowerCase();
    const who = h ? await env.DB.prepare("SELECT id FROM users WHERE username = ?1").bind(h).first() : user ? { id: user.id } : null;
    if (!who) return { error: "Sign in to see reposts", status: 401 };
    where = "AND (EXISTS(SELECT 1 FROM line_reposts rp2 WHERE rp2.post_id = p.id AND rp2.user_id = ?3)) ";
    binds.push(who.id);
  } else if (view === "chains") {
    if (!user) return { error: "Sign in to see your Chains", status: 401 };
    await ensureMembers(env);
    // In a chain = wrote the root, posted under it, or joined it from a share link (line_chain_members).
    where = "AND p.parent_id IS NULL AND (EXISTS(SELECT 1 FROM line_posts c2 WHERE c2.root_id = p.id) OR EXISTS(SELECT 1 FROM line_chain_members m0 WHERE m0.root_id = p.id)) AND (p.user_id = ?3 OR EXISTS(SELECT 1 FROM line_posts c WHERE c.root_id = p.id AND c.user_id = ?3) OR EXISTS(SELECT 1 FROM line_chain_members m WHERE m.root_id = p.id AND m.user_id = ?3)) ";
    binds.push(me);
    const rr = await env.DB.prepare(LINE_SELECT.replace("p.expires_at AS expiresAt,", "p.expires_at AS expiresAt, (SELECT MAX(c3.created_at) FROM line_posts c3 WHERE c3.root_id = p.id) AS lastAt, (SELECT c4.body FROM line_posts c4 WHERE c4.root_id = p.id ORDER BY c4.created_at DESC LIMIT 1) AS lastBody, (SELECT u4.username FROM line_posts c5 JOIN users u4 ON u4.id = c5.user_id WHERE c5.root_id = p.id ORDER BY c5.created_at DESC LIMIT 1) AS lastHandle,") + where + "ORDER BY lastAt DESC LIMIT " + limit).bind(...binds).all();
    return { view, lines: rr.results.map(shapeLine(origin)) };
  } else {
    where = "AND p.parent_id IS NULL ";
    if ((url.searchParams.get("tip") || "") === "following") { if (!user) return { error: "Sign in to see who you follow", status: 401 }; where += "AND p.user_id IN (SELECT followee_id FROM user_follows WHERE follower_id = ?1) "; }
    const since = url.searchParams.get("since"); if (since && /^[0-9T:.\-Z+]{10,40}$/.test(since)) { where += "AND p.created_at > '" + since + "' "; }
    if (scope === "campus") { if (!user) return { error: "Sign in to see your campus", status: 401 }; where += "AND p.world = ?3 "; binds.push(user.school); }
    else if (scope !== "all") { if (!WORLD.test(scope)) return { error: "Bad scope" }; where += "AND p.world = ?3 "; binds.push(scope); }
  }
  where += "AND (p.world != 'followers' OR p.user_id = ?1 OR EXISTS(SELECT 1 FROM user_follows vf WHERE vf.follower_id = ?1 AND vf.followee_id = p.user_id)) "; // Followers-only Lines: the author and people who follow them
  const qs = (url.searchParams.get("q") || "").trim().toLowerCase().replace(/[^a-z0-9_@.# ]/g, "").slice(0, 40);
  if (qs.length >= 2) { where += "AND (lower(p.body) LIKE ?" + (binds.length + 1) + " OR lower(u.username) LIKE ?" + (binds.length + 1) + ") "; binds.push("%" + qs.replace(/^@/, "") + "%"); }
  const ev = url.searchParams.get("event");
  if (ev && EVENT_ID.test(ev)) { where += "AND p.event_id = ?" + (binds.length + 1) + " "; binds.push(ev); }
  const curate = scope === "all" && !qs && !ev;
  const pool = curate ? 200 : limit;
  const r = await env.DB.prepare(LINE_SELECT + where + "ORDER BY p.created_at DESC LIMIT " + pool).bind(...binds).all();
  let rows = r.results;
  let hidden = null, nextCursor = null, total = null, refreshedAt = null, liveCount = 0;
  if (curate) {
    const wantSeeds = !url.searchParams.get("since") && (url.searchParams.get("tip") || "") !== "following";
    const [mirrored, liveState, hiddenSet] = await Promise.all([
      mirrorPosts(env).catch(() => []),
      wantSeeds ? syncLiveLadder(env).catch(() => null) : Promise.resolve(null),
      wantSeeds ? hiddenSeeds(env) : Promise.resolve(new Set()),
    ]);
    if (liveState) { refreshedAt = liveState.refreshedAt; liveCount = liveState.posts ? liveState.posts.length : 0; }
    // Seeded + live posts (config/line-seed.json + live Dine & around-town festivals + config/line-pool.json): only on the full ladder.
    const seeds = wantSeeds ? seedLines({ hidden: hiddenSet }) : [];
    const ranked = curateLadder(rows.concat(mirrored, seeds), { viewer: user, rank: !url.searchParams.get("since") });
    // Pages: ?cursor=<offset>&seed=<n>. The order is fixed for a given seed, so pages never repeat; pull-to-refresh sends a new seed for a fresh mix.
    const pg = pageOf(ranked.kept, { ...pageParams(url.searchParams), area: viewerArea(user) });
    const pageItems = pg.page;
    nextCursor = pg.nextCursor;
    total = pg.total;
    rows = await engageSeeds(env, pageItems.map((item) => ({ ...item.line, curation: item.curation })), me);
    // Event chains ride on their event post like a repost (public / followers only; invite only never shows). Not on "since" polls or Following.
    if (!url.searchParams.get("since") && (url.searchParams.get("tip") || "") !== "following") {
      rows = await attachEventChains(env, rows, user, { avatar: (id, raw) => imgUrl(origin, "avatar", id, raw), resolve: (ids) => resolveLineRows(env, ids, me), inject: !(Number(url.searchParams.get("cursor")) > 0) });
    }
    if (url.searchParams.get("debug") === "1") hidden = ranked.hidden.slice(0, 80);
    rows = await attachSourceAvatars(rows, env);
    rows = await attachEmbeds(rows, env);
  } else if (!qs && !ev) {
    rows = rows.slice(0, limit);
  }
  rows = await withAttachments(env, rows);
  const lines = rows.map((row) => {
    const curation = row.curation;
    const shaped = shapeLine(origin)(row);
    delete shaped.unclaimed;
    return curation ? { ...shaped, curation } : shaped;
  });
  const page = total == null ? {} : { nextCursor, total, ...(refreshedAt ? { refreshedAt, liveCount } : {}) };
  return hidden ? { view, scope, lines, hidden, ...page } : { view, scope, lines, ...page };
}

/* ------------------------------------------------ join the chain: the invite behind a shared Line link */
async function chainInviteState(env, row, root, viewerId, origin, fromRaw) {
  const rootId = chainRootOf(row);
  await ensureMembers(env);
  const people = await env.DB.prepare("SELECT COUNT(*) AS n FROM (SELECT user_id FROM line_chain_members WHERE root_id = ?1 UNION SELECT user_id FROM line_posts WHERE root_id = ?1 UNION SELECT user_id FROM line_posts WHERE id = ?1)").bind(rootId).first();
  const under = await env.DB.prepare("SELECT COUNT(*) AS n FROM line_posts WHERE root_id = ?1").bind(rootId).first();
  const rootAuthor = root ? root.user_id : row.user_id;
  const mine = viewerId ? await env.DB.prepare("SELECT 1 AS y FROM (SELECT user_id FROM line_chain_members WHERE root_id = ?1 UNION SELECT user_id FROM line_posts WHERE root_id = ?1) WHERE user_id = ?2").bind(rootId, viewerId).first() : null;
  const fromH = String(fromRaw || "").replace(/^@+/, "").toLowerCase();
  const inv = USERNAME.test(fromH) ? await env.DB.prepare("SELECT id, name, username, avatar_url FROM users WHERE username = ?1").bind(fromH).first() : null;
  return {
    chain: { rootId, exists: (under?.n ?? 0) > 0, seals: under?.n ?? 0, people: people?.n ?? 1, isAuthor: Boolean(viewerId && viewerId === rootAuthor), joined: Boolean(viewerId && (viewerId === rootAuthor || mine)) },
    invitedBy: inv && inv.id !== viewerId ? { username: inv.username, name: inv.name, avatarUrl: imgUrl(origin, "avatar", inv.id, inv.avatar_url) } : null,
  };
}
async function loadInvite(env, id, viewerId) {
  if (!EVENT_ID.test(id)) return null;
  const row = await env.DB.prepare("SELECT id, user_id, world, body, image_url, expires_at, root_id FROM line_posts WHERE id = ?1").bind(id).first();
  const root = row && row.root_id ? await env.DB.prepare("SELECT id, user_id, world, expires_at FROM line_posts WHERE id = ?1").bind(row.root_id).first() : null;
  let followed = new Set();
  if (viewerId && row) {
    const ids = [row.user_id, root ? root.user_id : row.user_id];
    const f = await env.DB.prepare("SELECT followee_id FROM user_follows WHERE follower_id = ?1 AND followee_id IN (?2, ?3)").bind(viewerId, ids[0], ids[1]).all();
    followed = new Set(f.results.map((x) => x.followee_id));
  }
  const vis = inviteGate(row, root, viewerId, (a) => followed.has(a), new Date());
  return vis === "ok" ? { row, root } : null;
}

async function virtualSourceProfile(env, source, viewer, origin) {
  const approved = source.claimed === false ? await approvedClaim(env, source.id) : null;
  const claimed = source.claimed !== false || Boolean(approved);
  const stub = [{ school: source.id, world: source.id, username: source.id, name: source.name }];
  if (mirrorEnabled(env)) await attachSourceAvatars(stub, env);
  let lines = [];
  if (!claimed && mirrorEnabled(env)) {
    const raw = await mirrorPosts(env, { sources: [{ ...source, claimed: false }] }).catch(() => []);
    const ranked = curateLadder(raw, { viewer, rank: true });
    lines = ranked.kept.map((item) => ({ ...item.line, curation: item.curation }));
    lines = await attachSourceAvatars(lines, env);
    lines = await attachEmbeds(lines, env);
  }
  const shaped = lines.map((row) => {
    const curation = row.curation;
    const s = shapeLine(origin)(row);
    delete s.unclaimed;
    return curation ? { ...s, curation } : s;
  });
  const avatar = stub[0].avatarUrl || null;
  const owner = approved?.owner_user_id || null;
  return {
    user: {
      name: source.name, username: source.id, avatarUrl: avatar, avatar_url: avatar, school: "local", location: null, bio: null,
      createdAt: "1970-01-01T00:00:00.000Z", isYou: Boolean(viewer && owner && viewer.id === owner), verified: false, verifiedType: null,
      followers: 0, following: 0, iFollow: false,
    },
    lines: shaped, lineCount: shaped.length, line_count: shaped.length, goingEventIds: [], going_event_ids: [], hostedEvents: [], hosted_events: [],
  };
}

async function dropLine(req, env, user, origin) {
  const b = await body(req, 200000);
  if (!b) return fail(req, 400, "Invalid JSON body (images must be under ~140KB)");
  const text = cleanText(b.body, LINE_LIMITS.text);
  const hasImg = Boolean(b.image ?? b.imageUrl);
  if (!text && !hasImg) return fail(req, 400, "Write something or add a photo");
  if (text.length > LINE_LIMITS.text) return fail(req, 400, "A Line is " + LINE_LIMITS.text + " characters or fewer");
  if (limited("line:" + user.id, 10)) return fail(req, 429, "Slow down a little");
  const image = cleanImage(b.image ?? b.imageUrl ?? null, 140000);
  if (image === undefined) return fail(req, 400, "Photo must be a small JPEG/PNG/WebP or an https link");
  let world = typeof b.world === "string" ? b.world.toLowerCase() : typeof b.scope === "string" ? b.scope.toLowerCase() : user.school;
  if (world === "campus") world = user.school;
  if (!WORLD.test(world)) return fail(req, 400, "Pick a World");
  const attach = cleanAttach(b.attach);
  if (attach === undefined) return fail(req, 400, "Check the attached event, game, restaurant or video (a title, and https links only)");
  if ((hasImg || Boolean(attach?.video)) && !mediaCaptionOk(text)) return fail(req, 400, "With a photo or video, a Line is one sentence on one line (" + LINE_LIMITS.media + " characters or fewer). Continue it in the next line");
  const eventId = typeof b.eventId === "string" && EVENT_ID.test(b.eventId) ? b.eventId : typeof b.event_id === "string" && EVENT_ID.test(b.event_id) ? b.event_id : null;
  let parentId = null, rootId = null, isAddon = 0, forkFrom = null;
  if (b.parentId) {
    if (!EVENT_ID.test(String(b.parentId))) return fail(req, 400, "Bad parent");
    const seedParent = isSeedId(String(b.parentId)) ? seedById(String(b.parentId), { hidden: await hiddenSeeds(env) }) : null;
    const parent = seedParent ? { id: seedParent.id, root_id: null, user_id: seedParent.userId, world: seedParent.world } : await env.DB.prepare("SELECT id, root_id, user_id, world FROM line_posts WHERE id = ?1").bind(String(b.parentId)).first();
    if (!parent) return fail(req, 404, "That Line is gone");
    parentId = parent.id; rootId = parent.root_id || parent.id; world = parent.world;
    const rootRow = seedParent ? null : await env.DB.prepare("SELECT expires_at FROM line_posts WHERE id = ?1").bind(rootId).first();
    if (rootRow && rootRow.expires_at) b.expiry = "24h";
    if (b.isAddon) {
      const root = await env.DB.prepare("SELECT user_id FROM line_posts WHERE id = ?1").bind(rootId).first();
      if (!root || root.user_id !== user.id) return fail(req, 403, "Only the author can Add on to their Line");
      isAddon = 1;
    }
  }
  if (b.forkFromId) {
    if (!EVENT_ID.test(String(b.forkFromId))) return fail(req, 400, "Bad fork");
    const src = isSeedId(String(b.forkFromId)) ? seedById(String(b.forkFromId)) : await env.DB.prepare("SELECT id FROM line_posts WHERE id = ?1").bind(String(b.forkFromId)).first();
    if (!src) return fail(req, 404, "That Line is gone");
    forkFrom = src.id;
  }
  let quoteOf = null;
  if (b.quoteOfId) {
    if (!EVENT_ID.test(String(b.quoteOfId))) return fail(req, 400, "Bad quote");
    const qsrc = isSeedId(String(b.quoteOfId)) ? seedById(String(b.quoteOfId)) : await env.DB.prepare("SELECT id FROM line_posts WHERE id = ?1").bind(String(b.quoteOfId)).first();
    if (!qsrc) return fail(req, 404, "That Line is gone");
    quoteOf = qsrc.id;
  }
  const expiresAt = (b.expiry === "24h" || b.expiryMode === "24h") ? new Date(Date.now() + 864e5).toISOString() : null;
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO line_posts (id, user_id, scope, world, event_id, body, image_url, created_at, parent_id, root_id, fork_from_id, is_addon, expires_at, quote_of) VALUES (?1, ?2, ?3, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)")
    .bind(id, user.id, world, eventId, text, image, nowIso(), parentId, rootId, forkFrom, isAddon, expiresAt, quoteOf).run();
  if (attach) await saveAttach(env, id, attach);
  await logActivity(env, "line_post", user, id, { world, eventId, attach: attach ? attach.kind : null, kind: forkFrom ? "fork" : isAddon ? "addon" : parentId ? "seal" : "drop", length: text.length, hasImage: Boolean(image) });
  const r = await env.DB.prepare(LINE_SELECT + "AND p.id = ?3").bind(user.id, nowIso(), id).first();
  const [withCard] = await withAttachments(env, [r]);
  return json(req, { line: shapeLine(origin)(withCard) }, 201);
}

/* ----------------------------------------------------------------- admin */
const TELEMETRY = new Set(["event_view", "event_click_official", "search", "filter", "follow", "get_there_maps", "get_there_uber", "get_there_lyft", "split_venmo", "share", "drop_to_line", "room_open", "board_view", "share_open", "tap_open", "tap_in", "profile_view", "profile_share", "news_click", "news_react", "line_share", "event_line_drop", "get_there_venmo", "get_there_cashapp", "split_cashapp", "dine_reserve", "dine_directions", "dine_ride", "dine_trip", "cart_checkout", "order_for_event", "event_create", "photo_post", "profile_update"]);
async function adminOverview(env, origin) {
  const q = (s) => env.DB.prepare(s);
  const [c, bySchool, topEvents, users, msgs, lines, act, byType] = await env.DB.batch([
    q("SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM sessions) AS sessions, (SELECT COUNT(*) FROM rsvps) AS rsvps, (SELECT COUNT(*) FROM messages) AS messages, (SELECT COUNT(*) FROM line_posts) AS linePosts, (SELECT COUNT(*) FROM activity_log) AS activityEvents"),
    q("SELECT school, COUNT(*) AS users FROM users GROUP BY school ORDER BY users DESC LIMIT 60"),
    q("SELECT target_id AS eventId, COUNT(*) AS interactions, SUM(event_type = 'event_view') AS views, SUM(event_type = 'event_click_official') AS clicks, SUM(event_type IN ('rsvp_on')) AS rsvps, SUM(event_type = 'event_chat') AS chats, MAX(json_extract(metadata_json, '$.title')) AS title FROM activity_log WHERE target_id IS NOT NULL AND event_type IN ('event_view','event_click_official','rsvp_on','event_chat','get_there_maps','get_there_uber','get_there_lyft','split_venmo','share') GROUP BY target_id ORDER BY interactions DESC LIMIT 15"),
    q("SELECT id, name, username, email, school, created_at FROM users ORDER BY created_at DESC LIMIT 25"),
    q("SELECT m.id, m.event_id AS eventId, m.body, m.created_at AS createdAt, u.name, u.username, u.school FROM messages m JOIN users u ON u.id = m.user_id ORDER BY m.created_at DESC LIMIT 25"),
    q("SELECT p.id, p.world, p.body, p.created_at AS createdAt, u.name, u.username, u.school FROM line_posts p JOIN users u ON u.id = p.user_id ORDER BY p.created_at DESC LIMIT 25"),
    q("SELECT a.id, a.event_type AS type, a.school, a.target_id AS targetId, a.metadata_json AS meta, a.created_at AS createdAt, u.name, u.username FROM activity_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.created_at DESC LIMIT 60"),
    q("SELECT event_type AS type, COUNT(*) AS n FROM activity_log GROUP BY event_type ORDER BY n DESC"),
  ]);
  return { counts: c.results[0], bySchool: bySchool.results, byType: byType.results, topEvents: topEvents.results, recentUsers: users.results, recentMessages: msgs.results, recentLinePosts: lines.results,
    recentActivity: act.results.map((a) => ({ ...a, meta: a.meta ? JSON.parse(a.meta) : null })) };
}
async function adminExport(env) {
  const anon = async (id) => (id ? "u_" + (await sha("fiveshare:" + id)).slice(0, 16) : null);
  const [act, rsvps, msgs, lines] = await env.DB.batch([
    env.DB.prepare("SELECT event_type, user_id, school, target_id, metadata_json, created_at FROM activity_log ORDER BY created_at ASC LIMIT 50000"),
    env.DB.prepare("SELECT r.event_id, r.user_id, u.school, r.created_at FROM rsvps r LEFT JOIN users u ON u.id = r.user_id LIMIT 50000"),
    env.DB.prepare("SELECT m.event_id, m.user_id, u.school, m.body, m.created_at FROM messages m LEFT JOIN users u ON u.id = m.user_id LIMIT 50000"),
    env.DB.prepare("SELECT p.id, p.user_id, u.school, p.world, p.event_id, p.body, p.parent_id, p.root_id, p.fork_from_id, p.is_addon, p.created_at FROM line_posts p LEFT JOIN users u ON u.id = p.user_id LIMIT 50000"),
  ]);
  const out = [];
  for (const a of act.results) out.push({ kind: "interaction", type: a.event_type, user: await anon(a.user_id), school: a.school, target: a.target_id, meta: a.metadata_json ? JSON.parse(a.metadata_json) : null, at: a.created_at });
  for (const r of rsvps.results) out.push({ kind: "rsvp", event: r.event_id, user: await anon(r.user_id), school: r.school, at: r.created_at });
  for (const m of msgs.results) out.push({ kind: m.event_id.startsWith("room:") ? "room_message" : "event_chat", target: m.event_id, user: await anon(m.user_id), school: m.school, text: m.body, at: m.created_at });
  for (const p of lines.results) out.push({ kind: "line_post", id: p.id, user: await anon(p.user_id), school: p.school, world: p.world, event: p.event_id, text: p.body, parent: p.parent_id, root: p.root_id, forkFrom: p.fork_from_id, addon: Boolean(p.is_addon), at: p.created_at });
  return out.map((r) => JSON.stringify(r)).join("\n") + "\n";
}

/* ------------------------------------------------------------ Tap In share pages */
// /tap/<eventId>?from=<handle>: real OG / Twitter card tags for social crawlers (live RSVP count from D1),
// then an instant redirect for people into the app's Tap In view.
// Production API (fiveshare-api.*) -> https://five.omanano.com (the old fiveshare.pages.dev 301s there). Only a "-preview" Worker host points at the preview app.
const PROD_APP = "https://five.omanano.com", PREVIEW_APP = "https://nana-preview.fiveshare.pages.dev";
const appOrigin = (url, env) => (env && typeof env.APP_ORIGIN === "string" && /^https:\/\//.test(env.APP_ORIGIN) ? env.APP_ORIGIN.replace(/\/+$/, "") : /-preview\./.test(url.hostname) ? PREVIEW_APP : PROD_APP);
const TZ = "America/New_York";
let feedMem = null; // { at, origin, events: Map, schools: Map }
// Feed reads are server-to-server, so they go to the Pages hostname (the pages.dev host never redirects /data/*), not the public domain.
const dataOrigin = (origin) => (origin === PROD_APP ? "https://fiveshare.pages.dev" : origin);
async function loadFeed(ctx, origin) {
  origin = dataOrigin(origin);
  if (feedMem && feedMem.origin === origin && Date.now() - feedMem.at < 10 * 60000) return feedMem;
  const url = origin + "/data/v1/feed.json";
  const cache = caches.default;
  let res = await cache.match(url);
  if (!res) {
    res = await fetch(url, { cf: { cacheTtl: 600, cacheEverything: true } });
    if (!res.ok) throw new Error("feed " + res.status);
    const copy = new Response(res.clone().body, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=600" } });
    if (ctx) ctx.waitUntil(cache.put(url, copy)); else await cache.put(url, copy);
  }
  const f = await res.json();
  feedMem = { at: Date.now(), origin, events: new Map(f.events.map((e) => [e.id, e])), schools: new Map(f.schools.map((s) => [s.id, s])) };
  return feedMem;
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const deEnt = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "’").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
function whenText(e) {
  const d = new Date(e.start);
  const day = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }).format(d);
  if (e.allDay) return day;
  return day + " · " + new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(d).replace(":00", "") + " ET";
}
// A venue that already names its real city ("Patrick Gymnasium · Burlington, VT") is used as-is. Away games never get the home campus or city
// appended; with no known city we leave it off rather than invent one.
const isAwayGame = (e) => /^[^()]+\s(at|@)\s[^()]+\(/i.test(deEnt(e.title)) && ((e.tags || []).includes("Sports") || /\((men|women)['’]s /i.test(deEnt(e.title)));
const venueText = (e, school) => {
  const parts = deEnt(e.location).split(" · ").map((x) => x.trim()).filter(Boolean);
  if (parts.length > 1 && /,\s*[A-Z]{2}$/.test(parts[parts.length - 1])) return parts.join(", ");
  const first = parts[0] || "";
  if (isAwayGame(e)) return first;
  return [first, school ? (school.city ? school.town : school.short) : ""].filter(Boolean).join(", ");
};
// Link-preview crawlers get the tags and no redirect. Real in-app browsers (Instagram, X, LinkedInApp, FBAN...) are NOT matched here, so they redirect.
// BOT_UA (link-preview crawlers) lives in share-meta.mjs.
/* ---------------------------------------------------------------- link previews: /l/<id>, /@<handle>, /og/... */
// Crawlers get per-item tags (share-meta.mjs); people are sent straight into the app. Served on five.omanano.com
// through pages-edge/_worker.js, and directly on this Worker's host.
const SHARE_HEADERS = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=120", "Vary": "User-Agent", "X-Content-Type-Options": "nosniff" };
const shareDay = (iso) => { try { return new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric" }).format(new Date(iso)); } catch { return ""; } };
const absUrl = (app, u) => (!u ? null : u.startsWith("/") ? app + u : u);
async function shareLine(env, id, url) {
  const app = appOrigin(url, env), api = url.origin;
  if (!EVENT_ID.test(id)) return { vis: "missing", app, api };
  const row = await env.DB.prepare("SELECT p.id, p.user_id, p.body, p.image_url, p.world, p.expires_at, p.root_id, p.created_at, u.name, u.username, u.avatar_url, u.school, (u.verified = 1 OR lower(u.email) IN ('turkson.nanaabaa@gmail.com','nanaabaaturkson@gmail.com')) AS verified FROM line_posts p LEFT JOIN users u ON u.id = p.user_id WHERE p.id = ?1").bind(id).first();
  const root = row && row.root_id ? await env.DB.prepare("SELECT world, expires_at FROM line_posts WHERE id = ?1").bind(row.root_id).first() : null;
  const vis = lineVisibility(row, root, new Date());
  if (vis !== "ok") return { vis, app, api };
  let avatar = row.avatar_url || null;
  if (!avatar) { try { const [a] = await attachSourceAvatars([{ userId: row.user_id, school: row.school, world: row.world, username: row.username, avatarUrl: null }], env); avatar = a.avatarUrl || null; } catch {} }
  const image = absUrl(app, imgUrl(api, "line-image", row.id, row.image_url));
  // Baked feed photos (/media/fs/h/<key>.jpg) are always 1080x1440 JPEGs; saying so lets iMessage lay the card out before it loads.
  const baked = image && /\/media\/fs\/h\/[A-Za-z0-9_-]+\.jpg$/.test(image);
  const chainN = await env.DB.prepare("SELECT COUNT(*) AS n FROM line_posts WHERE root_id = ?1").bind(row.root_id || row.id).first();
  const line = { chain: (chainN?.n ?? 0) > 0, id: row.id, body: row.body, image, imageW: baked ? 1080 : null, imageH: baked ? 1440 : null, imageType: baked ? "image/jpeg" : null, name: row.name || (row.username ? "@" + row.username : "Someone"), username: row.username || null, createdAt: row.created_at, verified: Boolean(row.verified), avatar };
  return { vis, app, api, line };
}
async function shareProfile(env, handle, url) {
  const app = appOrigin(url, env), api = url.origin;
  const u = USERNAME.test(handle) ? await env.DB.prepare("SELECT id, name, username, bio, avatar_url, (verified = 1 OR lower(email) IN ('turkson.nanaabaa@gmail.com','nanaabaaturkson@gmail.com')) AS verified FROM users WHERE lower(username) = ?1").bind(handle).first() : null;
  if (!u) return { app, api, user: null };
  const [a, b, c] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM user_follows WHERE followee_id = ?1").bind(u.id),
    env.DB.prepare("SELECT COUNT(*) AS n FROM user_follows WHERE follower_id = ?1").bind(u.id),
    env.DB.prepare("SELECT COUNT(*) AS n FROM line_posts WHERE user_id = ?1 AND world IS NOT 'followers' AND (expires_at IS NULL OR expires_at > ?2)").bind(u.id, nowIso()),
  ]);
  return { app, api, user: { id: u.id, name: u.name, username: u.username, bio: u.bio, avatar: u.avatar_url || null, verified: Boolean(u.verified), followers: a.results[0]?.n ?? 0, following: b.results[0]?.n ?? 0, lines: c.results[0]?.n ?? 0 } };
}
async function linePage(req, env, id, url) {
  const app = appOrigin(url, env);
  const fromRaw = (url.searchParams.get("from") || "").replace(/^@+/, "").toLowerCase();
  const from = USERNAME.test(fromRaw) ? fromRaw : "";
  const target = app + "/?line=" + encodeURIComponent(id) + (from ? "&from=" + encodeURIComponent(from) : "");
  if (!isBot(req.headers.get("User-Agent"))) return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store", "Vary": "User-Agent" } });
  const d = await shareLine(env, id, url);
  const m = d.vis === "ok" ? lineMeta(d.line, { app: d.app, api: d.api, from }) : genericMeta(d.app, "line");
  return new Response(req.method === "HEAD" ? null : shareHtml(m, { redirect: target }), { status: 200, headers: SHARE_HEADERS });
}
// A shared spot (Wine tab): /?place=<name>&ll=<lat,lon>&t=<type>&a=<address>&from=<handle>. Crawlers get a card; people land in the app on the same query.
async function placePage(req, env, url) {
  const app = appOrigin(url, env), q = url.searchParams;
  const fromRaw = (q.get("from") || "").replace(/^@+/, "").toLowerCase();
  const from = USERNAME.test(fromRaw) ? fromRaw : "";
  const keep = new URLSearchParams(); for (const k of ["place", "ll", "t", "k", "a", "from"]) if (q.get(k)) keep.set(k, q.get(k).slice(0, 160));
  const target = app + "/?" + keep.toString();
  if (!isBot(req.headers.get("User-Agent"))) return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store", "Vary": "User-Agent" } });
  const m = placeMeta({ name: q.get("place") || "", type: q.get("t") || "", address: q.get("a") || "", from }, { app });
  return new Response(req.method === "HEAD" ? null : shareHtml(m, { redirect: target }), { status: 200, headers: SHARE_HEADERS });
}
async function profilePage(req, env, handle, url) {
  const app = appOrigin(url, env);
  const fromRaw = (url.searchParams.get("from") || "").replace(/^@+/, "").toLowerCase();
  const from = USERNAME.test(fromRaw) ? fromRaw : "";
  const target = app + "/?u=" + encodeURIComponent(handle) + (from ? "&from=" + encodeURIComponent(from) : "");
  if (!isBot(req.headers.get("User-Agent"))) return new Response(null, { status: 302, headers: { Location: target, "Cache-Control": "no-store", "Vary": "User-Agent" } });
  const d = await shareProfile(env, handle, url);
  const m = d.user ? profileMeta(d.user, { app: d.app, api: d.api, from }) : genericMeta(d.app, "profile");
  return new Response(req.method === "HEAD" ? null : shareHtml(m, { redirect: target }), { status: m.status, headers: SHARE_HEADERS });
}
// /og/l/<id>.png and /og/u/<handle>.png: generated 1200x630 cards. Privacy is checked on every request (before the
// cache), so a Line that turns private, expires or is deleted stops drawing at once; it falls back to the site card.
async function ogImage(req, env, ctx, kind, key, url) {
  let d, m, el, ttl;
  if (kind === "l") {
    d = await shareLine(env, key, url);
    if (d.vis !== "ok") return Response.redirect(d.app + "/og.png", 302);
    m = lineMeta({ ...d.line, image: null }, { app: d.app, api: d.api });
    ttl = 86400;
  } else {
    d = await shareProfile(env, key.toLowerCase(), url);
    if (!d.user) return Response.redirect(d.app + "/og.png", 302);
    m = profileMeta(d.user, { app: d.app, api: d.api });
    ttl = 3600;
  }
  const cacheKey = new Request(m.image);
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) return req.method === "HEAD" ? new Response(null, { headers: hit.headers }) : hit;
  try {
    if (kind === "l") { const L = d.line; el = lineCard({ name: L.name, username: L.username, text: L.body, avatarSrc: await avatarData(L.avatar), verified: L.verified, sub: shareDay(L.createdAt) }); }
    else { const U = d.user; el = profileCard({ ...U, avatarSrc: await avatarData(U.avatar) }); }
    const png = await renderCard(el);
    const res = new Response(png, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=" + ttl, "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff" } });
    ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return req.method === "HEAD" ? new Response(null, { headers: res.headers }) : res;
  } catch (e) {
    console.log("og render failed", kind, key, String(e && e.message || e));
    return Response.redirect(d.app + "/og.png", 302);
  }
}
async function tapPage(req, env, ctx, eventId, url) {
  const APP_ORIGIN = appOrigin(url, env);
  const fromRaw = (url.searchParams.get("from") || "").replace(/^@+/, "").toLowerCase();
  const from = USERNAME.test(fromRaw) ? fromRaw : "";
  let ev = null, school = null;
  let ueImage = null;
  try { const f = await loadFeed(ctx, APP_ORIGIN); ev = f.events.get(eventId) || null; school = ev ? f.schools.get(ev.school) : null;
    if (!ev && eventId.startsWith("ue-")) { const r = await env.DB.prepare(UE_SELECT + "WHERE e.id = ?1").bind(eventId).first(); if (r) { ev = shapeUE(url.origin)(r); ueImage = ev.imageUrl; school = f.schools.get(ev.school) || null; } } } catch {}
  const [cnt, inviter] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM rsvps WHERE event_id = ?1").bind(eventId),
    env.DB.prepare("SELECT u.name, u.username, EXISTS(SELECT 1 FROM rsvps r WHERE r.user_id = u.id AND r.event_id = ?2) AS going FROM users u WHERE u.username = ?1").bind(from || "-", eventId),
  ]);
  const n = cnt.results[0]?.n ?? 0;
  const inv = inviter.results[0] || null;
  const handle = from ? "@" + from : "";
  const target = APP_ORIGIN + "/?tap=" + encodeURIComponent(eventId) + (from ? "&from=" + encodeURIComponent(from) : "");
  const title = (ev ? deEnt(ev.title) : "An event") + " · Tap In on five";
  const venue = ev ? venueText(ev, school) : "";
  const lead = handle ? handle + (inv && inv.going ? " is going" : " invited you") : "";
  const tapped = n === 0 ? "Be the first to tap in" : n === 1 ? "1 tapped in" : n + " tapped in";
  const desc = [lead, tapped, ev ? whenText(ev) : "", venue].filter(Boolean).join(" · ") + ". Tap in to see who’s going.";
  // image-led preview: the event's own poster/photo whenever it has one (user events, feed events, or an image URL on the event)
  const image = ueImage ? ueImage : ev && ev.img ? APP_ORIGIN + "/media/fs/h/" + ev.img + ".jpg" : ev && /^https:\/\//.test(ev.imageUrl || "") ? ev.imageUrl : APP_ORIGIN + "/og.png";
  const canonical = APP_ORIGIN + "/tap/" + encodeURIComponent(eventId) + (from ? "?from=" + encodeURIComponent(from) : "");
  const bot = BOT_UA.test(req.headers.get("User-Agent") || "");
  const html = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    "<title>" + esc(title) + "</title>" +
    "<meta name=\"description\" content=\"" + esc(desc) + "\">" +
    "<meta property=\"og:type\" content=\"website\"><meta property=\"og:site_name\" content=\"five\">" +
    "<meta property=\"og:title\" content=\"" + esc(title) + "\">" +
    "<meta property=\"og:description\" content=\"" + esc(desc) + "\">" +
    "<meta property=\"og:image\" content=\"" + esc(image) + "\"><meta property=\"og:image:secure_url\" content=\"" + esc(image) + "\">" + (ev && ev.img ? "<meta property=\"og:image:width\" content=\"1080\"><meta property=\"og:image:height\" content=\"1440\"><meta property=\"og:image:type\" content=\"image/jpeg\">" : "") + "<meta property=\"og:image:alt\" content=\"" + esc(ev ? deEnt(ev.title) : "five") + "\"><meta property=\"og:locale\" content=\"en_US\">" +
    "<meta property=\"og:url\" content=\"" + esc(canonical) + "\">" +
    "<meta name=\"twitter:card\" content=\"summary_large_image\">" +
    "<meta name=\"twitter:title\" content=\"" + esc(title) + "\">" +
    "<meta name=\"twitter:description\" content=\"" + esc(desc) + "\">" +
    "<meta name=\"twitter:image\" content=\"" + esc(image) + "\"><meta name=\"twitter:image:alt\" content=\"" + esc(ev ? deEnt(ev.title) : "five") + "\"><meta name=\"twitter:site\" content=\"@fiveshare\"><meta name=\"theme-color\" content=\"#f7f7f5\">" +
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
    (bot ? "" : "<meta http-equiv=\"refresh\" content=\"0;url=" + esc(target) + "\">") +
    "<link rel=\"canonical\" href=\"" + esc(canonical) + "\">" +
    "<style>body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;background:#f7f7f5;color:#161616;display:grid;place-items:center;min-height:100vh}a{color:#161616;font-weight:700}</style>" +
    "</head><body><p>Opening <a href=\"" + esc(target) + "\">" + esc(ev ? deEnt(ev.title) : "five") + "</a>…</p>" +
    (bot ? "" : "<script>location.replace(" + JSON.stringify(target).replace(/</g, "\\u003c") + ")<\/script>") + "</body></html>";
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60", "Vary": "User-Agent", "X-Content-Type-Options": "nosniff" } });
}


/* --------------------------------------------- Dine: nearby places (OpenStreetMap Overpass) + cart */
const OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const hav = (a, b, c, d) => { const R = 6371000, t = (x) => (x * Math.PI) / 180, dl = t(c - a), dg = t(d - b); const h = Math.sin(dl / 2) ** 2 + Math.cos(t(a)) * Math.cos(t(c)) * Math.sin(dg / 2) ** 2; return Math.round(2 * R * Math.asin(Math.sqrt(h))); };
const KINDS = {
  eat: 'nwr["amenity"~"^(restaurant|cafe|bar|pub|fast_food|biergarten)$"]["name"]',
  shop: 'nwr["shop"~"^(alcohol|wine|beverages|supermarket|convenience|bakery|deli|greengrocer|party|confectionery)$"]["name"]',
};
async function overpass(query) {
  let last = "";
  for (const ep of OVERPASS) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
      const res = await fetch(ep, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "fiveshare-preview/1.0 (https://five.omanano.com)" }, body: "data=" + encodeURIComponent(query), signal: ctl.signal });
      clearTimeout(t);
      if (!res.ok) { last = ep + " " + res.status; continue; }
      const j = await res.json();
      if (j && Array.isArray(j.elements)) return { ok: true, elements: j.elements, via: new URL(ep).hostname };
      last = ep + " bad body";
    } catch (e) { last = ep + " " + (e && e.name === "AbortError" ? "timeout" : "error"); }
  }
  return { ok: false, error: last };
}
const shapePlace = (e, kind) => {
  const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
  if (!t.name || lat == null || lon == null) return null;
  const addr = [[t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" "), t["addr:city"]].filter(Boolean).join(", ") || null;
  const type = t.amenity || t.shop || "place";
  return { id: e.type[0] + e.id, name: t.name, kind, type, cuisine: t.cuisine ? String(t.cuisine).split(";").slice(0, 2).map((s) => s.replace(/_/g, " ")).join(", ") : null, lat, lon, address: addr, website: /^https?:\/\//.test(t.website || t["contact:website"] || "") ? (t.website || t["contact:website"]) : null, phone: t.phone || t["contact:phone"] || null, hours: t.opening_hours || null, delivery: t.delivery === "yes" || t.takeaway === "yes" || null };
};
async function nearby(req, env, ctx, url) {
  const lat = Number(url.searchParams.get("lat")), lon = Number(url.searchParams.get("lon"));
  const kind = url.searchParams.get("kind") === "shop" ? "shop" : "eat";
  const radius = Math.min(Math.max(Number(url.searchParams.get("radius")) || 1500, 300), 4000);
  if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) || (lat === 0 && lon === 0)) return fail(req, 400, "lat and lon required");
  const rl = Math.round(lat * 100) / 100, ro = Math.round(lon * 100) / 100, r = Math.round(radius / 250) * 250;
  const cache = caches.default, key = new Request("https://cache.fiveshare.internal/nearby/" + kind + "/" + rl + "/" + ro + "/" + r);
  let hit = await cache.match(key), data, cached = true;
  if (hit) data = await hit.json();
  else {
    cached = false;
    const q = "[out:json][timeout:12];(" + KINDS[kind] + "(around:" + r + "," + rl + "," + ro + "););out center tags 120;";
    const res = await overpass(q);
    if (!res.ok) return fail(req, 502, "OpenStreetMap Overpass is not answering right now (" + res.error + "). No places shown rather than made-up ones.");
    data = { via: res.via, at: nowIso(), places: res.elements.map((e) => shapePlace(e, kind)).filter(Boolean) };
    ctx.waitUntil(cache.put(key, new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=21600" } })));
  }
  const seen = new Set(), items = [];
  for (const p of data.places) { const k = p.name.toLowerCase() + "|" + Math.round(p.lat * 1000) + "|" + Math.round(p.lon * 1000); if (seen.has(k)) continue; seen.add(k); items.push({ ...p, distanceM: hav(lat, lon, p.lat, p.lon) }); }
  items.sort((a, b) => a.distanceM - b.distanceM);
  return json(req, { source: "OpenStreetMap contributors via Overpass (" + data.via + ")", fetchedAt: data.at, cached, kind, radius: r, items: items.slice(0, 40) });
}

async function placeImage(req, ctx, url) {
  const target = url.searchParams.get("url") || "";
  let t;
  try { t = new URL(target); } catch { return json(req, { image: null }); }
  if (t.protocol !== "https:" && t.protocol !== "http:") return json(req, { image: null });
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254|0\.)/.test(t.hostname) || !t.hostname.includes(".")) return json(req, { image: null });
  const key = new Request("https://five-cache.invalid/place-image?u=" + encodeURIComponent(t.href));
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit;
  let image = null;
  try {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch(t.href, { headers: { "User-Agent": "Mozilla/5.0 (compatible; five/1.0; +https://five.omanano.com)", Accept: "text/html" }, redirect: "follow", signal: ctl.signal });
    clearTimeout(timer);
    if (res.ok && /html/.test(res.headers.get("content-type") || "")) {
      const html = (await res.text()).slice(0, 400000);
      const m = /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*content=["']([^"']+)["']/i.exec(html) || /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["'](?:og:image|twitter:image)["']/i.exec(html);
      if (m) { try { const abs = new URL(m[1].replace(/&amp;/g, "&"), res.url || t.href); if (/^https?:$/.test(abs.protocol)) image = abs.href; } catch {} }
    }
  } catch {}
  const out = new Response(JSON.stringify({ image }), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=604800", "Access-Control-Allow-Origin": "*" } });
  ctx.waitUntil(cache.put(key, out.clone()));
  return out;
}

async function geocode(req, ctx, url) {
  const q = (url.searchParams.get("q") || "").trim().slice(0, 140);
  if (q.length < 3) return fail(req, 400, "q required");
  const cache = caches.default, key = new Request("https://cache.fiveshare.internal/geocode/" + encodeURIComponent(q.toLowerCase()));
  const hit = await cache.match(key);
  if (hit) return json(req, { ...(await hit.json()), cached: true });
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=" + encodeURIComponent(q), { headers: { "User-Agent": "fiveshare-preview/1.0 (https://five.omanano.com)" }, signal: ctl.signal });
    clearTimeout(t);
    if (!res.ok) return fail(req, 502, "OpenStreetMap geocoder answered " + res.status);
    const j = await res.json();
    const out = j[0] ? { found: true, lat: Number(j[0].lat), lon: Number(j[0].lon), label: j[0].display_name } : { found: false };
    ctx.waitUntil(cache.put(key, new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=2592000" } })));
    return json(req, { ...out, cached: false });
  } catch { return fail(req, 502, "OpenStreetMap geocoder is not answering"); }
}
const CART_SEL = "SELECT id, event_id AS eventId, list, label, qty, store_name AS storeName, store_kind AS storeKind, store_lat AS storeLat, store_lon AS storeLon, store_site AS storeSite, source, note, created_at AS createdAt FROM cart_items WHERE user_id = ?1 ";


/* ------------------------------------------- Tap Ins for music + games (user sessions, each with a Chain) */
const SPOTIFY_RE = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,32})(?:[?#].*)?$/;
const APPLE_RE = /^https:\/\/(?:embed\.)?music\.apple\.com\/([a-z]{2})\/(album|playlist|song|station)\/([^/?#]+)(?:\/([^/?#]+))?(?:[?#].*)?$/;
const slugTitle = (s) => { try { return decodeURIComponent(s).replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim(); } catch { return ""; } };
const metaTag = (html, prop) => { const m = new RegExp("<meta[^>]+(?:property|name)=[\"']" + prop + "[\"'][^>]*content=[\"']([^\"']*)[\"']", "i").exec(html) || new RegExp("<meta[^>]+content=[\"']([^\"']*)[\"'][^>]*(?:property|name)=[\"']" + prop + "[\"']", "i").exec(html); return m ? m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">") : null; };
async function timedFetch(u, init = {}, ms = 7000) { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms); try { return await fetch(u, { ...init, signal: ctl.signal }); } finally { clearTimeout(t); } }
/** Resolve a pasted Spotify / Apple Music link into real title + art. Never invents: returns { error } when it can't. */
async function resolveMusic(link) {
  const url = String(link || "").trim();
  let m = SPOTIFY_RE.exec(url);
  if (m) {
    const clean = "https://open.spotify.com/" + m[1] + "/" + m[2];
    try {
      const res = await timedFetch("https://open.spotify.com/oembed?url=" + encodeURIComponent(clean));
      if (!res.ok) return { error: "Spotify didn't recognise that link (" + res.status + ")" };
      const j = await res.json();
      if (!j.title) return { error: "Spotify returned no title for that link" };
      return { provider: "spotify", mediaType: m[1], mediaId: m[2], url: clean, embedUrl: "https://open.spotify.com/embed/" + m[1] + "/" + m[2], title: String(j.title).slice(0, 120), art: typeof j.thumbnail_url === "string" && /^https:\/\//.test(j.thumbnail_url) ? j.thumbnail_url : null, titleSrc: "spotify-oembed" };
    } catch { return { error: "Spotify's oEmbed isn't answering right now" }; }
  }
  m = APPLE_RE.exec(url);
  if (m) {
    const path = "/" + m[1] + "/" + m[2] + "/" + m[3] + (m[4] ? "/" + m[4] : "");
    const q = /[?&]i=(\d+)/.exec(url);
    const clean = "https://music.apple.com" + path + (q ? "?i=" + q[1] : "");
    let title = null, art = null, src = "url-slug";
    try {
      const res = await timedFetch(clean, { headers: { "User-Agent": "Mozilla/5.0 (compatible; fiveshare-preview/1.0; +https://five.omanano.com)", "Accept-Language": "en-US,en;q=0.9" } }, 6000);
      if (res.ok) { const html = (await res.text()).slice(0, 200000); const t = metaTag(html, "og:title"), im = metaTag(html, "og:image"); if (t) { title = t.replace(/\s+on Apple Music$/i, "").slice(0, 120); src = "apple-og"; } if (im && /^https:\/\//.test(im)) art = im.replace(/\{w\}x\{h\}[a-z]*\.\{f\}/, "600x600bb.jpg"); }
    } catch { /* fall back to the slug */ }
    if (!title) title = slugTitle(m[3]).slice(0, 120);
    if (!title) return { error: "Couldn't read a title from that Apple Music link" };
    return { provider: "apple", mediaType: m[2], mediaId: (m[4] || m[3]).slice(0, 40), url: clean, embedUrl: "https://embed.music.apple.com" + path + (q ? "?i=" + q[1] : ""), title, art, titleSrc: src };
  }
  return { error: "Paste a Spotify (open.spotify.com) or Apple Music (music.apple.com) track, album or playlist link" };
}
const PLATFORMS = ["PS5", "Xbox", "PC", "Switch", "Mobile", "Other"];
async function joinChain(env, user, eventId, want) {
  const meta = await env.DB.prepare("SELECT chain_root FROM tapin_meta WHERE event_id = ?1").bind(eventId).first();
  if (!meta || !meta.chain_root) return;
  const root = await env.DB.prepare("SELECT id, user_id, world FROM line_posts WHERE id = ?1").bind(meta.chain_root).first();
  if (!root || root.user_id === user.id) return;
  const mine = await env.DB.prepare("SELECT id FROM line_posts WHERE root_id = ?1 AND user_id = ?2 AND scope = 'tapin-join'").bind(root.id, user.id).first();
  if (want && !mine) await env.DB.prepare("INSERT INTO line_posts (id, user_id, scope, world, event_id, body, created_at, parent_id, root_id, is_addon) VALUES (?1, ?2, 'tapin-join', ?3, ?4, 'Tapped in.', ?5, ?6, ?6, 0)").bind(crypto.randomUUID(), user.id, root.world, eventId, nowIso(), root.id).run();
  if (!want && mine) await env.DB.prepare("DELETE FROM line_posts WHERE id = ?1").bind(mine.id).run();
}
async function createSession(req, env, user, origin) {
  const b = await body(req, 20000);
  if (!b) return fail(req, 400, "Invalid JSON body");
  const kind = b.kind === "game" ? "game" : b.kind === "music" ? "music" : null;
  if (!kind) return fail(req, 400, "kind must be music or game");
  const st = b.start ? Date.parse(b.start) : Date.now() + 5 * 60000;
  if (isNaN(st)) return fail(req, 400, "Pick a time");
  if (st < Date.now() - 3600e3 || st > Date.now() + 120 * 864e5) return fail(req, 400, "Pick a time within the next few months");
  if (limited("ue:" + user.id, 6)) return fail(req, 429, "Slow down a little");
  let title, category, label, desc, image = null, url = null, meta = {}, rootBody;
  if (kind === "music") {
    const r = await resolveMusic(b.link);
    if (r.error) return fail(req, 400, r.error);
    const custom = cleanText(b.title, 100);
    title = (custom && custom.length >= 3 ? custom : "Listening: " + r.title).slice(0, 140);
    category = "Music · Listening"; label = r.provider === "spotify" ? "Spotify" : "Apple Music"; url = r.url; image = r.art;
    desc = "Listening Tap In for " + r.title + ". Tap in to join the chain.";
    meta = { provider: r.provider, media_type: r.mediaType, media_id: r.mediaId, media_url: r.url, embed_url: r.embedUrl, art_url: r.art, title_src: r.titleSrc };
    rootBody = "Listening to " + r.title + ". Tap in and join the chain.";
  } else {
    const game = cleanText(b.game, 60); const platform = PLATFORMS.includes(b.platform) ? b.platform : null;
    if (game.length < 2) return fail(req, 400, "Which game?");
    if (!platform) return fail(req, 400, "Pick a platform");
    const link = typeof b.link === "string" && b.link.trim() ? b.link.trim().slice(0, 300) : null;
    if (link && !/^https:\/\/[^\s<>"]+$/.test(link)) return fail(req, 400, "Links must start with https://");
    const custom = cleanText(b.title, 100);
    title = (custom && custom.length >= 3 ? custom : game + " · " + platform).slice(0, 140);
    category = "Games · " + platform; label = platform; url = link;
    const crew = cleanText(b.crew, 60) || null, code = cleanText(b.inviteCode, 40) || null;
    desc = [game + " on " + platform, crew ? "Crew: " + crew : null, code ? "Invite code: " + code : null].filter(Boolean).join(" · ");
    meta = { game, platform, crew, invite_code: code, link };
    rootBody = title + (crew ? " (" + crew + ")" : "") + ". Tap in to join the crew.";
  }
  const id = "ue-" + crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const end = new Date(st + (kind === "music" ? 24 : 8) * 3600e3).toISOString();
  const rootId = crypto.randomUUID(), now = nowIso();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO user_events (id, user_id, title, start_iso, end_iso, school_id, location_label, venue, category, price, description, url, image_url, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,NULL,?8,NULL,?9,?10,?11,?12)").bind(id, user.id, title, new Date(st).toISOString(), end, user.school || null, label, category, desc, url, image, now),
    env.DB.prepare("INSERT INTO tapin_meta (event_id, kind, provider, media_type, media_id, media_url, embed_url, art_url, title_src, game, platform, crew, invite_code, link, chain_root) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)")
      .bind(id, kind, meta.provider || null, meta.media_type || null, meta.media_id || null, meta.media_url || null, meta.embed_url || null, meta.art_url || null, meta.title_src || null, meta.game || null, meta.platform || null, meta.crew || null, meta.invite_code || null, meta.link || null, rootId),
    env.DB.prepare("INSERT INTO line_posts (id, user_id, scope, world, event_id, body, created_at, is_addon) VALUES (?1,?2,'tapin-root','all',?3,?4,?5,0)").bind(rootId, user.id, id, rootBody.slice(0, 280), now),
    env.DB.prepare("INSERT OR IGNORE INTO rsvps (event_id, user_id, created_at) VALUES (?1, ?2, ?3)").bind(id, user.id, now),
  ]);
  await logActivity(env, "event_create", user, id, { title, kind });
  const r = await env.DB.prepare(UE_SELECT + "WHERE e.id = ?1").bind(id).first();
  return json(req, { event: shapeUE(origin)(r) }, 201);
}

/* ---------------------------------------------------------------- router */
async function handle(req, env, ctx) {
  const url = new URL(req.url);
  const origin = url.origin;
  const p = url.pathname.replace(/\/+$/, "") || "/";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(req) });
  const pm = /^\/(?:u\/|@)([A-Za-z0-9_.]{1,30})$/.exec(p);
  if (pm && (req.method === "GET" || req.method === "HEAD")) return profilePage(req, env, pm[1].toLowerCase(), url);
  if (p === "/place" && (req.method === "GET" || req.method === "HEAD")) return placePage(req, env, url);
  if (p === "/api/username/check" && req.method === "GET") {
    const me = await currentUser(req, env);
    const st = await usernameState(env, url.searchParams.get("u"), me ? me.id : null);
    const sugg = st.available ? [] : await usernameSuggestions(env, url.searchParams.get("u") || url.searchParams.get("base"));
    return json(req, { ...st, suggestions: sugg });
  }
  const lnm = /^\/l\/([A-Za-z0-9_-]{1,64})$/.exec(p);
  if (lnm && (req.method === "GET" || req.method === "HEAD")) return linePage(req, env, lnm[1], url);
  const ogm = /^\/og\/(l|u)\/([A-Za-z0-9_.-]{1,64})\.png$/.exec(p);
  if (ogm && (req.method === "GET" || req.method === "HEAD")) return ogImage(req, env, ctx, ogm[1], ogm[2], url);
  const tm = /^\/tap\/([A-Za-z0-9_:-]{1,64})$/.exec(p);
  if (tm && (req.method === "GET" || req.method === "HEAD")) return tapPage(req, env, ctx, tm[1], url);
  // Approximate location from Cloudflare's edge (request.cf). Nothing is logged or stored: no IP, no coordinates.
  if (p === "/api/geo" && (req.method === "GET" || req.method === "HEAD")) {
    const cf = req.cf || {};
    const num = (v) => { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
    return json(req, { city: cf.city || null, region: cf.region || null, regionCode: cf.regionCode || null, country: cf.country || null, latitude: num(cf.latitude), longitude: num(cf.longitude), approximate: true });
  }
  if (p === "/" || p === "/api" || p === "/api/health") return json(req, { ok: true, service: "fiveshare-api", features: ["auth", "rsvp", "chat", "rooms", "line", "line-omg", "line-repost", "line-views", "follow", "telemetry", "admin", "location", "tap", "profiles", "user_events", "username_login", "bio", "photo_posts", "geo", "activity", "nearby", "geocode", "cart", "sessions", "music-oembed", "chains"] });

  // Small images stored as data URLs are served as real images (keeps JSON lean).
  const im = /^\/api\/(avatar|line-image|event-image)\/([A-Za-z0-9_-]{1,64})$/.exec(p);
  if (im && req.method === "GET") {
    const row = im[1] === "avatar" ? await env.DB.prepare("SELECT avatar_url AS v FROM users WHERE id = ?1").bind(im[2]).first() : im[1] === "event-image" ? await env.DB.prepare("SELECT image_url AS v FROM user_events WHERE id = ?1").bind(im[2]).first() : await env.DB.prepare("SELECT image_url AS v FROM line_posts WHERE id = ?1").bind(im[2]).first();
    const m = row && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(row.v || "");
    if (!m) return new Response("Not found", { status: 404 });
    return new Response(unb64(m[2]), { headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=86400", "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff" } });
  }

  if (p === "/api/auth/signup" && req.method === "POST") {
    const b = await body(req, 120000);
    if (!b) return fail(req, 400, "Invalid JSON body");
    const email = cleanEmail(b.email), name = cleanName(b.name), school = typeof b.school === "string" ? b.school.trim().toLowerCase() : "";
    const password = typeof b.password === "string" ? b.password : "";
    const username = typeof b.username === "string" && b.username.trim() ? b.username.trim().replace(/^@/, "").toLowerCase() : null;
    const avatar = cleanImage(b.avatarUrl ?? b.avatar ?? null, 110000);
    const location = cleanLoc(b.location ?? null);
    const bio = cleanBio(b.bio ?? null);
    const bday = validateBirthday(b.birthday), sexv = validateSex(b.sex, b.sexOther ?? b.sex_other);
    if (bio === undefined || (bio && bio.length > 160)) return fail(req, 400, "Bio is 160 characters or fewer");
    if (location === undefined) return fail(req, 400, "Pick a campus or city for your location");
    if (!EMAIL.test(email) || email.length > 254) return fail(req, 400, "Enter a valid email");
    if (name.length < 1 || name.length > 60) return fail(req, 400, "Name must be 1-60 characters");
    // School is optional: people not on a campus join as "local" (East Coast city local).
    const schoolId = !school || school === "other" ? "local" : school;
    if (!SCHOOL_RE.test(schoolId)) return fail(req, 400, "Pick your school, or Not on campus");
    if (!username) return fail(req, 400, "Pick an @username", { code: "username_required", field: "username" });
    const pwProblem = passwordProblem(password, { email, username });
    if (pwProblem) return fail(req, 400, pwProblem, { code: "weak_password", field: "password" });
    if (!bday.ok) {
      if (bday.code === "under_13") { await logActivity(env, "age_block", null, null, { context: "signup" }); return fail(req, 403, "You need to be 13 or older to use five. We haven't saved anything.", { code: "under_13", field: "birthday" }); }
      return fail(req, 400, bday.message, { code: "birthday_" + bday.code, field: "birthday" });
    }
    if (!sexv.ok) return fail(req, 400, sexv.message, { code: "sex_" + sexv.code, field: "sex" });
    if (username && !USERNAME.test(username)) return fail(req, 400, USERNAME_MSG, { code: "username_invalid", field: "username" });
    if (username && (await reservedBlocked(env, username, null))) return fail(req, 409, "@" + username + " is taken", { code: "username_taken", field: "username" });
    if (username && sourceById(username)?.profile && sourceById(username).claimed === false && !(await approvedClaim(env, username))) return fail(req, 409, "@" + username + " is reserved until that profile is claimed");
    if (avatar === undefined) return fail(req, 400, "Profile photo must be a small JPEG/PNG/WebP (under 80KB) or an https link");
    if (limited("signup:" + (req.headers.get("CF-Connecting-IP") || ""), 8)) return fail(req, 429, "Slow down a little");
    const exists = await env.DB.prepare("SELECT id FROM users WHERE email = ?1").bind(email).first();
    if (exists) return fail(req, 409, "An account with that email already exists. Log in instead?", { code: "email_taken", field: "email" });
    if (username && (await env.DB.prepare("SELECT id FROM users WHERE lower(username) = ?1").bind(username).first())) return fail(req, 409, "@" + username + " is taken", { code: "username_taken", field: "username" });
    const id = crypto.randomUUID();
    const hash = await hashPassword(password);
    const created = nowIso();
    try {
      await env.DB.prepare("INSERT INTO users (id, email, name, school, password_hash, created_at, username, avatar_url, location, bio, birthday, sex, sex_other) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)").bind(id, email, name, schoolId, hash, created, username, avatar, location, bio, bday.date, sexv.sex, sexv.sexOther).run();
    } catch { return fail(req, 409, "An account with that email or username already exists"); }
    const s = await newSession(env, id);
    const u = { id, email, name, school: schoolId, username, avatar_url: avatar, location, bio, created_at: created, birthday: bday.date, sex: sexv.sex, sex_other: sexv.sexOther };
    // The activity log never gets the birthday or sex.
    await logActivity(env, "signup", u, null, { hasUsername: Boolean(username), hasAvatar: Boolean(avatar), location });
    return json(req, { token: s.token, expiresAt: s.expiresAt, user: profile(u, origin) }, 201);
  }

  if (p === "/api/auth/login" && req.method === "POST") {
    const b = await body(req);
    if (!b) return fail(req, 400, "Invalid JSON body");
    // Sign in with an email or an @username (backward compatible: { email, password } still works).
    const idRaw = String(b.identifier ?? b.login ?? b.email ?? b.username ?? "").trim().toLowerCase();
    const password = typeof b.password === "string" ? b.password : "";
    const email = idRaw.includes("@") && !idRaw.startsWith("@") ? cleanEmail(idRaw) : null;
    const uname = !email ? idRaw.replace(/^@+/, "") : null;
    if ((!email && !(uname && USERNAME.test(uname))) || !password || password.length > 200) return fail(req, 400, "Email or @username and password are required");
    if (limited("login:" + (email || uname), 10) || limited("loginip:" + (req.headers.get("CF-Connecting-IP") || ""), 40)) return fail(req, 429, "Too many tries. Wait a minute and try again.", { code: "rate_limited" });
    const u = email ? await env.DB.prepare("SELECT * FROM users WHERE email = ?1").bind(email).first() : await env.DB.prepare("SELECT * FROM users WHERE username = ?1").bind(uname).first();
    if (!u) { await burnVerify(password); return fail(req, 401, email ? "Wrong email or password" : "Wrong @username or password", { code: "bad_credentials" }); }
    if (!(await verifyPassword(password, u.password_hash))) return fail(req, 401, email ? "Wrong email or password" : "Wrong @username or password", { code: "bad_credentials" });
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND expires_at < ?2").bind(u.id, nowIso()).run().catch(() => {});
    const s = await newSession(env, u.id);
    await logActivity(env, "login", u, null, null);
    return json(req, { token: s.token, expiresAt: s.expiresAt, user: profile(u, origin) });
  }

  if (p === "/api/auth/me" && req.method === "GET") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Not signed in");
    const r = await env.DB.prepare("SELECT event_id FROM rsvps WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 500").bind(u.id).all();
    return json(req, { user: profile(u, origin), going: r.results.map((x) => x.event_id) });
  }

  if (p === "/api/auth/profile" && (req.method === "POST" || req.method === "PATCH")) {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Not signed in");
    const b = await body(req, 120000);
    if (!b) return fail(req, 400, "Invalid JSON body (photo must be under 80KB)");
    const next = { name: u.name, school: u.school, username: u.username, avatar_url: u.avatar_url, location: u.location || null, bio: u.bio || null, birthday: u.birthday || null, sex: u.sex || null, sex_other: u.sex_other || null };
    if (b.bio !== undefined) { const bi = cleanBio(b.bio); if (bi === undefined || (bi && bi.length > 160)) return fail(req, 400, "Bio is 160 characters or fewer"); next.bio = bi; }
    if (b.location !== undefined) { const l = cleanLoc(b.location); if (l === undefined) return fail(req, 400, "Pick a campus or city for your location"); next.location = l; }
    if (b.name !== undefined) { const n = cleanName(b.name); if (n.length < 1 || n.length > 60) return fail(req, 400, "Name must be 1-60 characters"); next.name = n; }
    if (b.school !== undefined) { const s = String(b.school).trim().toLowerCase(); if (s && s !== "other" && !SCHOOL_RE.test(s)) return fail(req, 400, "Pick your school, or Not on campus"); next.school = !s || s === "other" ? "local" : s; }
    if (b.username !== undefined) {
      const un = b.username ? String(b.username).trim().replace(/^@/, "").toLowerCase() : null;
      if (un && !USERNAME.test(un)) return fail(req, 400, USERNAME_MSG);
      if (un && un !== u.username && (await reservedBlocked(env, un, u.id))) return fail(req, 409, "@" + un + " is taken");
      if (un && un !== u.username && (await env.DB.prepare("SELECT id FROM users WHERE lower(username) = ?1").bind(un).first())) return fail(req, 409, "@" + un + " is taken");
      next.username = un;
    }
    // Birthday is set once (the 13+ gate can't be walked back by editing it) and only for the owner. Under 13: nothing is stored.
    if (b.birthday !== undefined) {
      const bd = validateBirthday(b.birthday);
      if (!bd.ok) {
        if (bd.code === "under_13") { await logActivity(env, "age_block", u, null, { context: "profile" }); return fail(req, 403, "You need to be 13 or older to use five. We haven't saved your birthday.", { code: "under_13", field: "birthday" }); }
        return fail(req, 400, bd.message, { code: "birthday_" + bd.code, field: "birthday" });
      }
      if (u.birthday && u.birthday !== bd.date) return fail(req, 409, "Your birthday is already set and can't be changed here.", { code: "birthday_locked", field: "birthday" });
      next.birthday = bd.date;
    }
    if (b.sex !== undefined) { const sx = validateSex(b.sex, b.sexOther ?? b.sex_other); if (!sx.ok) return fail(req, 400, sx.message, { code: "sex_" + sx.code, field: "sex" }); next.sex = sx.sex; next.sex_other = sx.sexOther; }
    if (b.avatarUrl !== undefined || b.avatar !== undefined) { const a = cleanImage(b.avatarUrl ?? b.avatar, 110000); if (a === undefined) return fail(req, 400, "Profile photo must be a small JPEG/PNG/WebP (under 80KB) or an https link"); next.avatar_url = a; }
    await env.DB.prepare("UPDATE users SET name = ?1, school = ?2, username = ?3, avatar_url = ?4, location = ?5, bio = ?7, birthday = ?8, sex = ?9, sex_other = ?10 WHERE id = ?6").bind(next.name, next.school, next.username, next.avatar_url, next.location, u.id, next.bio, next.birthday, next.sex, next.sex_other).run();
    if (b.showSchool !== undefined) { next.show_school = b.showSchool && u.edu_confirmed ? 1 : 0; await env.DB.prepare("UPDATE users SET show_school = ?1 WHERE id = ?2").bind(next.show_school, u.id).run(); }
    await logActivity(env, "profile_update", { ...u, school: next.school }, null, { fields: Object.keys(b).filter((k) => ["name", "school", "username", "avatarUrl", "avatar", "location", "bio", "birthday", "sex"].includes(k)) });
    return json(req, { user: profile({ ...u, ...next }, origin) });
  }

  // Sign-up step 1 asks this so "you already have an account" shows before the person fills in three more steps.
  if (p === "/api/auth/email-check" && req.method === "GET") {
    if (limited("emailchk:" + (req.headers.get("CF-Connecting-IP") || ""), 30)) return fail(req, 429, "Slow down a little", { code: "rate_limited" });
    const e = cleanEmail(url.searchParams.get("email"));
    if (!EMAIL.test(e) || e.length > 254) return json(req, { valid: false, available: false });
    const row = await env.DB.prepare("SELECT 1 AS x FROM users WHERE email = ?1").bind(e).first();
    return json(req, { valid: true, available: !row });
  }

  // Change password while signed in (current password required). Other sessions are signed out. No email involved.
  if (p === "/api/auth/password" && req.method === "POST") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Not signed in");
    const b = await body(req);
    if (!b) return fail(req, 400, "Invalid JSON body");
    const cur = typeof b.currentPassword === "string" ? b.currentPassword : "", next = typeof b.newPassword === "string" ? b.newPassword : "";
    if (limited("pw:" + u.id, 6)) return fail(req, 429, "Too many tries. Wait a minute and try again.", { code: "rate_limited" });
    const row = await env.DB.prepare("SELECT password_hash FROM users WHERE id = ?1").bind(u.id).first();
    if (!cur || cur.length > 200 || !row || !(await verifyPassword(cur, row.password_hash))) return fail(req, 401, "Your current password isn't right", { code: "bad_credentials", field: "currentPassword" });
    const prob = passwordProblem(next, { email: u.email, username: u.username });
    if (prob) return fail(req, 400, prob, { code: "weak_password", field: "newPassword" });
    await env.DB.prepare("UPDATE users SET password_hash = ?1 WHERE id = ?2").bind(await hashPassword(next), u.id).run();
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND token != ?2").bind(u.id, u.token).run();
    await logActivity(env, "password_change", u, null, null);
    return json(req, { ok: true });
  }

  if (p === "/api/auth/logout" && req.method === "POST") {
    const u = await currentUser(req, env);
    if (u) await env.DB.prepare("DELETE FROM sessions WHERE token = ?1").bind(u.token).run();
    return json(req, { ok: true });
  }

  if (p === "/api/telemetry" && req.method === "POST") {
    const b = await body(req, 4096);
    const type = b && typeof b.eventType === "string" ? b.eventType : "";
    if (!TELEMETRY.has(type)) return fail(req, 400, "Unknown eventType");
    const ip = req.headers.get("CF-Connecting-IP") || "anon";
    if (limited("tel:" + ip, 60)) return fail(req, 429, "Slow down a little");
    const u = await currentUser(req, env);
    const target = typeof b.targetId === "string" && EVENT_ID.test(b.targetId) ? b.targetId : null;
    const meta = {};
    for (const k of ["q", "filter", "school", "value", "title", "world", "view"]) if (typeof b[k] === "string" && b[k]) meta[k] = b[k].slice(0, 140);
    if (!u && typeof b.school === "string" && SCHOOL_RE.test(b.school)) meta.school = b.school;
    await logActivity(env, type, u, target, Object.keys(meta).length ? meta : null);
    return json(req, { ok: true }, 202);
  }

  const srcRoute = /^\/api\/sources\/([a-z0-9_.]{1,30})\/(claim|takedown)$/.exec(p);
  if (srcRoute && req.method === "POST") {
    const source = sourceForRoute(srcRoute[1]);
    const live = source && source.claimed === false ? await approvedClaim(env, source.id) : null;
    const open = source ? { ...source, claimed: live ? true : source.claimed } : null;
    const b = (await body(req)) || {};
    const target = srcRoute[2] === "takedown" ? (open || { id: srcRoute[1].toLowerCase(), profile: true }) : open;
    const built = srcRoute[2] === "claim" ? buildClaim(open, b) : buildTakedown(target, b);
    if (built.error) return fail(req, 400, built.error);
    if (limited("src:" + (req.headers.get("CF-Connecting-IP") || "anon"), 8)) return fail(req, 429, "Slow down a little");
    try { await saveRequest(env, built.row); } catch { return fail(req, 500, "Couldn't save that request"); }
    return json(req, { ok: true, status: "pending", id: built.row.id, code: built.row.code || null });
  }
  if (p === "/api/admin/sources" && req.method === "GET") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Not signed in");
    if (!isAdminEmail(u.email)) return fail(req, 403, "Admins only");
    return json(req, await adminSourceBoard(env));
  }
  if (p === "/api/admin/sources/claim" && req.method === "POST") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Not signed in");
    if (!isAdminEmail(u.email)) return fail(req, 403, "Admins only");
    const b = (await body(req)) || {};
    const source = sourceForRoute(typeof b.sourceId === "string" ? b.sourceId : "");
    const built = buildOutreachClaim(source, b.email);
    if (built.error) return fail(req, 400, built.error);
    const who = await env.DB.prepare("SELECT id FROM users WHERE lower(email) = ?1").bind(built.row.email).first();
    if (who) built.row.owner_user_id = who.id;
    try { await saveRequest(env, built.row); } catch { return fail(req, 500, "Couldn't save that claim"); }
    return json(req, { ok: true, status: "approved", sourceId: source.id, ownerUserId: built.row.owner_user_id });
  }
  if (p === "/api/admin/sources/review" && req.method === "POST") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Not signed in");
    if (!isAdminEmail(u.email)) return fail(req, 403, "Admins only");
    const b = (await body(req)) || {};
    const id = typeof b.id === "string" ? b.id : "";
    if (!id) return fail(req, 400, "id required");
    let owner = null;
    const reviewed = await reviewRequest(env, id, b.approve !== false, null);
    if (!reviewed) return fail(req, 404, "No such request");
    if (b.approve !== false && reviewed.kind === "claim" && reviewed.email) {
      const who = await env.DB.prepare("SELECT id FROM users WHERE lower(email) = ?1").bind(reviewed.email).first();
      owner = who ? who.id : null;
      if (owner) await env.DB.prepare("UPDATE source_claims SET owner_user_id = ?2 WHERE id = ?1").bind(id, owner).run();
    }
    return json(req, { ok: true, status: b.approve === false ? "rejected" : "approved", sourceId: reviewed.source_id, ownerUserId: owner });
  }

  // Verified (school accounts only for now): set by an admin, never self-serve.
  if (p === "/api/admin/verify" && req.method === "POST") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Not signed in");
    if (!isAdminEmail(u.email)) return fail(req, 403, "Admins only");
    const b = (await body(req)) || {};
    const h = typeof b.username === "string" ? b.username.replace(/^@/, "").toLowerCase() : "";
    if (!USERNAME.test(h)) return fail(req, 400, "username required");
    const vt = b.type === "student" ? "student" : "school";
    const r = await env.DB.prepare("UPDATE users SET verified = ?2, verified_type = ?3 WHERE username = ?1").bind(h, b.verified === false ? 0 : 1, b.verified === false ? null : vt).run();
    if (!r.meta || !r.meta.changes) return fail(req, 404, "No such user");
    return json(req, { ok: true, username: h, verified: b.verified !== false, type: b.verified === false ? null : vt });
  }
  if (p === "/api/admin/overview" || p === "/api/admin/export") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Not signed in");
    if (!isAdminEmail(u.email)) return fail(req, 403, "Admins only");
    if (p === "/api/admin/overview") return json(req, await adminOverview(env, origin));
    const text = await adminExport(env);
    const h = headers(req, { "Content-Type": "application/x-ndjson; charset=utf-8", "Content-Disposition": 'attachment; filename="five-training-data.jsonl"' });
    return new Response(text, { status: 200, headers: h });
  }

  // Public @username profile: safe fields only (never email, password hash or tokens).
  const um = /^\/api\/users\/@?([A-Za-z0-9_.]{1,30})$/.exec(p);
  if (um && req.method === "GET") {
    const viewer = await currentUser(req, env);
    const row = await env.DB.prepare("SELECT id, name, username, school, avatar_url, location, bio, created_at, verified, verified_type, edu_confirmed, show_school FROM users WHERE username = lower(?1)").bind(um[1]).first();
    if (!row) {
      const src = sourceById(um[1]);
      if (src?.profile) return json(req, await virtualSourceProfile(env, src, viewer, origin));
      return fail(req, 404, "No one on five goes by @" + um[1].toLowerCase());
    }
    const [lines, cnt, going, hosted] = await env.DB.batch([
      env.DB.prepare(LINE_SELECT + "AND p.user_id = ?3 AND (p.world != 'followers' OR p.user_id = ?1 OR EXISTS(SELECT 1 FROM user_follows vf WHERE vf.follower_id = ?1 AND vf.followee_id = p.user_id)) ORDER BY p.created_at DESC LIMIT 50").bind(viewer ? viewer.id : "", nowIso(), row.id),
      env.DB.prepare("SELECT COUNT(*) AS n FROM line_posts WHERE user_id = ?1 AND (expires_at IS NULL OR expires_at > ?2)").bind(row.id, nowIso()),
      env.DB.prepare("SELECT event_id FROM rsvps WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 200").bind(row.id),
      env.DB.prepare(UE_SELECT + "WHERE e.user_id = ?1 ORDER BY e.start_iso ASC LIMIT 100").bind(row.id),
    ]);
    const fc = await followCounts(env, row.id);
    const iFollow = viewer ? Boolean(await env.DB.prepare("SELECT 1 AS y FROM user_follows WHERE follower_id = ?1 AND followee_id = ?2").bind(viewer.id, row.id).first()) : false;
    const av = imgUrl(origin, "avatar", row.id, row.avatar_url), lc = cnt.results[0]?.n ?? 0, gi = going.results.map((g) => g.event_id), he = hosted.results.map(shapeUE(origin));
    return json(req, { user: { name: row.name, username: row.username, avatarUrl: av, avatar_url: av, school: row.edu_confirmed && row.show_school ? row.school : "local", location: row.location || null, bio: row.bio || null, createdAt: row.created_at, created_at: row.created_at, isYou: Boolean(viewer && viewer.id === row.id), verified: Boolean(row.verified), verifiedType: row.verified ? (row.verified_type || "school") : null, followers: fc.followers, following: fc.following, iFollow },
      lines: lines.results.map(shapeLine(origin)), lineCount: lc, line_count: lc, goingEventIds: gi, going_event_ids: gi, hostedEvents: he, hosted_events: he });
  }

  // Batch social counts for the Trending board: going count, Line count and up to 3 faces per event. Public, read-only.
  if (p === "/api/events/activity" && req.method === "GET") {
    const ids = [...new Set((url.searchParams.get("ids") || "").split(",").map((x) => x.trim()).filter((x) => x && EVENT_ID.test(x) && !x.startsWith("room:")))].slice(0, 80);
    if (!ids.length) return json(req, { items: {} });
    const ph = ids.map((_, i) => "?" + (i + 1)).join(",");
    const [g, l, f] = await env.DB.batch([
      env.DB.prepare("SELECT event_id, COUNT(*) AS n FROM rsvps WHERE event_id IN (" + ph + ") GROUP BY event_id").bind(...ids),
      env.DB.prepare("SELECT event_id, COUNT(*) AS n FROM line_posts WHERE event_id IN (" + ph + ") AND (expires_at IS NULL OR expires_at > ?" + (ids.length + 1) + ") GROUP BY event_id").bind(...ids, nowIso()),
      env.DB.prepare("SELECT * FROM (SELECT r.event_id, u.id, u.name, u.school, u.username, u.avatar_url, ROW_NUMBER() OVER (PARTITION BY r.event_id ORDER BY r.created_at DESC) AS rn FROM rsvps r JOIN users u ON u.id = r.user_id WHERE r.event_id IN (" + ph + ")) WHERE rn <= 3").bind(...ids),
    ]);
    const items = {};
    for (const id of ids) items[id] = { going: 0, lines: 0, faces: [] };
    for (const r of g.results) items[r.event_id].going = r.n;
    for (const r of l.results) items[r.event_id].lines = r.n;
    for (const r of f.results) items[r.event_id].faces.push({ id: r.id, name: r.name, school: r.school, username: r.username, avatarUrl: imgUrl(origin, "avatar", r.id, r.avatar_url) });
    return json(req, { items });
  }
  if (p === "/api/events" && req.method === "GET") {
    const host = (url.searchParams.get("host") || "").replace(/^@/, "").toLowerCase();
    const r = host
      ? await env.DB.prepare(UE_SELECT + "WHERE u.username = ?1 ORDER BY e.start_iso ASC LIMIT 200").bind(host).all()
      : await env.DB.prepare(UE_SELECT + "WHERE COALESCE(e.end_iso, e.start_iso) > ?1 ORDER BY e.start_iso ASC LIMIT 300").bind(new Date(Date.now() - 3 * 3600e3).toISOString()).all();
    return json(req, { events: r.results.map(shapeUE(origin)) });
  }
  if (p === "/api/events" && req.method === "POST") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Sign in to create an event");
    return createUserEvent(req, env, u, origin);
  }
  const de = /^\/api\/events\/(ue-[a-z0-9]{8,32})$/.exec(p);
  if (de && (req.method === "DELETE" || req.method === "GET")) {
    if (req.method === "GET") { const r = await env.DB.prepare(UE_SELECT + "WHERE e.id = ?1").bind(de[1]).first(); return r ? json(req, { event: shapeUE(origin)(r) }) : fail(req, 404, "That event is gone"); }
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Sign in first");
    const r = await env.DB.prepare("SELECT user_id FROM user_events WHERE id = ?1").bind(de[1]).first();
    if (!r) return fail(req, 404, "That event is gone");
    if (r.user_id !== u.id) return fail(req, 403, "Only the host can delete this event");
    await env.DB.batch([env.DB.prepare("DELETE FROM user_events WHERE id = ?1").bind(de[1]), env.DB.prepare("DELETE FROM rsvps WHERE event_id = ?1").bind(de[1]), env.DB.prepare("DELETE FROM tapin_meta WHERE event_id = ?1").bind(de[1]), env.DB.prepare("DELETE FROM line_posts WHERE event_id = ?1 AND scope IN ('tapin-root','tapin-join')").bind(de[1])]);
    await logActivity(env, "event_delete", u, de[1], null);
    return json(req, { ok: true });
  }

  if (p === "/api/line" && req.method === "GET") {
    const u = await currentUser(req, env);
    const r = await listLines(env, url, u, origin);
    if (r.error) return fail(req, r.status || 400, r.error);
    return json(req, r);
  }
  if (p === "/api/line" && req.method === "POST") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Sign in to drop a Line");
    return dropLine(req, env, u, origin);
  }
  if (p === "/api/line/worlds/feed" && req.method === "GET") {
    // Line Worlds: Sports (live scores + top performers), Sport trending, Entertainment gossip, Explore. Verified sources only (worker/line-worlds.mjs).
    const world = (url.searchParams.get("world") || "").toLowerCase();
    if (!WORLDS.includes(world)) return fail(req, 400, "Unknown world");
    const r = await worldFeed(world, { snapshot: worldsSnapshot, live: env.LINE_WORLDS_LIVE !== "0" });
    const res = json(req, r);
    res.headers.set("cache-control", "public, max-age=" + (world === "sports" ? 30 : 120));
    return res;
  }
  if (p === "/api/line/worlds" && req.method === "GET") {
    const r = await env.DB.prepare("SELECT world, COUNT(*) AS lines, MAX(created_at) AS latest FROM line_posts WHERE (expires_at IS NULL OR expires_at > ?1) GROUP BY world ORDER BY lines DESC LIMIT 80").bind(nowIso()).all();
    return json(req, { worlds: r.results });
  }
  const jm = /^\/api\/line\/([A-Za-z0-9_-]{1,64})\/(invite|join-chain)$/.exec(p);
  if (jm) {
    const u = await currentUser(req, env);
    if (jm[2] === "invite" && req.method === "GET") {
      const ok = await loadInvite(env, jm[1], u ? u.id : null);
      if (!ok) return fail(req, 404, UNAVAILABLE);
      let line = await env.DB.prepare(LINE_SELECT + "AND p.id = ?3").bind(u ? u.id : "", nowIso(), jm[1]).first();
      if (!line) return fail(req, 404, UNAVAILABLE);
      try { [line] = await attachSourceAvatars([line], env); } catch {}
      const st = await chainInviteState(env, ok.row, ok.root, u ? u.id : null, origin, url.searchParams.get("from"));
      return json(req, { line: shapeLine(origin)(line), signedIn: Boolean(u), ...st });
    }
    if (jm[2] === "join-chain" && req.method === "POST") {
      if (!u) return fail(req, 401, "Sign in to join the chain");
      if (limited("jc:" + u.id, 30)) return fail(req, 429, "Slow down a little");
      const ok = await loadInvite(env, jm[1], u.id);
      if (!ok) return fail(req, 404, UNAVAILABLE);
      const b = (await body(req, 2000)) || {};
      const fromH = String(b.from || "").replace(/^@+/, "").toLowerCase();
      const inv = USERNAME.test(fromH) ? await env.DB.prepare("SELECT id FROM users WHERE username = ?1").bind(fromH).first() : null;
      const rootId = chainRootOf(ok.row);
      await ensureMembers(env);
      await env.DB.prepare("INSERT OR IGNORE INTO line_chain_members (root_id, user_id, invited_by, joined_at) VALUES (?1, ?2, ?3, ?4)").bind(rootId, u.id, inv && inv.id !== u.id ? inv.id : null, nowIso()).run();
      await logActivity(env, "chain_join", u, rootId, { via: "invite", from: inv ? fromH : null });
      const st = await chainInviteState(env, ok.row, ok.root, u.id, origin, fromH);
      return json(req, { joined: true, ...st });
    }
  }
  // Anyone shown or credited in a seeded post (a brand, a venue, or a person whose public post is featured) can ask for it to come down.
  const tdm = /^\/api\/line\/(seed-[a-z0-9-]{1,59})\/takedown$/.exec(p);
  if (tdm && req.method === "POST") {
    if (!seedById(tdm[1])) return fail(req, 404, "That post is gone");
    const b = (await body(req)) || {};
    const built = buildTakedown({ id: "post:" + tdm[1], profile: true }, b);
    if (built.error) return fail(req, 400, built.error);
    if (limited("src:" + (req.headers.get("CF-Connecting-IP") || "anon"), 8)) return fail(req, 429, "Slow down a little");
    try { await saveRequest(env, built.row); } catch { return fail(req, 500, "Couldn't save that request"); }
    return json(req, { ok: true, status: "pending", id: built.row.id });
  }
  const lm = /^\/api\/line\/([A-Za-z0-9_-]{1,64})\/(like|save|delete|omg|repost|view)$/.exec(p);
  if (lm && req.method === "POST") {
    const u = await currentUser(req, env);
    if (lm[2] === "view") {
      // Live Ladder posts (fresh NYC festivals, live Dine posts) live in this isolate's memory only: sync first so a cold isolate finds them.
      if (isSeedId(lm[1]) && !seedById(lm[1])) await syncLiveLadder(env).catch(() => null);
      const exists = isSeedId(lm[1]) ? seedById(lm[1]) : await env.DB.prepare("SELECT id FROM line_posts WHERE id = ?1").bind(lm[1]).first();
      if (!exists) return fail(req, 404, "That Line is gone");
      const viewer = u ? "u:" + u.id : "a:" + (await sha((req.headers.get("CF-Connecting-IP") || "") + "|" + (req.headers.get("User-Agent") || ""))).slice(0, 20);
      await env.DB.prepare("INSERT OR IGNORE INTO line_views (post_id, viewer, created_at) VALUES (?1, ?2, ?3)").bind(lm[1], viewer, nowIso()).run();
      return json(req, { engagement: await lineEngagement(env, lm[1], u) });
    }
    if (!u) return fail(req, 401, "Sign in first");
    if (isSeedId(lm[1]) && !seedById(lm[1])) await syncLiveLadder(env).catch(() => null);
    const seed = isSeedId(lm[1]) ? seedById(lm[1]) : null;
    const post = seed ? { id: seed.id, user_id: seed.userId, seeded: true } : await env.DB.prepare("SELECT id, user_id FROM line_posts WHERE id = ?1").bind(lm[1]).first();
    if (!post) return fail(req, 404, "That Line is gone");
    if (lm[2] === "delete" && post.seeded) return fail(req, 403, "Seeded posts come down through Request removal");
    if (lm[2] === "delete") {
      if (post.user_id !== u.id && !isAdminEmail(u.email)) return fail(req, 403, "Not yours");
      await env.DB.batch([env.DB.prepare("DELETE FROM line_likes WHERE post_id = ?1").bind(post.id), env.DB.prepare("DELETE FROM line_saves WHERE post_id = ?1").bind(post.id), env.DB.prepare("DELETE FROM line_omg WHERE post_id = ?1").bind(post.id), env.DB.prepare("DELETE FROM line_reposts WHERE post_id = ?1").bind(post.id), env.DB.prepare("DELETE FROM line_views WHERE post_id = ?1").bind(post.id), env.DB.prepare("DELETE FROM line_posts WHERE id = ?1").bind(post.id)]);
      return json(req, { ok: true });
    }
    const table = { like: "line_likes", save: "line_saves", omg: "line_omg", repost: "line_reposts" }[lm[2]];
    const has = await env.DB.prepare("SELECT 1 AS y FROM " + table + " WHERE post_id = ?1 AND user_id = ?2").bind(post.id, u.id).first();
    if (has) await env.DB.prepare("DELETE FROM " + table + " WHERE post_id = ?1 AND user_id = ?2").bind(post.id, u.id).run();
    else await env.DB.prepare("INSERT OR IGNORE INTO " + table + " (post_id, user_id, created_at) VALUES (?1, ?2, ?3)").bind(post.id, u.id, nowIso()).run();
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM " + table + " WHERE post_id = ?1").bind(post.id).first();
    return json(req, { on: !has, count: n?.n ?? 0, engagement: await lineEngagement(env, post.id, u) });
  }
  // Follow graph: who you follow decides the Following tab on the Ladder, and the Ours (friends) list.
  const fm = /^\/api\/users\/@?([A-Za-z0-9_.]{3,20})\/follow$/.exec(p);
  if (fm && req.method === "POST") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Sign in to follow");
    const t = await env.DB.prepare("SELECT id, username FROM users WHERE username = lower(?1)").bind(fm[1]).first();
    if (!t) return fail(req, 404, "No one goes by @" + fm[1].toLowerCase());
    if (t.id === u.id) return fail(req, 400, "You can't follow yourself");
    const has = await env.DB.prepare("SELECT 1 AS y FROM user_follows WHERE follower_id = ?1 AND followee_id = ?2").bind(u.id, t.id).first();
    if (has) await env.DB.prepare("DELETE FROM user_follows WHERE follower_id = ?1 AND followee_id = ?2").bind(u.id, t.id).run();
    else { await env.DB.prepare("INSERT OR IGNORE INTO user_follows (follower_id, followee_id, created_at) VALUES (?1, ?2, ?3)").bind(u.id, t.id, nowIso()).run(); await logActivity(env, "follow", u, t.id, null); }
    // followCounts also has a "following" count; spread it first so the boolean the client reads is not overwritten by a number.
    const fc = await followCounts(env, t.id);
    return json(req, { followers: fc.followers, followingCount: fc.following, following: !has });
  }
  if ((p === "/api/me/following" || p === "/api/me/followers") && req.method === "GET") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Sign in first");
    const out = p.endsWith("following");
    const r = await env.DB.prepare("SELECT x.id, x.name, x.username, x.school, x.avatar_url, EXISTS(SELECT 1 FROM user_follows b WHERE b.follower_id = ?1 AND b.followee_id = x.id) AS iFollow, EXISTS(SELECT 1 FROM user_follows b WHERE b.follower_id = x.id AND b.followee_id = ?1) AS followsMe FROM user_follows f JOIN users x ON x.id = " + (out ? "f.followee_id" : "f.follower_id") + " WHERE " + (out ? "f.follower_id" : "f.followee_id") + " = ?1 AND x.username IS NOT NULL ORDER BY f.created_at DESC LIMIT 200").bind(u.id).all();
    return json(req, { people: r.results.map((x) => ({ id: x.id, name: x.name, username: x.username, school: x.school, avatarUrl: imgUrl(origin, "avatar", x.id, x.avatar_url), iFollow: Boolean(x.iFollow), followsMe: Boolean(x.followsMe) })) });
  }
  // five Wrapped: your year on five. Only the signed-in user's own aggregates (worker/wrapped.mjs has the privacy rules).
  if (p === "/api/wrapped" && req.method === "GET") {
    if (!wrappedOpen(env)) return fail(req, 404, "Not found"); // release gate: nothing before 30 Dec 2026
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Sign in to see your Wrapped");
    const q = parseWrappedQuery(url.searchParams);
    if (q.error) return fail(req, 400, q.error);
    if (limited("wrapped:" + u.id, 20)) return fail(req, 429, "Slow down a little");
    return json(req, await buildWrapped(env, u, { year: q.year, tz: q.tz, avatar: (id, raw) => imgUrl(origin, "avatar", id, raw) }));
  }
  if (p === "/api/me/pine-recent" && req.method === "GET") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Sign in first");
    return json(req, { items: await pineRecent(env, u, origin) });
  }
  if (p.startsWith("/api/dine/") || p.startsWith("/api/push/")) {
    const r = await handleDine(req, env, p, url, { currentUser, json, fail, body, limited, avatar: (id, raw) => imgUrl(origin, "avatar", id, raw) });
    if (r) return r;
  }
  // Chain media (rings, cast stories, bubbles): photos/videos in KV (worker/chains-media.mjs). Before /api/chains/:id routes.
  if (p === "/api/chains/media" || p.startsWith("/api/chains/media/")) {
    const r = await handleChainMedia(req, env, p, url, { currentUser, json, fail, limited });
    if (r) return r;
  }
  // Shared chains / crews / community pines + show mode (worker/chains-shared.mjs). Before event-chains and chains so its paths win.
  {
    const r = await handleSharedChains(req, env, p, url, { currentUser, json, fail, body, avatar: (id, raw) => imgUrl(origin, "avatar", id, raw), now: nowIso, limited, tapIn });
    if (r) return r;
  }
  if (p === "/api/event-chains" || p.startsWith("/api/event-chains/")) {
    const r = await handleEventChains(req, env, p, url, { currentUser, json, fail, body, avatar: (id, raw) => imgUrl(origin, "avatar", id, raw), now: nowIso, limited, tapIn, isSeedId, seedById, hiddenSeeds, eventEndHint: dineEventEnd });
    if (r) return r;
  }
  if (p === "/api/chains" || p.startsWith("/api/chains/")) {
    const r = await handleChains(req, env, p, { currentUser, json, fail, body, avatar: (id, raw) => imgUrl(origin, "avatar", id, raw), now: nowIso, tapIn });
    if (r) return r;
  }
  if (p === "/api/users" && req.method === "GET") {
    const u = await currentUser(req, env);
    const q = (url.searchParams.get("q") || "").trim().replace(/^@/, "").toLowerCase().replace(/[^a-z0-9_. ]/g, "").slice(0, 24);
    if (q.length < 2) return json(req, { people: [] });
    const r = await env.DB.prepare("SELECT x.id, x.name, x.username, x.school, x.avatar_url, EXISTS(SELECT 1 FROM user_follows b WHERE b.follower_id = ?2 AND b.followee_id = x.id) AS iFollow FROM users x WHERE x.username IS NOT NULL AND x.id != ?2 AND (x.username LIKE ?1 OR lower(x.name) LIKE ?1) ORDER BY x.username LIMIT 20").bind("%" + q + "%", u ? u.id : "").all();
    return json(req, { people: r.results.map((x) => ({ id: x.id, name: x.name, username: x.username, school: x.school, avatarUrl: imgUrl(origin, "avatar", x.id, x.avatar_url), iFollow: Boolean(x.iFollow), followsMe: false })) });
  }



  if (p === "/api/music/resolve" && req.method === "GET") { const r = await resolveMusic(url.searchParams.get("url")); return r.error ? fail(req, 400, r.error) : json(req, { track: r }); }
  if (p === "/api/sessions" && req.method === "POST") { const u = await currentUser(req, env); if (!u) return fail(req, 401, "Sign in to start a session"); return createSession(req, env, u, origin); }
  // OAuth hook for live "now playing" account linking. Not configured: needs developer credentials (see "needs").
  const om = /^\/api\/oauth\/(spotify|apple-music)\/(start|callback)$/.exec(p);
  if (om) {
    const sp = om[1] === "spotify";
    const have = sp ? Boolean(env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET) : Boolean(env.APPLE_MUSIC_TEAM_ID && env.APPLE_MUSIC_KEY_ID && env.APPLE_MUSIC_PRIVATE_KEY);
    return json(req, { configured: have, provider: om[1], status: "not_implemented", message: "Live now-playing linking is not enabled. Link-paste Tap Ins work without it.",
      needs: sp ? { secrets: ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET"], redirectUri: origin + "/api/oauth/spotify/callback", scopes: ["user-read-currently-playing", "user-read-playback-state", "user-read-recently-played"], flow: "Authorization Code with PKCE; store refresh token per user in D1 (oauth_links table)" }
        : { secrets: ["APPLE_MUSIC_TEAM_ID", "APPLE_MUSIC_KEY_ID", "APPLE_MUSIC_PRIVATE_KEY"], flow: "Sign a MusicKit developer token (ES256 JWT) in the Worker; the user token comes from MusicKit JS in the browser and is stored per user in D1 (oauth_links table)" } }, 501);
  }
  if (p === "/api/nearby" && req.method === "GET") return nearby(req, env, ctx, url);
  if (p === "/api/place-image" && req.method === "GET") return placeImage(req, ctx, url);
  if (p === "/api/place-image" && req.method === "GET") return placeImage(req, ctx, url);
  if (p === "/api/geocode" && req.method === "GET") return geocode(req, ctx, url);
  if (p === "/api/cart" || /^\/api\/cart\/[A-Za-z0-9_-]{1,64}\/(delete|qty)$/.test(p) || p === "/api/cart/clear") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Sign in to use your cart");
    if (p === "/api/cart" && req.method === "GET") { const r = await env.DB.prepare(CART_SEL + "ORDER BY created_at DESC LIMIT 200").bind(u.id).all(); return json(req, { items: r.results }); }
    if (p === "/api/cart" && req.method === "POST") {
      const b = await body(req); if (!b) return fail(req, 400, "Invalid JSON body");
      const label = cleanText(b.label, 80); if (label.length < 2) return fail(req, 400, "Name the item");
      const eventId = typeof b.eventId === "string" && EVENT_ID.test(b.eventId) ? b.eventId : null;
      const list = b.list === "tonight" ? "tonight" : eventId ? "event" : "tonight";
      const qty = Math.min(Math.max(parseInt(b.qty, 10) || 1, 1), 99);
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM cart_items WHERE user_id = ?1").bind(u.id).first();
      if ((n?.n ?? 0) >= 100) return fail(req, 400, "Your cart is full (100 items)");
      const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
      const site = typeof b.storeSite === "string" && /^https?:\/\/[^\s<>"]{3,300}$/.test(b.storeSite) ? b.storeSite : null;
      const source = b.source === "overpass" ? "overpass" : "user";
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO cart_items (id, user_id, event_id, list, label, qty, store_name, store_kind, store_lat, store_lon, store_site, source, note, created_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14)")
        .bind(id, u.id, eventId, list, label, qty, cleanText(b.storeName, 80) || null, b.storeKind === "eat" || b.storeKind === "shop" ? b.storeKind : null, num(b.storeLat), num(b.storeLon), site, source, cleanText(b.note, 120) || null, nowIso()).run();
      await logActivity(env, "cart_add", u, eventId, { source });
      const row = await env.DB.prepare(CART_SEL + "AND id = ?2").bind(u.id, id).first();
      return json(req, { item: row }, 201);
    }
    if (p === "/api/cart/clear" && req.method === "POST") {
      const b = (await body(req)) || {};
      if (typeof b.eventId === "string" && EVENT_ID.test(b.eventId)) await env.DB.prepare("DELETE FROM cart_items WHERE user_id = ?1 AND event_id = ?2").bind(u.id, b.eventId).run();
      else if (b.list === "tonight") await env.DB.prepare("DELETE FROM cart_items WHERE user_id = ?1 AND event_id IS NULL").bind(u.id).run();
      else await env.DB.prepare("DELETE FROM cart_items WHERE user_id = ?1").bind(u.id).run();
      return json(req, { ok: true });
    }
    const cm = /^\/api\/cart\/([A-Za-z0-9_-]{1,64})\/(delete|qty)$/.exec(p);
    if (cm && req.method === "POST") {
      if (cm[2] === "delete") { await env.DB.prepare("DELETE FROM cart_items WHERE id = ?1 AND user_id = ?2").bind(cm[1], u.id).run(); return json(req, { ok: true }); }
      const b = (await body(req)) || {}; const qty = Math.min(Math.max(parseInt(b.qty, 10) || 1, 1), 99);
      await env.DB.prepare("UPDATE cart_items SET qty = ?3 WHERE id = ?1 AND user_id = ?2").bind(cm[1], u.id, qty).run();
      return json(req, { ok: true, qty });
    }
    return fail(req, 405, "Method not allowed");
  }

  const m = /^\/api\/events\/([^/]+)\/(social|rsvp|messages)$/.exec(p);
  if (m) {
    const eventId = decodeURIComponent(m[1]);
    if (!EVENT_ID.test(eventId)) return fail(req, 400, "Bad event id");
    const isRoom = eventId.startsWith("room:");
    const action = m[2];
    if (action === "social" && req.method === "GET") {
      const u = await currentUser(req, env);
      return json(req, await social(env, eventId, u, origin));
    }
    if (action === "rsvp" && req.method === "POST") {
      if (isRoom) return fail(req, 400, "Rooms don't take RSVPs");
      const u = await currentUser(req, env);
      if (!u) return fail(req, 401, "Sign in to RSVP");
      const b = (await body(req)) || {};
      const existing = await env.DB.prepare("SELECT 1 AS yes FROM rsvps WHERE event_id = ?1 AND user_id = ?2").bind(eventId, u.id).first();
      const want = typeof b.going === "boolean" ? b.going : !existing;
      if (want && !existing) { await env.DB.prepare("INSERT OR IGNORE INTO rsvps (event_id, user_id, created_at) VALUES (?1, ?2, ?3)").bind(eventId, u.id, nowIso()).run(); await joinChain(env, u, eventId, true); await logActivity(env, "rsvp_on", u, eventId, typeof b.title === "string" ? { title: b.title.slice(0, 140) } : null); }
      if (!want && existing) { await env.DB.prepare("DELETE FROM rsvps WHERE event_id = ?1 AND user_id = ?2").bind(eventId, u.id).run(); await joinChain(env, u, eventId, false); await onTapOut(env, u.id, eventId); await logActivity(env, "rsvp_off", u, eventId, null); }
      return json(req, await social(env, eventId, u, origin));
    }
    if (action === "messages" && req.method === "POST") {
      const u = await currentUser(req, env);
      if (!u) return fail(req, 401, "Sign in to chat");
      const b = await body(req);
      const text = cleanText(b && b.body, 500);
      if (!text) return fail(req, 400, "Message cannot be empty");
      if (text.length > 500) return fail(req, 400, "Message must be 500 characters or fewer");
      const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM messages WHERE user_id = ?1 AND created_at > ?2").bind(u.id, new Date(Date.now() - 60000).toISOString()).first();
      if ((recent?.n ?? 0) >= 20) return fail(req, 429, "Slow down a little");
      const msg = { id: crypto.randomUUID(), userId: u.id, name: u.name, school: u.school, username: u.username || null, avatarUrl: imgUrl(origin, "avatar", u.id, u.avatar_url), body: text, createdAt: nowIso() };
      await env.DB.prepare("INSERT INTO messages (id, event_id, user_id, body, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(msg.id, eventId, u.id, text, msg.createdAt).run();
      await logActivity(env, isRoom ? "room_message" : "event_chat", u, eventId, { length: text.length });
      return json(req, { message: msg }, 201);
    }
    return fail(req, 405, "Method not allowed");
  }
  return fail(req, 404, "Not found");
}

export default {
  async fetch(req, env, ctx) {
    try { return await handle(req, env, ctx); }
    catch (e) { return fail(req, 500, "Server error"); }
  },
  // Cron Trigger (wrangler config: [triggers] crons = ["*/5 * * * *"]): sends due Dine reminders by Web Push.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(Promise.all([
      sendDueReminders(env).then((r) => { if (r.due) console.log("dine reminders", JSON.stringify(r)); }).catch((e) => console.log("dine reminders failed", String(e && e.message))),
      syncLiveLadder(env, { force: true }).then((r) => { if (r) console.log("line ladder refreshed", JSON.stringify(r.counts)); }).catch((e) => console.log("line ladder refresh failed", String(e && e.message))),
    ]));
  },
};
