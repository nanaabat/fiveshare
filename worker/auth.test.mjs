import { test, before } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { DatabaseSync } from "node:sqlite"; // built into Node 22.13+
import { readFileSync, readdirSync } from "node:fs";

// The real worker (index.js) against an in-memory SQLite shaped like D1. og-render.mjs needs a wasm module Node can't load, and sign-in never touches it, so it is stubbed.
register("data:text/javascript," + encodeURIComponent(
  "export async function resolve(s, c, n) { if (s.endsWith('og-render.mjs')) return { url: 'data:text/javascript,export const renderCard=async()=>null;export const avatarData=async()=>null;', shortCircuit: true }; return n(s, c); }"));
let worker;
before(async () => { worker = (await import("./index.js")).default; });

function makeEnv() {
  const db = new DatabaseSync(":memory:");
  const sql = readFileSync(new URL("./schema.sql", import.meta.url), "utf8");
  for (const st of sql.split(/;\s*(?:\n|$)/)) { const t = st.replace(/^\s*--.*$/gm, "").trim(); if (t) { try { db.exec(t); } catch {} } }
  for (const c of ["verified INTEGER NOT NULL DEFAULT 0", "verified_type TEXT", "edu_confirmed INTEGER NOT NULL DEFAULT 0", "show_school INTEGER NOT NULL DEFAULT 0"]) { try { db.exec("ALTER TABLE users ADD COLUMN " + c); } catch {} }
  const stmt = (q, args = []) => ({
    bind: (...a) => stmt(q, a),
    run: async () => { const r = db.prepare(q).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    first: async () => db.prepare(q).get(...args) ?? null,
    all: async () => ({ results: db.prepare(q).all(...args) }),
    _all: () => ({ results: db.prepare(q).all(...args) }),
  });
  return { db, env: { DB: { prepare: (q) => stmt(q), batch: async (list) => list.map((s) => s._all()) } } };
}
const call = (env, method, path, body, token, ip = "10.0.0.1") => worker.fetch(new Request("https://api.test" + path, { method, headers: { "content-type": "application/json", "CF-Connecting-IP": ip, ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil() {} });
const J = async (r) => ({ status: r.status, ...(await r.json()) });
let n = 0;
const ip = () => "10.1." + Math.floor(++n / 250) + "." + (n % 250); // the in-memory limiter is per process; give each call its own address
const good = (o = {}) => ({ name: "Ama Mensah", email: "ama@example.com", password: "Tr1cky-Maple-Door", username: "ama", birthday: "2001-05-17", sex: "female", location: "boston", ...o });
const signup = (env, o) => call(env, "POST", "/api/auth/signup", good(o), null, ip()).then(J);

test("signup stores birthday + sex and the owner's /me returns them", async () => {
  const { env, db } = makeEnv();
  const r = await signup(env);
  assert.equal(r.status, 201);
  assert.equal(r.user.birthday, "2001-05-17"); assert.equal(r.user.sex, "female"); assert.equal(r.user.needsProfile, false);
  const me = await call(env, "GET", "/api/auth/me", null, r.token).then(J);
  assert.equal(me.user.birthday, "2001-05-17"); assert.equal(me.user.sex, "female");
  const row = db.prepare("SELECT birthday, sex, sex_other FROM users").get();
  assert.equal(row.birthday, "2001-05-17"); assert.equal(row.sex, "female"); assert.equal(row.sex_other, null);
});

test("signup: 'other' keeps the optional free text", async () => {
  const { env, db } = makeEnv();
  const r = await signup(env, { sex: "other", sexOther: "  non-binary " });
  assert.equal(r.status, 201); assert.equal(r.user.sexOther, "non-binary");
  assert.equal(db.prepare("SELECT sex_other FROM users").get().sex_other, "non-binary");
});

test("age gate: under 13 is refused, friendly, and nothing is stored", async () => {
  const { env, db } = makeEnv();
  const yr = new Date().getUTCFullYear() - 10;
  const r = await signup(env, { birthday: yr + "-01-01" });
  assert.equal(r.status, 403); assert.equal(r.code, "under_13"); assert.equal(r.field, "birthday");
  assert.match(r.error, /13 or older/); assert.match(r.error, /haven't saved/);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0);
  const logged = JSON.stringify(db.prepare("SELECT * FROM activity_log").all());
  assert.ok(!logged.includes(yr + "-01-01"), "the activity log never gets the birthday");
});

test("age gate: exactly 13 today is allowed", async () => {
  const { env } = makeEnv();
  const t = new Date(); const bd = (t.getUTCFullYear() - 13) + "-" + String(t.getUTCMonth() + 1).padStart(2, "0") + "-" + String(t.getUTCDate()).padStart(2, "0");
  assert.equal((await signup(env, { birthday: bd })).status, 201);
});

test("signup validation: each missing or bad field names itself", async () => {
  const { env, db } = makeEnv();
  const cases = [
    [{ birthday: undefined }, 400, "birthday_required", "birthday"],
    [{ birthday: "2001-02-30" }, 400, "birthday_invalid", "birthday"],
    [{ birthday: "2999-01-01" }, 400, "birthday_future", "birthday"],
    [{ sex: undefined }, 400, "sex_required", "sex"],
    [{ sex: "banana" }, 400, "sex_invalid", "sex"],
    [{ username: undefined }, 400, "username_required", "username"],
    [{ username: "no spaces!" }, 400, "username_invalid", "username"],
    [{ password: "short" }, 400, "weak_password", "password"],
    [{ password: "password123" }, 400, "weak_password", "password"],
    [{ password: "my-amamensah-2026", email: "amamensah@example.com", username: "amamensah" }, 400, "weak_password", "password"],
  ];
  for (const [o, status, code, field] of cases) {
    const r = await signup(env, o);
    assert.equal(r.status, status, JSON.stringify(o)); assert.equal(r.code, code, JSON.stringify(o)); assert.equal(r.field, field);
  }
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM users").get().n, 0);
});

test("signup: duplicate email and handle are 409 with a field", async () => {
  const { env } = makeEnv();
  assert.equal((await signup(env)).status, 201);
  const a = await signup(env, { username: "other_one" }); assert.equal(a.status, 409); assert.equal(a.code, "email_taken"); assert.equal(a.field, "email");
  const b = await signup(env, { email: "kofi@example.com", username: "AMA" }); assert.equal(b.status, 409); assert.equal(b.code, "username_taken"); assert.equal(b.field, "username");
});

test("privacy: nobody else's responses carry birthday or sex", async () => {
  const { env } = makeEnv();
  const ama = await signup(env, { sex: "other", sexOther: "secret-text" });
  const kofi = await signup(env, { email: "kofi@example.com", username: "kofi", birthday: "1999-09-09", sex: "male" });
  const tok = kofi.token;
  const outputs = [];
  for (const [path, t] of [["/api/users/ama", tok], ["/api/users/ama", null], ["/api/users/@ama", tok], ["/api/users?q=am", tok], ["/api/username/check?u=ama", tok], ["/api/username/check?u=ama2", null]]) {
    const res = await call(env, "GET", path, null, t, ip()); assert.ok(res.status < 500, path + " " + res.status);
    outputs.push([path, await res.text()]);
  }
  for (const [path, text] of outputs) {
    for (const needle of ["2001-05-17", "birthday", "sexOther", "sex_other", "secret-text", '"sex"', "needsProfile", "female"]) assert.ok(!text.includes(needle), path + " leaked " + needle);
  }
  const prof = JSON.parse(outputs[0][1]); assert.equal(prof.user.username, "ama"); assert.ok(!("email" in prof.user));
  // kofi's own /me has kofi's, never ama's
  const mine = await call(env, "GET", "/api/auth/me", null, tok, ip()).then(J);
  assert.equal(mine.user.birthday, "1999-09-09"); assert.equal(mine.user.sex, "male");
  assert.ok(!JSON.stringify(mine).includes("2001-05-17"));
  // and the viewer's own public profile page shape (isYou) still doesn't carry them
  const own = await call(env, "GET", "/api/users/kofi", null, tok, ip()).then((r) => r.text());
  assert.ok(!own.includes("1999-09-09") && !own.includes("birthday"));
});

test("legacy accounts: /me says needsProfile, PATCH completes it once", async () => {
  const { env, db } = makeEnv();
  const r = await signup(env);
  db.prepare("UPDATE users SET birthday = NULL, sex = NULL, sex_other = NULL").run(); // an account from before the migration
  let me = await call(env, "GET", "/api/auth/me", null, r.token, ip()).then(J);
  assert.equal(me.user.needsProfile, true); assert.equal(me.user.birthday, null);
  const bad = await call(env, "PATCH", "/api/auth/profile", { birthday: "2001-05-17" }, r.token, ip()).then(J);
  assert.equal(bad.status, 200); assert.equal(bad.user.needsProfile, true, "sex still missing");
  const ok = await call(env, "PATCH", "/api/auth/profile", { sex: "prefer_not" }, r.token, ip()).then(J);
  assert.equal(ok.user.needsProfile, false); assert.equal(ok.user.sex, "prefer_not");
  const again = await call(env, "PATCH", "/api/auth/profile", { birthday: "1990-01-01" }, r.token, ip()).then(J);
  assert.equal(again.status, 409); assert.equal(again.code, "birthday_locked");
  assert.equal(db.prepare("SELECT birthday FROM users").get().birthday, "2001-05-17");
  const same = await call(env, "PATCH", "/api/auth/profile", { birthday: "2001-05-17" }, r.token, ip()).then(J);
  assert.equal(same.status, 200);
  const nm = await call(env, "PATCH", "/api/auth/profile", { name: "Ama M" }, r.token, ip()).then(J);
  assert.equal(nm.user.birthday, "2001-05-17", "an unrelated edit keeps them");
});

test("legacy accounts: an under-13 birthday is refused and not stored", async () => {
  const { env, db } = makeEnv();
  const r = await signup(env);
  db.prepare("UPDATE users SET birthday = NULL, sex = NULL").run();
  const yr = new Date().getUTCFullYear() - 9;
  const x = await call(env, "PATCH", "/api/auth/profile", { birthday: yr + "-03-03", sex: "male" }, r.token, ip()).then(J);
  assert.equal(x.status, 403); assert.equal(x.code, "under_13");
  const row = db.prepare("SELECT birthday, sex FROM users").get();
  assert.equal(row.birthday, null); assert.equal(row.sex, null);
});

test("login: one message for unknown and wrong, own profile back, needsProfile flag", async () => {
  const { env, db } = makeEnv();
  await signup(env);
  const a = await call(env, "POST", "/api/auth/login", { identifier: "nobody@example.com", password: "whatever-1" }, null, ip()).then(J);
  const b = await call(env, "POST", "/api/auth/login", { identifier: "ama@example.com", password: "wrong-pass-1" }, null, ip()).then(J);
  assert.equal(a.status, 401); assert.equal(b.status, 401); assert.equal(a.error, b.error); assert.equal(a.code, "bad_credentials");
  const ok = await call(env, "POST", "/api/auth/login", { identifier: "@AMA", password: "Tr1cky-Maple-Door" }, null, ip()).then(J);
  assert.equal(ok.status, 200); assert.equal(ok.user.birthday, "2001-05-17"); assert.equal(ok.user.needsProfile, false);
  db.prepare("UPDATE users SET birthday = NULL").run();
  const ok2 = await call(env, "POST", "/api/auth/login", { identifier: "ama@example.com", password: "Tr1cky-Maple-Door" }, null, ip()).then(J);
  assert.equal(ok2.user.needsProfile, true);
});

test("login: expired sessions are swept and expired tokens are rejected", async () => {
  const { env, db } = makeEnv();
  const r = await signup(env);
  db.prepare("UPDATE sessions SET expires_at = '2020-01-01T00:00:00.000Z'").run();
  assert.equal((await call(env, "GET", "/api/auth/me", null, r.token, ip())).status, 401);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions").get().n, 0);
});

test("sessions slide: use within the last 20 days extends to 30", async () => {
  const { env, db } = makeEnv();
  const r = await signup(env);
  const soon = new Date(Date.now() + 5 * 864e5).toISOString();
  db.prepare("UPDATE sessions SET expires_at = ?").run(soon);
  assert.equal((await call(env, "GET", "/api/auth/me", null, r.token, ip())).status, 200);
  const after = db.prepare("SELECT expires_at FROM sessions").get().expires_at;
  assert.ok(after > new Date(Date.now() + 29 * 864e5).toISOString());
});

test("email-check", async () => {
  const { env } = makeEnv();
  await signup(env);
  assert.deepEqual(await call(env, "GET", "/api/auth/email-check?email=ama@example.com", null, null, ip()).then(J), { status: 200, valid: true, available: false });
  assert.deepEqual(await call(env, "GET", "/api/auth/email-check?email=new@example.com", null, null, ip()).then(J), { status: 200, valid: true, available: true });
  assert.deepEqual(await call(env, "GET", "/api/auth/email-check?email=nope", null, null, ip()).then(J), { status: 200, valid: false, available: false });
});

test("change password: needs the current one, applies the rules, signs out other sessions", async () => {
  const { env } = makeEnv();
  const r = await signup(env);
  const other = await call(env, "POST", "/api/auth/login", { identifier: "ama", password: "Tr1cky-Maple-Door" }, null, ip()).then(J);
  const wrong = await call(env, "POST", "/api/auth/password", { currentPassword: "nope-nope-1", newPassword: "Another-Fine-Pass9" }, r.token, ip()).then(J);
  assert.equal(wrong.status, 401); assert.equal(wrong.field, "currentPassword");
  const weak = await call(env, "POST", "/api/auth/password", { currentPassword: "Tr1cky-Maple-Door", newPassword: "password123" }, r.token, ip()).then(J);
  assert.equal(weak.status, 400); assert.equal(weak.code, "weak_password");
  const ok = await call(env, "POST", "/api/auth/password", { currentPassword: "Tr1cky-Maple-Door", newPassword: "Another-Fine-Pass9" }, r.token, ip()).then(J);
  assert.equal(ok.status, 200);
  assert.equal((await call(env, "GET", "/api/auth/me", null, r.token, ip())).status, 200, "this session stays");
  assert.equal((await call(env, "GET", "/api/auth/me", null, other.token, ip())).status, 401, "others are signed out");
  assert.equal((await call(env, "POST", "/api/auth/login", { identifier: "ama", password: "Tr1cky-Maple-Door" }, null, ip())).status, 401);
  assert.equal((await call(env, "POST", "/api/auth/login", { identifier: "ama", password: "Another-Fine-Pass9" }, null, ip())).status, 200);
  assert.equal((await call(env, "POST", "/api/auth/password", { currentPassword: "x", newPassword: "y" }, null, ip())).status, 401);
});

test("migration 0004 is additive and matches the columns the worker uses", () => {
  const dir = new URL("./migrations/", import.meta.url);
  const files = readdirSync(dir).sort();
  assert.ok(files.includes("0004_auth_profile.sql"));
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT)");
  db.exec("INSERT INTO users VALUES ('a','a@x.com')");
  db.exec(readFileSync(new URL("./migrations/0004_auth_profile.sql", import.meta.url), "utf8").replace(/^--.*$/gm, ""));
  const cols = db.prepare("PRAGMA table_info(users)").all().map((c) => c.name);
  for (const c of ["birthday", "sex", "sex_other"]) assert.ok(cols.includes(c), c);
  assert.deepEqual({ ...db.prepare("SELECT birthday, sex FROM users").get() }, { birthday: null, sex: null });
  assert.ok(!/DROP|DELETE|UPDATE/i.test(readFileSync(new URL("./migrations/0004_auth_profile.sql", import.meta.url), "utf8").replace(/^--.*$/gm, "")));
});
