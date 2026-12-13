// fiveshare-api: sign-in, RSVP, event chat, Rooms, the Line (Ladder / Worlds / Yours / Chains / Drop),
// activity recording and an admin dashboard for https://fiveshare.pages.dev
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
    if (u.protocol === "https:" && (u.hostname === "fiveshare.pages.dev" || u.hostname.endsWith(".fiveshare.pages.dev"))) return origin;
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
const fail = (req, status, error) => json(req, { error }, status);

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
async function sha(s) { const d = await crypto.subtle.digest("SHA-256", enc.encode(s)); return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join(""); }

async function body(req, max = 8192) {
  const len = Number(req.headers.get("Content-Length") || 0);
  if (len > max) return null;
  try { const t = await req.text(); if (t.length > max) return null; const v = JSON.parse(t); return v && typeof v === "object" ? v : null; } catch { return null; }
}
/* ------------------------------------------------ user-created events (Create Event station) */
const UE_SELECT = "SELECT e.*, u.name AS host_name, u.username AS host_username, u.avatar_url AS host_avatar, u.school AS host_school FROM user_events e JOIN users u ON u.id = e.user_id ";
const shapeUE = (origin) => (r) => ({
  id: r.id, title: r.title, school: r.school_id || r.host_school || "other", sub: null, start: r.start_iso, end: r.end_iso || null, allDay: false,
  location: [r.venue, r.location_label].filter(Boolean).join(" · ") || null, category: r.category || "Student event", snippet: r.description || "", url: r.url || null, img: null,
  imageUrl: imgUrl(origin, "event-image", r.id, r.image_url), own: true, userEvent: true, price: r.price || null, createdAt: r.created_at,
  host: { name: r.host_name, username: r.host_username, avatarUrl: imgUrl(origin, "avatar", r.user_id, r.host_avatar), school: r.host_school },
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
const USERNAME = /^[a-z0-9_.]{3,20}$/;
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
const profile = (u, origin) => ({ id: u.id, email: u.email, name: u.name, school: u.school, username: u.username || null, avatarUrl: imgUrl(origin, "avatar", u.id, u.avatar_url), location: u.location || null, bio: u.bio || null, createdAt: u.created_at, isAdmin: isAdminEmail(u.email) });

async function newSession(env, userId) {
  const token = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?1, ?2, ?3)").bind(token, userId, expires).run();
  return { token, expiresAt: expires };
}
async function currentUser(req, env) {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.get("Authorization") || "");
  if (!m) return null;
  const row = await env.DB.prepare("SELECT u.id, u.email, u.name, u.school, u.username, u.avatar_url, u.location, u.bio, u.created_at, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?1").bind(m[1]).first();
  if (!row) return null;
  if (row.expires_at < nowIso()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token = ?1").bind(m[1]).run();
    return null;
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
const LINE_SELECT = "SELECT p.id, p.user_id AS userId, p.world, p.event_id AS eventId, p.body, p.image_url, p.created_at AS createdAt, p.parent_id AS parentId, p.root_id AS rootId, " +
  "p.fork_from_id AS forkFromId, p.is_addon AS isAddon, p.expires_at AS expiresAt, u.name, u.username, u.school, u.avatar_url, " +
  "(SELECT COUNT(*) FROM line_likes l WHERE l.post_id = p.id) AS likes, " +
  "(SELECT COUNT(*) FROM line_posts c WHERE c.root_id = p.id AND c.is_addon = 0) AS seals, " +
  "(SELECT COUNT(*) FROM line_posts c WHERE c.root_id = p.id AND c.is_addon = 1) AS addons, " +
  "(SELECT COUNT(*) FROM line_posts f WHERE f.fork_from_id = p.id) AS forks, " +
  "EXISTS(SELECT 1 FROM line_likes l WHERE l.post_id = p.id AND l.user_id = ?1) AS liked, " +
  "EXISTS(SELECT 1 FROM line_saves s WHERE s.post_id = p.id AND s.user_id = ?1) AS saved, " +
  "fu.username AS forkHandle, fu.name AS forkName " +
  "FROM line_posts p JOIN users u ON u.id = p.user_id LEFT JOIN line_posts fp ON fp.id = p.fork_from_id LEFT JOIN users fu ON fu.id = fp.user_id " +
  "WHERE (p.expires_at IS NULL OR p.expires_at > ?2) ";
const shapeLine = (origin) => (r) => {
  const { image_url, avatar_url, ...rest } = r;
  return { ...rest, isAddon: Boolean(r.isAddon), liked: Boolean(r.liked), saved: Boolean(r.saved), imageUrl: imgUrl(origin, "line-image", r.id, image_url), avatarUrl: imgUrl(origin, "avatar", r.userId, avatar_url) };
};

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
    return { view, lines: r.results.map(shapeLine(origin)) };
  }
  if (view === "yours" || view === "saved") {
    if (!user) return { error: "Sign in to see Yours", status: 401 };
    where = view === "yours" ? "AND p.user_id = ?3 " : "AND EXISTS(SELECT 1 FROM line_saves s2 WHERE s2.post_id = p.id AND s2.user_id = ?3) ";
    binds.push(me);
  } else {
    where = "AND p.parent_id IS NULL ";
    if (scope === "campus") { if (!user) return { error: "Sign in to see your campus", status: 401 }; where += "AND p.world = ?3 "; binds.push(user.school); }
    else if (scope !== "all") { if (!WORLD.test(scope)) return { error: "Bad scope" }; where += "AND p.world = ?3 "; binds.push(scope); }
  }
  const ev = url.searchParams.get("event");
  if (ev && EVENT_ID.test(ev)) { where += "AND p.event_id = ?" + (binds.length + 1) + " "; binds.push(ev); }
  const r = await env.DB.prepare(LINE_SELECT + where + "ORDER BY p.created_at DESC LIMIT " + limit).bind(...binds).all();
  return { view, scope, lines: r.results.map(shapeLine(origin)) };
}

async function dropLine(req, env, user, origin) {
  const b = await body(req, 200000);
  if (!b) return fail(req, 400, "Invalid JSON body (images must be under ~140KB)");
  const text = cleanText(b.body, 280);
  const hasImg = Boolean(b.image ?? b.imageUrl);
  if (!text && !hasImg) return fail(req, 400, "Write something or add a photo");
  if (text.length > 280) return fail(req, 400, "A Line is 280 characters or fewer");
  if (limited("line:" + user.id, 10)) return fail(req, 429, "Slow down a little");
  const image = cleanImage(b.image ?? b.imageUrl ?? null, 140000);
  if (image === undefined) return fail(req, 400, "Photo must be a small JPEG/PNG/WebP or an https link");
  let world = typeof b.world === "string" ? b.world.toLowerCase() : typeof b.scope === "string" ? b.scope.toLowerCase() : user.school;
  if (world === "campus") world = user.school;
  if (!WORLD.test(world)) return fail(req, 400, "Pick a World");
  const eventId = typeof b.eventId === "string" && EVENT_ID.test(b.eventId) ? b.eventId : typeof b.event_id === "string" && EVENT_ID.test(b.event_id) ? b.event_id : null;
  let parentId = null, rootId = null, isAddon = 0, forkFrom = null;
  if (b.parentId) {
    if (!EVENT_ID.test(String(b.parentId))) return fail(req, 400, "Bad parent");
    const parent = await env.DB.prepare("SELECT id, root_id, user_id, world FROM line_posts WHERE id = ?1").bind(String(b.parentId)).first();
    if (!parent) return fail(req, 404, "That Line is gone");
    parentId = parent.id; rootId = parent.root_id || parent.id; world = parent.world;
    if (b.isAddon) {
      const root = await env.DB.prepare("SELECT user_id FROM line_posts WHERE id = ?1").bind(rootId).first();
      if (!root || root.user_id !== user.id) return fail(req, 403, "Only the author can Add on to their Line");
      isAddon = 1;
    }
  }
  if (b.forkFromId) {
    if (!EVENT_ID.test(String(b.forkFromId))) return fail(req, 400, "Bad fork");
    const src = await env.DB.prepare("SELECT id FROM line_posts WHERE id = ?1").bind(String(b.forkFromId)).first();
    if (!src) return fail(req, 404, "That Line is gone");
    forkFrom = src.id;
  }
  const expiresAt = b.expiry === "24h" ? new Date(Date.now() + 864e5).toISOString() : null;
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO line_posts (id, user_id, scope, world, event_id, body, image_url, created_at, parent_id, root_id, fork_from_id, is_addon, expires_at) VALUES (?1, ?2, ?3, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)")
    .bind(id, user.id, world, eventId, text, image, nowIso(), parentId, rootId, forkFrom, isAddon, expiresAt).run();
  await logActivity(env, "line_post", user, id, { world, eventId, kind: forkFrom ? "fork" : isAddon ? "addon" : parentId ? "seal" : "drop", length: text.length, hasImage: Boolean(image) });
  const r = await env.DB.prepare(LINE_SELECT + "AND p.id = ?3").bind(user.id, nowIso(), id).first();
  return json(req, { line: shapeLine(origin)(r) }, 201);
}

/* ----------------------------------------------------------------- admin */
const TELEMETRY = new Set(["event_view", "event_click_official", "search", "filter", "follow", "get_there_maps", "get_there_uber", "get_there_lyft", "split_venmo", "share", "drop_to_line", "room_open", "board_view", "share_open", "tap_open", "tap_in", "profile_view", "profile_share", "news_click", "news_react", "line_share", "event_line_drop", "get_there_venmo", "get_there_cashapp", "split_cashapp", "event_create", "photo_post", "profile_update"]);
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
// Production API (fiveshare-api.*) -> https://fiveshare.pages.dev. Only a "-preview" Worker host points at the preview app.
const PROD_APP = "https://fiveshare.pages.dev", PREVIEW_APP = "https://nana-preview.fiveshare.pages.dev";
const appOrigin = (url, env) => (env && typeof env.APP_ORIGIN === "string" && /^https:\/\//.test(env.APP_ORIGIN) ? env.APP_ORIGIN.replace(/\/+$/, "") : /-preview\./.test(url.hostname) ? PREVIEW_APP : PROD_APP);
const TZ = "America/New_York";
let feedMem = null; // { at, origin, events: Map, schools: Map }
async function loadFeed(ctx, origin) {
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
const BOT_UA = /twitterbot|linkedinbot|facebookexternalhit|facebot|meta-external(agent|fetcher)|^whatsapp\/|slackbot|slack-imgproxy|discordbot|telegrambot|skypeuripreview|applebot|pinterestbot|embedly|iframely|redditbot|googlebot|bingbot|vkshare|\bbot\b|crawler|spider/i;
async function tapPage(req, env, ctx, eventId, url) {
  const APP_ORIGIN = appOrigin(url, env);
  const fromRaw = (url.searchParams.get("from") || "").replace(/^@+/, "").toLowerCase();
  const from = /^[a-z0-9_.]{1,20}$/.test(fromRaw) ? fromRaw : "";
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
  const title = (ev ? deEnt(ev.title) : "An event") + " · Tap In on Fiveshare";
  const venue = ev ? venueText(ev, school) : "";
  const lead = handle ? handle + (inv && inv.going ? " is going" : " invited you") : "";
  const tapped = n === 0 ? "Be the first to tap in" : n === 1 ? "1 tapped in" : n + " tapped in";
  const desc = [lead, tapped, ev ? whenText(ev) : "", venue].filter(Boolean).join(" · ") + ". Tap in to see who’s going.";
  const image = ueImage ? ueImage : ev && ev.img ? APP_ORIGIN + "/media/fs/h/" + ev.img + ".jpg" : APP_ORIGIN + "/logo.svg";
  const canonical = url.origin + "/tap/" + encodeURIComponent(eventId) + (from ? "?from=" + encodeURIComponent(from) : "");
  const bot = BOT_UA.test(req.headers.get("User-Agent") || "");
  const html = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
    "<title>" + esc(title) + "</title>" +
    "<meta name=\"description\" content=\"" + esc(desc) + "\">" +
    "<meta property=\"og:type\" content=\"website\"><meta property=\"og:site_name\" content=\"Fiveshare\">" +
    "<meta property=\"og:title\" content=\"" + esc(title) + "\">" +
    "<meta property=\"og:description\" content=\"" + esc(desc) + "\">" +
    "<meta property=\"og:image\" content=\"" + esc(image) + "\"><meta property=\"og:image:secure_url\" content=\"" + esc(image) + "\">" + (ev && ev.img ? "<meta property=\"og:image:width\" content=\"1080\"><meta property=\"og:image:height\" content=\"1440\"><meta property=\"og:image:type\" content=\"image/jpeg\">" : "") + "<meta property=\"og:image:alt\" content=\"" + esc(ev ? deEnt(ev.title) : "Fiveshare") + "\"><meta property=\"og:locale\" content=\"en_US\">" +
    "<meta property=\"og:url\" content=\"" + esc(canonical) + "\">" +
    "<meta name=\"twitter:card\" content=\"summary_large_image\">" +
    "<meta name=\"twitter:title\" content=\"" + esc(title) + "\">" +
    "<meta name=\"twitter:description\" content=\"" + esc(desc) + "\">" +
    "<meta name=\"twitter:image\" content=\"" + esc(image) + "\"><meta name=\"twitter:image:alt\" content=\"" + esc(ev ? deEnt(ev.title) : "Fiveshare") + "\"><meta name=\"twitter:site\" content=\"@fiveshare\"><meta name=\"theme-color\" content=\"#121212\">" +
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
    (bot ? "" : "<meta http-equiv=\"refresh\" content=\"0;url=" + esc(target) + "\">") +
    "<link rel=\"canonical\" href=\"" + esc(canonical) + "\">" +
    "<style>body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;background:#121212;color:#f5f5f7;display:grid;place-items:center;min-height:100vh}a{color:#ff5722}</style>" +
    "</head><body><p>Opening <a href=\"" + esc(target) + "\">" + esc(ev ? deEnt(ev.title) : "Fiveshare") + "</a>…</p>" +
    (bot ? "" : "<script>location.replace(" + JSON.stringify(target).replace(/</g, "\\u003c") + ")<\/script>") + "</body></html>";
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=60", "Vary": "User-Agent", "X-Content-Type-Options": "nosniff" } });
}

/* ---------------------------------------------------------------- router */
async function handle(req, env, ctx) {
  const url = new URL(req.url);
  const origin = url.origin;
  const p = url.pathname.replace(/\/+$/, "") || "/";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(req) });
  const tm = /^\/tap\/([A-Za-z0-9_:-]{1,64})$/.exec(p);
  if (tm && (req.method === "GET" || req.method === "HEAD")) return tapPage(req, env, ctx, tm[1], url);
  // Approximate location from Cloudflare's edge (request.cf). Nothing is logged or stored: no IP, no coordinates.
  if (p === "/api/geo" && (req.method === "GET" || req.method === "HEAD")) {
    const cf = req.cf || {};
    const num = (v) => { const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN; return Number.isFinite(n) ? n : null; };
    return json(req, { city: cf.city || null, region: cf.region || null, regionCode: cf.regionCode || null, country: cf.country || null, latitude: num(cf.latitude), longitude: num(cf.longitude), approximate: true });
  }
  if (p === "/" || p === "/api" || p === "/api/health") return json(req, { ok: true, service: "fiveshare-api", features: ["auth", "rsvp", "chat", "rooms", "line", "telemetry", "admin", "location", "tap", "profiles", "user_events", "username_login", "bio", "photo_posts", "geo", "activity"] });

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
    if (bio === undefined || (bio && bio.length > 160)) return fail(req, 400, "Bio is 160 characters or fewer");
    if (location === undefined) return fail(req, 400, "Pick a campus or city for your location");
    if (!EMAIL.test(email) || email.length > 254) return fail(req, 400, "Enter a valid email");
    if (name.length < 1 || name.length > 60) return fail(req, 400, "Name must be 1-60 characters");
    // School is optional: people not on a campus join as "local" (East Coast city local).
    const schoolId = !school || school === "other" ? "local" : school;
    if (!SCHOOL_RE.test(schoolId)) return fail(req, 400, "Pick your school, or Not on campus");
    if (password.length < 8 || password.length > 200) return fail(req, 400, "Password must be at least 8 characters");
    if (username && !USERNAME.test(username)) return fail(req, 400, "Username: 3-20 letters, numbers, _ or .");
    if (avatar === undefined) return fail(req, 400, "Profile photo must be a small JPEG/PNG/WebP (under 80KB) or an https link");
    if (limited("signup:" + (req.headers.get("CF-Connecting-IP") || ""), 8)) return fail(req, 429, "Slow down a little");
    const exists = await env.DB.prepare("SELECT id FROM users WHERE email = ?1").bind(email).first();
    if (exists) return fail(req, 409, "An account with that email already exists");
    if (username && (await env.DB.prepare("SELECT id FROM users WHERE username = ?1").bind(username).first())) return fail(req, 409, "@" + username + " is taken");
    const id = crypto.randomUUID();
    const hash = await hashPassword(password);
    const created = nowIso();
    try {
      await env.DB.prepare("INSERT INTO users (id, email, name, school, password_hash, created_at, username, avatar_url, location, bio) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)").bind(id, email, name, schoolId, hash, created, username, avatar, location, bio).run();
    } catch { return fail(req, 409, "An account with that email or username already exists"); }
    const s = await newSession(env, id);
    const u = { id, email, name, school: schoolId, username, avatar_url: avatar, location, bio, created_at: created };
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
    if ((!email && !(uname && /^[a-z0-9_.]{3,20}$/.test(uname))) || !password || password.length > 200) return fail(req, 400, "Email or @username and password are required");
    if (limited("login:" + (email || uname), 10)) return fail(req, 429, "Too many tries. Wait a minute.");
    const u = email ? await env.DB.prepare("SELECT * FROM users WHERE email = ?1").bind(email).first() : await env.DB.prepare("SELECT * FROM users WHERE username = ?1").bind(uname).first();
    if (!u || !(await verifyPassword(password, u.password_hash))) return fail(req, 401, email ? "Wrong email or password" : "Wrong @username or password");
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
    const next = { name: u.name, school: u.school, username: u.username, avatar_url: u.avatar_url, location: u.location || null, bio: u.bio || null };
    if (b.bio !== undefined) { const bi = cleanBio(b.bio); if (bi === undefined || (bi && bi.length > 160)) return fail(req, 400, "Bio is 160 characters or fewer"); next.bio = bi; }
    if (b.location !== undefined) { const l = cleanLoc(b.location); if (l === undefined) return fail(req, 400, "Pick a campus or city for your location"); next.location = l; }
    if (b.name !== undefined) { const n = cleanName(b.name); if (n.length < 1 || n.length > 60) return fail(req, 400, "Name must be 1-60 characters"); next.name = n; }
    if (b.school !== undefined) { const s = String(b.school).trim().toLowerCase(); if (s && s !== "other" && !SCHOOL_RE.test(s)) return fail(req, 400, "Pick your school, or Not on campus"); next.school = !s || s === "other" ? "local" : s; }
    if (b.username !== undefined) {
      const un = b.username ? String(b.username).trim().replace(/^@/, "").toLowerCase() : null;
      if (un && !USERNAME.test(un)) return fail(req, 400, "Username: 3-20 letters, numbers, _ or .");
      if (un && un !== u.username && (await env.DB.prepare("SELECT id FROM users WHERE username = ?1").bind(un).first())) return fail(req, 409, "@" + un + " is taken");
      next.username = un;
    }
    if (b.avatarUrl !== undefined || b.avatar !== undefined) { const a = cleanImage(b.avatarUrl ?? b.avatar, 110000); if (a === undefined) return fail(req, 400, "Profile photo must be a small JPEG/PNG/WebP (under 80KB) or an https link"); next.avatar_url = a; }
    await env.DB.prepare("UPDATE users SET name = ?1, school = ?2, username = ?3, avatar_url = ?4, location = ?5, bio = ?7 WHERE id = ?6").bind(next.name, next.school, next.username, next.avatar_url, next.location, u.id, next.bio).run();
    await logActivity(env, "profile_update", { ...u, school: next.school }, null, { fields: Object.keys(b).filter((k) => ["name", "school", "username", "avatarUrl", "avatar", "location", "bio"].includes(k)) });
    return json(req, { user: profile({ ...u, ...next }, origin) });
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

  if (p === "/api/admin/overview" || p === "/api/admin/export") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Not signed in");
    if (!isAdminEmail(u.email)) return fail(req, 403, "Admins only");
    if (p === "/api/admin/overview") return json(req, await adminOverview(env, origin));
    const text = await adminExport(env);
    const h = headers(req, { "Content-Type": "application/x-ndjson; charset=utf-8", "Content-Disposition": 'attachment; filename="fiveshare-training-data.jsonl"' });
    return new Response(text, { status: 200, headers: h });
  }

  // Public @username profile: safe fields only (never email, password hash or tokens).
  const um = /^\/api\/users\/@?([A-Za-z0-9_.]{3,20})$/.exec(p);
  if (um && req.method === "GET") {
    const viewer = await currentUser(req, env);
    const row = await env.DB.prepare("SELECT id, name, username, school, avatar_url, location, bio, created_at FROM users WHERE username = lower(?1)").bind(um[1]).first();
    if (!row) return fail(req, 404, "No one on Fiveshare goes by @" + um[1].toLowerCase());
    const [lines, cnt, going, hosted] = await env.DB.batch([
      env.DB.prepare(LINE_SELECT + "AND p.user_id = ?3 ORDER BY p.created_at DESC LIMIT 50").bind(viewer ? viewer.id : "", nowIso(), row.id),
      env.DB.prepare("SELECT COUNT(*) AS n FROM line_posts WHERE user_id = ?1 AND (expires_at IS NULL OR expires_at > ?2)").bind(row.id, nowIso()),
      env.DB.prepare("SELECT event_id FROM rsvps WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 200").bind(row.id),
      env.DB.prepare(UE_SELECT + "WHERE e.user_id = ?1 ORDER BY e.start_iso ASC LIMIT 100").bind(row.id),
    ]);
    const av = imgUrl(origin, "avatar", row.id, row.avatar_url), lc = cnt.results[0]?.n ?? 0, gi = going.results.map((g) => g.event_id), he = hosted.results.map(shapeUE(origin));
    return json(req, { user: { name: row.name, username: row.username, avatarUrl: av, avatar_url: av, school: row.school, location: row.location || null, bio: row.bio || null, createdAt: row.created_at, created_at: row.created_at, isYou: Boolean(viewer && viewer.id === row.id) },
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
    await env.DB.batch([env.DB.prepare("DELETE FROM user_events WHERE id = ?1").bind(de[1]), env.DB.prepare("DELETE FROM rsvps WHERE event_id = ?1").bind(de[1])]);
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
  if (p === "/api/line/worlds" && req.method === "GET") {
    const r = await env.DB.prepare("SELECT world, COUNT(*) AS lines, MAX(created_at) AS latest FROM line_posts WHERE (expires_at IS NULL OR expires_at > ?1) GROUP BY world ORDER BY lines DESC LIMIT 80").bind(nowIso()).all();
    return json(req, { worlds: r.results });
  }
  const lm = /^\/api\/line\/([A-Za-z0-9_-]{1,64})\/(like|save|delete)$/.exec(p);
  if (lm && req.method === "POST") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Sign in first");
    const post = await env.DB.prepare("SELECT id, user_id FROM line_posts WHERE id = ?1").bind(lm[1]).first();
    if (!post) return fail(req, 404, "That Line is gone");
    if (lm[2] === "delete") {
      if (post.user_id !== u.id && !isAdminEmail(u.email)) return fail(req, 403, "Not yours");
      await env.DB.batch([env.DB.prepare("DELETE FROM line_likes WHERE post_id = ?1").bind(post.id), env.DB.prepare("DELETE FROM line_saves WHERE post_id = ?1").bind(post.id), env.DB.prepare("DELETE FROM line_posts WHERE id = ?1").bind(post.id)]);
      return json(req, { ok: true });
    }
    const table = lm[2] === "like" ? "line_likes" : "line_saves";
    const has = await env.DB.prepare("SELECT 1 AS y FROM " + table + " WHERE post_id = ?1 AND user_id = ?2").bind(post.id, u.id).first();
    if (has) await env.DB.prepare("DELETE FROM " + table + " WHERE post_id = ?1 AND user_id = ?2").bind(post.id, u.id).run();
    else await env.DB.prepare("INSERT OR IGNORE INTO " + table + " (post_id, user_id, created_at) VALUES (?1, ?2, ?3)").bind(post.id, u.id, nowIso()).run();
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM " + table + " WHERE post_id = ?1").bind(post.id).first();
    return json(req, { on: !has, count: n?.n ?? 0 });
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
      if (want && !existing) { await env.DB.prepare("INSERT OR IGNORE INTO rsvps (event_id, user_id, created_at) VALUES (?1, ?2, ?3)").bind(eventId, u.id, nowIso()).run(); await logActivity(env, "rsvp_on", u, eventId, typeof b.title === "string" ? { title: b.title.slice(0, 140) } : null); }
      if (!want && existing) { await env.DB.prepare("DELETE FROM rsvps WHERE event_id = ?1 AND user_id = ?2").bind(eventId, u.id).run(); await logActivity(env, "rsvp_off", u, eventId, null); }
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
};
