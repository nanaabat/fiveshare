import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { validateCreate, isReadOnly, canSee, requestDecision, shapeEventChain, handleEventChains, attachEventChains, onTapOut, ecInbox, ecChatAccess, EC_LIMITS } from "./event-chains.mjs";
import { handleChains } from "./line-chains.mjs";

/* ---------- pure rules ---------- */
test("limits are 4/8/12/24 only, and privacy must be one of three", () => {
  assert.deepEqual(EC_LIMITS, [4, 8, 12, 24]);
  for (const n of [0, 2, 5, 10, 25, 100, "8x"]) assert.ok(validateCreate({ eventId: "ed:x", limit: n, privacy: "public" }).error);
  assert.ok(validateCreate({ eventId: "ed:x", limit: 8, privacy: "everyone" }).error);
  assert.ok(validateCreate({ eventId: "bad id!", limit: 8, privacy: "public" }).error);
  const v = validateCreate({ eventId: "ed:x", limit: 4, privacy: "invite", name: "  a   b ", invite: ["@Kofi", "kofi", "ama", "yaw", "esi"] }).value;
  assert.equal(v.name, "a b"); assert.deepEqual(v.invite, ["kofi", "ama", "yaw"]); // limit - 1
});
test("read-only at event end + 3h, or when closed", () => {
  const end = Date.parse("2026-12-20T20:00:00Z");
  assert.equal(isReadOnly({ status: "open", event_end_at: "2026-12-20T20:00:00Z" }, end + 2 * 3600e3), false);
  assert.equal(isReadOnly({ status: "open", event_end_at: "2026-12-20T20:00:00Z" }, end + 3 * 3600e3 + 1), true);
  assert.equal(isReadOnly({ status: "closed", event_end_at: null }), true);
  assert.equal(isReadOnly({ status: "open", event_end_at: null }), false);
});
test("visibility: invite only hidden, followers only for followers, blocked never", () => {
  const c = (privacy) => ({ privacy });
  assert.equal(canSee({ chain: c("invite") }), false);
  assert.equal(canSee({ chain: c("invite"), myStatus: "invited" }), true);
  assert.equal(canSee({ chain: c("followers") }), false);
  assert.equal(canSee({ chain: c("followers"), follows: true }), true);
  assert.equal(canSee({ chain: c("public"), blocked: true }), false);
  assert.equal(canSee({ chain: c("public"), blocked: true, isCreator: true }), true);
});
test("asking: no auto join; declined/removed never again; left may ask again; full and closed refuse", () => {
  const ch = { privacy: "public", member_limit: 4, status: "open", event_end_at: null };
  assert.equal(requestDecision({ chain: ch, count: 1 }).ok, "request");
  assert.equal(requestDecision({ chain: ch, count: 1, myStatus: "left" }).ok, "request");
  assert.equal(requestDecision({ chain: ch, count: 1, myStatus: "declined" }).status, 403);
  assert.equal(requestDecision({ chain: ch, count: 1, myStatus: "removed" }).status, 403);
  assert.equal(requestDecision({ chain: ch, count: 4 }).status, 409);
  assert.equal(requestDecision({ chain: { ...ch, status: "closed" }, count: 1 }).status, 409);
  assert.equal(requestDecision({ chain: { ...ch, privacy: "followers" }, count: 1 }).status, 403);
  assert.equal(requestDecision({ chain: { ...ch, privacy: "invite" }, count: 1, myStatus: "invited" }).ok, "join");
});
test("non-members get no member list beyond 5 faces and no plans", () => {
  const faces = Array.from({ length: 8 }, (_, i) => ({ id: "u" + i, name: "U" + i }));
  const row = { id: "c", creator_id: "u0", name: "n", event_id: "e", privacy: "public", member_limit: 12, cnt: 8, status: "open", plan_spot: "gate b", plan_note: "7pm" };
  const out = shapeEventChain(row, { me: "zz", faces });
  assert.equal(out.faces.length, 5); assert.equal(out.plans, undefined); assert.equal(out.requests, undefined); assert.equal(out.isMember, false);
  const mem = shapeEventChain({ ...row, myStatus: "joined" }, { me: "u3", faces });
  assert.equal(mem.faces.length, 8); assert.deepEqual(mem.plans, { spot: "gate b", note: "7pm" });
  const cr = shapeEventChain(row, { me: "u0", faces, requests: 2 });
  assert.equal(cr.requests, 2); assert.equal(cr.isCreator, true);
});

/* ---------- the routes, on a real SQLite with the migration applied ---------- */
function d1() {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, name TEXT NOT NULL, school TEXT NOT NULL DEFAULT 'x', username TEXT, avatar_url TEXT, edu_confirmed INTEGER NOT NULL DEFAULT 0, show_school INTEGER NOT NULL DEFAULT 0);" +
    "CREATE TABLE user_follows (follower_id TEXT NOT NULL, followee_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT '', PRIMARY KEY (follower_id, followee_id));" +
    "CREATE TABLE rsvps (event_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (event_id, user_id));" +
    "CREATE TABLE line_posts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, scope TEXT NOT NULL, event_id TEXT, body TEXT NOT NULL, image_url TEXT, created_at TEXT NOT NULL, world TEXT, parent_id TEXT, root_id TEXT, fork_from_id TEXT, is_addon INTEGER NOT NULL DEFAULT 0, expires_at TEXT, quote_of TEXT);" +
    "CREATE TABLE user_events (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, start_iso TEXT NOT NULL, end_iso TEXT, created_at TEXT NOT NULL);" +
    "CREATE TABLE line_chains (id TEXT PRIMARY KEY, a_id TEXT NOT NULL, b_id TEXT NOT NULL, created_by TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (a_id, b_id));" +
    "CREATE TABLE line_chain_msgs (id TEXT PRIMARY KEY, chain_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);" +
    "CREATE TABLE line_chain_reads (user_id TEXT NOT NULL, chain_id TEXT NOT NULL, last_read_at TEXT NOT NULL, PRIMARY KEY (user_id, chain_id));");
  db.exec(readFileSync(new URL("./migrations/0004_event_chains.sql", import.meta.url), "utf8"));
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  return { db, DB: { prepare: (sql) => stmt(sql), batch: async (list) => { db.exec("BEGIN"); try { const out = list.map((s) => /^\s*(SELECT|WITH)/i.test(s.sql) ? { results: db.prepare(s.sql).all(...s.args) } : { meta: { changes: Number(db.prepare(s.sql).run(...s.args).changes) } }); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; } } } };
}
function harness() {
  const env = d1();
  const users = ["aba", "kofi", "ama", "yaw", "esi", "kwame"];
  for (const u of users) env.db.prepare("INSERT INTO users (id, name, username) VALUES (?, ?, ?)").run("id-" + u, u[0].toUpperCase() + u.slice(1), u);
  const later = new Date(Date.now() + 864e5).toISOString();
  env.db.prepare("INSERT INTO line_posts (id, user_id, scope, world, event_id, body, created_at, expires_at) VALUES ('post-1', 'id-kofi', 'line', 'all', 'ev-1', 'party', ?, ?)").run(new Date().toISOString(), later);
  const call = async (who, method, path, body) => {
    const url = new URL("https://x" + path);
    const req = new Request(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const h = {
      currentUser: async () => (who ? env.db.prepare("SELECT * FROM users WHERE username = ?").get(who) : null),
      json: (_r, data, status = 200) => ({ status, data }), fail: (_r, status, error) => ({ status, data: { error } }),
      body: async (r) => { try { return await r.json(); } catch { return null; } }, avatar: (_id, v) => v || null, now: () => new Date().toISOString(),
      limited: () => false, tapIn: async (e, u, ev) => { e.DB && env.db.prepare("INSERT OR IGNORE INTO rsvps (event_id, user_id, created_at) VALUES (?, ?, ?)").run(ev, u.id, "t"); },
      isSeedId: (id) => id.startsWith("src-"), seedById: () => null, hiddenSeeds: async () => null,
    };
    const res = path.startsWith("/api/chains") ? await handleChains(req, env, url.pathname, h) : await handleEventChains(req, env, url.pathname, url, h);
    return res;
  };
  const going = (ev, u) => Boolean(env.db.prepare("SELECT 1 FROM rsvps WHERE event_id = ? AND user_id = ?").get(ev, "id-" + u));
  return { env, call, going };
}

test("full flow: create, ask, approve taps in, limit, decline is final, leave may re-ask", async () => {
  const { env, call, going } = harness();
  let r = await call("aba", "POST", "/api/event-chains", { eventId: "ev-1", postId: "post-1", name: "going to the party", privacy: "public", limit: 4 });
  assert.equal(r.status, 201); const id = r.data.chain.id;
  assert.equal(r.data.chain.isCreator, true); assert.equal(r.data.chain.count, 1); assert.ok(going("ev-1", "aba"));
  // one open chain per creator per event
  r = await call("aba", "POST", "/api/event-chains", { eventId: "ev-1", postId: "post-1", name: "again", privacy: "public", limit: 8 });
  assert.equal(r.status, 409);
  // signed out can see the public fields only
  r = await call(null, "GET", "/api/event-chains/" + id);
  assert.equal(r.status, 200); assert.equal(r.data.chain.plans, undefined);
  // ask -> requested (no auto join)
  r = await call("kofi", "POST", "/api/event-chains/" + id + "/request");
  assert.equal(r.data.chain.myRequest, "requested"); assert.equal(r.data.chain.isMember, false); assert.equal(r.data.chain.count, 1);
  // only the creator sees requests and approves
  assert.equal((await call("kofi", "GET", "/api/event-chains/" + id + "/requests")).status, 403);
  assert.equal((await call("kofi", "POST", "/api/event-chains/" + id + "/approve", { userId: "id-kofi" })).status, 403);
  r = await call("aba", "GET", "/api/event-chains/" + id + "/requests");
  assert.equal(r.data.requests.length, 1); assert.equal(r.data.requests[0].username, "kofi");
  r = await call("aba", "POST", "/api/event-chains/" + id + "/approve", { userId: "id-kofi" });
  assert.equal(r.data.chain.count, 2); assert.ok(going("ev-1", "kofi"));
  // fill to the limit (4), then approvals and asks stop
  for (const u of ["ama", "yaw", "esi"]) await call(u, "POST", "/api/event-chains/" + id + "/request");
  await call("aba", "POST", "/api/event-chains/" + id + "/approve", { userId: "id-ama" });
  await call("aba", "POST", "/api/event-chains/" + id + "/approve", { userId: "id-yaw" });
  r = await call("aba", "POST", "/api/event-chains/" + id + "/approve", { userId: "id-esi" });
  assert.equal(r.status, 409); assert.match(r.data.error, /full/);
  assert.equal((await call("kwame", "POST", "/api/event-chains/" + id + "/request")).status, 409);
  // decline is final
  await call("aba", "POST", "/api/event-chains/" + id + "/decline", { userId: "id-esi" });
  r = await call("esi", "GET", "/api/event-chains/" + id); assert.equal(r.data.chain.myRequest, "declined");
  // leave, then ask again (after a spot opens)
  await call("yaw", "POST", "/api/event-chains/" + id + "/leave");
  r = await call("yaw", "POST", "/api/event-chains/" + id + "/request"); assert.equal(r.data.chain.myRequest, "requested");
  assert.equal((await call("esi", "POST", "/api/event-chains/" + id + "/request")).status, 403);
  // members see plans/members; the member list is joined people only
  r = await call("kofi", "GET", "/api/event-chains/" + id); assert.equal(r.data.chain.isMember, true); assert.equal(r.data.chain.faces.length, 3);
  // remove and block
  await call("aba", "POST", "/api/event-chains/" + id + "/remove", { userId: "id-ama" });
  assert.equal((await call("ama", "POST", "/api/event-chains/" + id + "/request")).status, 403);
  await call("aba", "POST", "/api/event-chains/" + id + "/block", { userId: "id-kofi" });
  assert.equal((await call("kofi", "GET", "/api/event-chains/" + id)).status, 404);
  // report
  r = await call("kwame", "POST", "/api/event-chains/" + id + "/report", { reason: "spam" }); assert.equal(r.data.ok, true);
  assert.equal(env.db.prepare("SELECT COUNT(*) AS n FROM event_chain_reports").get().n, 1);
  // list by event
  r = await call("kwame", "GET", "/api/event-chains?event=ev-1"); assert.equal(r.data.chains.length, 1);
  // creator taps out: chain closes
  await onTapOut(env, "id-aba", "ev-1");
  r = await call("kwame", "GET", "/api/event-chains/" + id); assert.equal(r.data.chain.status, "closed");
  assert.equal((await call("kwame", "POST", "/api/event-chains/" + id + "/request")).status, 409);
});

test("followers and invite only privacy, suggestions, invites from the Chains inbox", async () => {
  const { env, call, going } = harness();
  env.db.prepare("INSERT INTO user_follows (follower_id, followee_id) VALUES ('id-kofi', 'id-aba')").run();
  let r = await call("aba", "POST", "/api/event-chains", { eventId: "ev-2", name: "fol", privacy: "followers", limit: 8 });
  const fol = r.data.chain.id;
  assert.equal((await call("ama", "GET", "/api/event-chains/" + fol)).status, 404);
  r = await call("kofi", "POST", "/api/event-chains/" + fol + "/request"); assert.equal(r.data.chain.myRequest, "requested");
  await call("aba", "POST", "/api/event-chains/" + fol + "/approve", { userId: "id-kofi" });
  // member suggests ama: blocked by followers rule
  assert.equal((await call("kofi", "POST", "/api/event-chains/" + fol + "/suggest", { handle: "ama" })).status, 403);
  env.db.prepare("INSERT INTO user_follows (follower_id, followee_id) VALUES ('id-ama', 'id-aba')").run();
  r = await call("kofi", "POST", "/api/event-chains/" + fol + "/suggest", { handle: "ama" }); assert.equal(r.data.ok, true);
  r = await call("aba", "GET", "/api/event-chains/" + fol + "/requests"); assert.equal(r.data.requests[0].suggestedBy, "kofi");
  // invite only: hidden from everyone but invitees; invitee accepts from the Chains inbox and is tapped in
  r = await call("aba", "POST", "/api/event-chains", { eventId: "ev-3", name: "inv", privacy: "invite", limit: 4, invite: ["yaw"] });
  const inv = r.data.chain.id;
  assert.equal((await call("esi", "GET", "/api/event-chains/" + inv)).status, 404);
  r = await call("yaw", "GET", "/api/chains"); const row = r.data.chains.find((c) => c.id === inv);
  assert.equal(row.folder, "requests");
  assert.equal((await call("yaw", "GET", "/api/chains/" + inv)).status, 403); // can't read before accepting
  r = await call("yaw", "POST", "/api/chains/" + inv + "/accept"); assert.equal(r.status, 200); assert.ok(going("ev-3", "yaw"));
  r = await call("yaw", "POST", "/api/chains/" + inv + "/messages", { body: "see you there" }); assert.equal(r.status, 201);
  r = await call("aba", "GET", "/api/chains/" + inv); assert.equal(r.data.messages.length, 1);
  // non-members can't read or post in the chat
  assert.equal((await call("esi", "GET", "/api/chains/" + inv)).status, 404);
  assert.equal((await call("esi", "POST", "/api/chains/" + inv + "/messages", { body: "hi" })).status, 404);
  // read-only after event end + 3h
  env.db.prepare("UPDATE event_chains SET event_end_at = ? WHERE id = ?").run(new Date(Date.now() - 4 * 3600e3).toISOString(), inv);
  assert.equal((await call("yaw", "POST", "/api/chains/" + inv + "/messages", { body: "late" })).status, 403);
  assert.equal((await ecChatAccess(env, inv, "id-yaw")).canRead, true);
  assert.equal((await ecInbox(env, "id-yaw", () => null)).find((c) => c.id === inv).readOnly, true);
});

test("Ladder: chain rides on its post, or is resolved and inserted; invite only never shows", async () => {
  const { env, call } = harness();
  await call("aba", "POST", "/api/event-chains", { eventId: "ev-1", postId: "post-1", name: "pub", privacy: "public", limit: 8 });
  await call("ama", "POST", "/api/event-chains", { eventId: "ev-1", postId: "post-1", name: "hidden", privacy: "invite", limit: 4, invite: ["kofi"] });
  const rows = [{ id: "a" }, { id: "post-1" }, { id: "b" }];
  let out = await attachEventChains(env, rows, { id: "id-esi" }, { avatar: () => null, resolve: async () => [] });
  assert.equal(out.length, 3); assert.equal(out[1].chain.name, "pub"); assert.equal(out[1].chain.isMember, false);
  out = await attachEventChains(env, [{ id: "a" }, { id: "b" }], { id: "id-esi" }, { avatar: () => null, resolve: async (ids) => ids.map((id) => ({ id })) });
  assert.equal(out.length, 3); assert.equal(out[1].id, "post-1"); assert.equal(out[1].chainRepost, true);
  // later Ladder pages (cursor > 0) never repeat the repost
  out = await attachEventChains(env, [{ id: "a" }, { id: "b" }], { id: "id-esi" }, { avatar: () => null, resolve: async (ids) => ids.map((id) => ({ id })), inject: false });
  assert.equal(out.length, 2); assert.equal(out.some((x) => x.chainRepost), false);
  // tables missing (not migrated): feed unchanged
  const bare = { DB: { prepare: () => ({ bind: () => ({ all: async () => { throw new Error("no such table"); } }) }) } };
  assert.deepEqual(await attachEventChains(bare, rows, null, { avatar: () => null, resolve: async () => [] }), rows);
});
