// fiveshare-api: sign-in, RSVP, event chat, Rooms, the Line (Ladder / Worlds / Yours / Chains / Drop),
// activity recording and an admin dashboard for https://fiveshare.pages.dev
// Cloudflare Worker bound to D1 database "fiveshare-db" as env.DB.
const SCHOOL_RE = /^[a-z0-9-]{2,32}$/;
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
    h["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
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
const cleanEmail = (v) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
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
const profile = (u, origin) => ({ id: u.id, email: u.email, name: u.name, school: u.school, username: u.username || null, avatarUrl: imgUrl(origin, "avatar", u.id, u.avatar_url), createdAt: u.created_at, isAdmin: isAdminEmail(u.email) });

async function newSession(env, userId) {
  const token = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?1, ?2, ?3)").bind(token, userId, expires).run();
  return { token, expiresAt: expires };
}
async function currentUser(req, env) {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.get("Authorization") || "");
  if (!m) return null;
  const row = await env.DB.prepare("SELECT u.id, u.email, u.name, u.school, u.username, u.avatar_url, u.created_at, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?1").bind(m[1]).first();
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
  if (!text) return fail(req, 400, "Write something to drop");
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
const TELEMETRY = new Set(["event_view", "event_click_official", "search", "filter", "follow", "get_there_maps", "get_there_uber", "get_there_lyft", "split_venmo", "share", "drop_to_line", "room_open", "board_view"]);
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

/* ---------------------------------------------------------------- router */
async function handle(req, env) {
  const url = new URL(req.url);
  const origin = url.origin;
  const p = url.pathname.replace(/\/+$/, "") || "/";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(req) });
  if (p === "/" || p === "/api" || p === "/api/health") return json(req, { ok: true, service: "fiveshare-api", features: ["auth", "rsvp", "chat", "rooms", "line", "telemetry", "admin"] });

  // Small images stored as data URLs are served as real images (keeps JSON lean).
  const im = /^\/api\/(avatar|line-image)\/([A-Za-z0-9_-]{1,64})$/.exec(p);
  if (im && req.method === "GET") {
    const row = im[1] === "avatar" ? await env.DB.prepare("SELECT avatar_url AS v FROM users WHERE id = ?1").bind(im[2]).first() : await env.DB.prepare("SELECT image_url AS v FROM line_posts WHERE id = ?1").bind(im[2]).first();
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
    if (!EMAIL.test(email) || email.length > 254) return fail(req, 400, "Enter a valid email");
    if (name.length < 1 || name.length > 60) return fail(req, 400, "Name must be 1-60 characters");
    if (!SCHOOL_RE.test(school)) return fail(req, 400, "Pick your school");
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
      await env.DB.prepare("INSERT INTO users (id, email, name, school, password_hash, created_at, username, avatar_url) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)").bind(id, email, name, school, hash, created, username, avatar).run();
    } catch { return fail(req, 409, "An account with that email or username already exists"); }
    const s = await newSession(env, id);
    const u = { id, email, name, school, username, avatar_url: avatar, created_at: created };
    await logActivity(env, "signup", u, null, { hasUsername: Boolean(username), hasAvatar: Boolean(avatar) });
    return json(req, { token: s.token, expiresAt: s.expiresAt, user: profile(u, origin) }, 201);
  }

  if (p === "/api/auth/login" && req.method === "POST") {
    const b = await body(req);
    if (!b) return fail(req, 400, "Invalid JSON body");
    const email = cleanEmail(b.email), password = typeof b.password === "string" ? b.password : "";
    if (!email || !password || password.length > 200) return fail(req, 400, "Email and password are required");
    if (limited("login:" + email, 10)) return fail(req, 429, "Too many tries. Wait a minute.");
    const u = await env.DB.prepare("SELECT * FROM users WHERE email = ?1").bind(email).first();
    if (!u || !(await verifyPassword(password, u.password_hash))) return fail(req, 401, "Wrong email or password");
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

  if (p === "/api/auth/profile" && req.method === "POST") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Not signed in");
    const b = await body(req, 120000);
    if (!b) return fail(req, 400, "Invalid JSON body (photo must be under 80KB)");
    const next = { name: u.name, school: u.school, username: u.username, avatar_url: u.avatar_url };
    if (b.name !== undefined) { const n = cleanName(b.name); if (n.length < 1 || n.length > 60) return fail(req, 400, "Name must be 1-60 characters"); next.name = n; }
    if (b.school !== undefined) { const s = String(b.school).trim().toLowerCase(); if (!SCHOOL_RE.test(s)) return fail(req, 400, "Pick your school"); next.school = s; }
    if (b.username !== undefined) {
      const un = b.username ? String(b.username).trim().replace(/^@/, "").toLowerCase() : null;
      if (un && !USERNAME.test(un)) return fail(req, 400, "Username: 3-20 letters, numbers, _ or .");
      if (un && un !== u.username && (await env.DB.prepare("SELECT id FROM users WHERE username = ?1").bind(un).first())) return fail(req, 409, "@" + un + " is taken");
      next.username = un;
    }
    if (b.avatarUrl !== undefined || b.avatar !== undefined) { const a = cleanImage(b.avatarUrl ?? b.avatar, 110000); if (a === undefined) return fail(req, 400, "Profile photo must be a small JPEG/PNG/WebP (under 80KB) or an https link"); next.avatar_url = a; }
    await env.DB.prepare("UPDATE users SET name = ?1, school = ?2, username = ?3, avatar_url = ?4 WHERE id = ?5").bind(next.name, next.school, next.username, next.avatar_url, u.id).run();
    await logActivity(env, "profile_update", { ...u, school: next.school }, null, { fields: Object.keys(b).filter((k) => ["name", "school", "username", "avatarUrl", "avatar"].includes(k)) });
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
  async fetch(req, env) {
    try { return await handle(req, env); }
    catch (e) { return fail(req, 500, "Server error"); }
  },
};
