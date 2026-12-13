// fiveshare-api: sign-in, RSVP and per-event chat for https://fiveshare.pages.dev
// Cloudflare Worker bound to D1 database "fiveshare-db" as env.DB.
const SCHOOLS = new Set(["amherst","mtholyoke","smith","umass","harvard","mit","bu","northeastern","bc","other"]);
const ITER = 100000; // Workers' PBKDF2 maximum
const SESSION_DAYS = 30;
const enc = new TextEncoder();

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

async function body(req) {
  const len = Number(req.headers.get("Content-Length") || 0);
  if (len > 8192) return null;
  try { const t = await req.text(); if (t.length > 8192) return null; const v = JSON.parse(t); return v && typeof v === "object" ? v : null; } catch { return null; }
}
const cleanEmail = (v) => (typeof v === "string" ? v.trim().toLowerCase() : "");
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const cleanName = (v) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, "").replace(/\s+/g, " ").trim() : "");
const EVENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
const profile = (u) => ({ id: u.id, email: u.email, name: u.name, school: u.school, createdAt: u.created_at });

async function newSession(env, userId) {
  const token = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  await env.DB.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?1, ?2, ?3)").bind(token, userId, expires).run();
  return { token, expiresAt: expires };
}
async function currentUser(req, env) {
  const m = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.get("Authorization") || "");
  if (!m) return null;
  const row = await env.DB.prepare("SELECT u.id, u.email, u.name, u.school, u.created_at, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?1").bind(m[1]).first();
  if (!row) return null;
  if (row.expires_at < new Date().toISOString()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token = ?1").bind(m[1]).run();
    return null;
  }
  return { ...row, token: m[1] };
}

async function social(env, eventId, user) {
  const [count, attendees, messages, mine] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM rsvps WHERE event_id = ?1").bind(eventId),
    env.DB.prepare("SELECT u.id, u.name, u.school FROM rsvps r JOIN users u ON u.id = r.user_id WHERE r.event_id = ?1 ORDER BY r.created_at ASC LIMIT 50").bind(eventId),
    env.DB.prepare("SELECT * FROM (SELECT m.id, m.user_id AS userId, u.name, u.school, m.body, m.created_at AS createdAt FROM messages m JOIN users u ON u.id = m.user_id WHERE m.event_id = ?1 ORDER BY m.created_at DESC LIMIT 100) ORDER BY createdAt ASC").bind(eventId),
    env.DB.prepare("SELECT 1 AS yes FROM rsvps WHERE event_id = ?1 AND user_id = ?2").bind(eventId, user ? user.id : ""),
  ]);
  return {
    eventId,
    goingCount: count.results[0]?.n ?? 0,
    attendees: attendees.results,
    messages: messages.results,
    isGoing: Boolean(user && mine.results.length),
  };
}

async function handle(req, env) {
  const url = new URL(req.url);
  const p = url.pathname.replace(/\/+$/, "") || "/";
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(req) });
  if (p === "/" || p === "/api" || p === "/api/health") return json(req, { ok: true, service: "fiveshare-api" });

  if (p === "/api/auth/signup" && req.method === "POST") {
    const b = await body(req);
    if (!b) return fail(req, 400, "Invalid JSON body");
    const email = cleanEmail(b.email), name = cleanName(b.name), school = typeof b.school === "string" ? b.school : "";
    const password = typeof b.password === "string" ? b.password : "";
    if (!EMAIL.test(email) || email.length > 254) return fail(req, 400, "Enter a valid email");
    if (name.length < 1 || name.length > 60) return fail(req, 400, "Name must be 1-60 characters");
    if (!SCHOOLS.has(school)) return fail(req, 400, "Pick your school");
    if (password.length < 8 || password.length > 200) return fail(req, 400, "Password must be at least 8 characters");
    const exists = await env.DB.prepare("SELECT id FROM users WHERE email = ?1").bind(email).first();
    if (exists) return fail(req, 409, "An account with that email already exists");
    const id = crypto.randomUUID();
    const hash = await hashPassword(password);
    try {
      await env.DB.prepare("INSERT INTO users (id, email, name, school, password_hash, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(id, email, name, school, hash, new Date().toISOString()).run();
    } catch { return fail(req, 409, "An account with that email already exists"); }
    const s = await newSession(env, id);
    return json(req, { token: s.token, expiresAt: s.expiresAt, user: { id, email, name, school } }, 201);
  }

  if (p === "/api/auth/login" && req.method === "POST") {
    const b = await body(req);
    if (!b) return fail(req, 400, "Invalid JSON body");
    const email = cleanEmail(b.email), password = typeof b.password === "string" ? b.password : "";
    if (!email || !password || password.length > 200) return fail(req, 400, "Email and password are required");
    const u = await env.DB.prepare("SELECT * FROM users WHERE email = ?1").bind(email).first();
    if (!u || !(await verifyPassword(password, u.password_hash))) return fail(req, 401, "Wrong email or password");
    const s = await newSession(env, u.id);
    return json(req, { token: s.token, expiresAt: s.expiresAt, user: profile(u) });
  }

  if (p === "/api/auth/me" && req.method === "GET") {
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Not signed in");
    const r = await env.DB.prepare("SELECT event_id FROM rsvps WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 500").bind(u.id).all();
    return json(req, { user: profile(u), going: r.results.map((x) => x.event_id) });
  }

  if (p === "/api/auth/logout" && req.method === "POST") {
    const u = await currentUser(req, env);
    if (u) await env.DB.prepare("DELETE FROM sessions WHERE token = ?1").bind(u.token).run();
    return json(req, { ok: true });
  }

  const m = /^\/api\/events\/([^/]+)\/(social|rsvp|messages)$/.exec(p);
  if (m) {
    const eventId = decodeURIComponent(m[1]);
    if (!EVENT_ID.test(eventId)) return fail(req, 400, "Bad event id");
    const action = m[2];
    if (action === "social" && req.method === "GET") {
      const u = await currentUser(req, env);
      return json(req, await social(env, eventId, u));
    }
    if (action === "rsvp" && req.method === "POST") {
      const u = await currentUser(req, env);
      if (!u) return fail(req, 401, "Sign in to RSVP");
      const b = (await body(req)) || {};
      const existing = await env.DB.prepare("SELECT 1 AS yes FROM rsvps WHERE event_id = ?1 AND user_id = ?2").bind(eventId, u.id).first();
      const want = typeof b.going === "boolean" ? b.going : !existing;
      if (want && !existing) await env.DB.prepare("INSERT OR IGNORE INTO rsvps (event_id, user_id, created_at) VALUES (?1, ?2, ?3)").bind(eventId, u.id, new Date().toISOString()).run();
      if (!want && existing) await env.DB.prepare("DELETE FROM rsvps WHERE event_id = ?1 AND user_id = ?2").bind(eventId, u.id).run();
      return json(req, await social(env, eventId, u));
    }
    if (action === "messages" && req.method === "POST") {
      const u = await currentUser(req, env);
      if (!u) return fail(req, 401, "Sign in to chat");
      const b = await body(req);
      const text = b && typeof b.body === "string" ? b.body.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim() : "";
      if (!text) return fail(req, 400, "Message cannot be empty");
      if (text.length > 500) return fail(req, 400, "Message must be 500 characters or fewer");
      const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM messages WHERE user_id = ?1 AND created_at > ?2").bind(u.id, new Date(Date.now() - 60000).toISOString()).first();
      if ((recent?.n ?? 0) >= 20) return fail(req, 429, "Slow down a little");
      const msg = { id: crypto.randomUUID(), userId: u.id, name: u.name, school: u.school, body: text, createdAt: new Date().toISOString() };
      await env.DB.prepare("INSERT INTO messages (id, event_id, user_id, body, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(msg.id, eventId, u.id, text, msg.createdAt).run();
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
