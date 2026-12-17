import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { validLimit, validateShared, episodeDay, groupEpisodes, buildRecap, keepDecision, handleSharedChains, hasEvent, noEventId } from "./chains-shared.mjs";
import { handleEventChains, requestDecision, isReadOnly } from "./event-chains.mjs";
import { handleChains } from "./line-chains.mjs";

/* ---------- pure rules ---------- */
test("limits: chain and crew take 4/8/12/24; community takes no limit or a number above 24", () => {
  for (const k of ["chain", "crew"]) { for (const n of [4, 8, 12, 24]) assert.ok(validLimit(k, n).ok); for (const n of [0, 5, 25, null]) assert.equal(validLimit(k, n).ok, false); }
  assert.deepEqual(validLimit("community", null), { ok: true, value: null });
  assert.deepEqual(validLimit("community", 500), { ok: true, value: 500 });
  assert.equal(validLimit("community", 12).ok, false);
});
test("create body: approve by default for every kind, crews need an event, private chains open in show mode", () => {
  const c = validateShared({ name: "fits", privacy: "followers", limit: 4 }).value;
  assert.equal(c.kind, "chain"); assert.equal(c.joinMode, "approve"); assert.equal(c.showMode, true); assert.equal(c.eventId, null);
  assert.equal(validateShared({ privacy: "public", limit: 8 }).value.showMode, false);
  assert.ok(validateShared({ privacy: "public", limit: 8 }, { kind: "crew" }).error);
  assert.equal(validateShared({ privacy: "public", limit: 8, eventId: "ev-1" }, { kind: "crew" }).value.joinMode, "approve");
  assert.equal(validateShared({ privacy: "public", limit: 8, joinMode: "open" }).value.joinMode, "open");
  assert.ok(validateShared({ privacy: "public", limit: 8, joinMode: "instant" }).error);
  assert.ok(validateShared({ kind: "community", privacy: "public", limit: null }).error, "community needs a name");
  assert.equal(validateShared({ kind: "community", name: "groupchat", privacy: "public" }).value.limit, null);
});
test("join_mode open joins straight away up to the limit; approve waits; null limit never fills", () => {
  const ch = { privacy: "public", member_limit: 4, status: "open" };
  assert.equal(requestDecision({ chain: ch, count: 1 }).ok, "request");
  assert.equal(requestDecision({ chain: { ...ch, join_mode: "open" }, count: 1 }).ok, "join");
  assert.equal(requestDecision({ chain: { ...ch, join_mode: "open" }, count: 4 }).status, 409);
  assert.equal(requestDecision({ chain: { ...ch, member_limit: null }, count: 5000 }).ok, "request");
});
test("crews close at closes_at (event end + 24h)", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  assert.equal(isReadOnly({ status: "open", closes_at: "2026-12-21T13:00:00Z" }, now), false);
  assert.equal(isReadOnly({ status: "open", closes_at: "2026-12-21T11:00:00Z" }, now), true);
});
test("episodes: one per calendar day in America/New_York", () => {
  assert.equal(episodeDay("2026-12-17T04:30:00Z"), "2026-12-16"); // 11:30 PM ET
  assert.equal(episodeDay("2026-12-17T05:30:00Z"), "2026-12-17");
  const msgs = [
    { id: "a", userId: "u1", body: "", createdAt: "2026-12-16T20:00:00Z", mediaUrl: "/media/a.jpg" },
    { id: "b", userId: "u2", body: "lol", createdAt: "2026-12-17T04:59:00Z" },
    { id: "c", userId: "u1", body: "", createdAt: "2026-12-17T15:00:00Z", mediaUrl: "/media/c.jpg" },
  ];
  const eps = groupEpisodes(msgs, [{ day: "2026-12-17", title: "the afterparty" }]);
  assert.equal(eps.length, 2); assert.equal(eps[0].lines.length, 2); assert.equal(eps[0].coverUrl, "/media/a.jpg"); assert.equal(eps[1].title, "the afterparty"); assert.equal(eps[1].drops, 1);
  const rc = buildRecap(msgs, "2026-12-17T01:00:00Z", "u9");
  assert.equal(rc.newLines, 2); assert.equal(rc.newDrops, 1); assert.equal(rc.previous, null);
  assert.equal(buildRecap(msgs, "2026-12-18T00:00:00Z", "u9"), null);
});
test("same people again: crew members only; whoever taps joins", () => {
  assert.equal(keepDecision({ crew: { kind: "chain" }, myStatus: "joined" }).status, 400);
  assert.equal(keepDecision({ crew: { kind: "crew" }, myStatus: "requested" }).status, 403);
  assert.equal(keepDecision({ crew: { kind: "crew" }, myStatus: "joined" }).ok, "create");
  assert.equal(keepDecision({ crew: { kind: "crew" }, myStatus: "joined", kept: { member_limit: 4 }, keptCount: 2 }).ok, "join");
  assert.equal(keepDecision({ crew: { kind: "crew" }, myStatus: "joined", kept: { member_limit: 4 }, keptCount: 4 }).status, 409);
  assert.equal(hasEvent(noEventId("x")), false); assert.equal(hasEvent("ev-1"), true);
});

/* ---------- routes on SQLite with 0004 + 0007 + 0008 applied ---------- */
function d1(relax = true) {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, name TEXT NOT NULL, school TEXT NOT NULL DEFAULT 'x', username TEXT, avatar_url TEXT, edu_confirmed INTEGER NOT NULL DEFAULT 0, show_school INTEGER NOT NULL DEFAULT 0);" +
    "CREATE TABLE user_follows (follower_id TEXT NOT NULL, followee_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT '', PRIMARY KEY (follower_id, followee_id));" +
    "CREATE TABLE rsvps (event_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (event_id, user_id));" +
    "CREATE TABLE line_posts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, scope TEXT NOT NULL, event_id TEXT, body TEXT NOT NULL, image_url TEXT, created_at TEXT NOT NULL, world TEXT, parent_id TEXT, root_id TEXT, fork_from_id TEXT, is_addon INTEGER NOT NULL DEFAULT 0, expires_at TEXT, quote_of TEXT);" +
    "CREATE TABLE user_events (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, start_iso TEXT NOT NULL, end_iso TEXT, created_at TEXT NOT NULL);" +
    "CREATE TABLE line_chains (id TEXT PRIMARY KEY, a_id TEXT NOT NULL, b_id TEXT NOT NULL, created_by TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (a_id, b_id));" +
    "CREATE TABLE line_chain_msgs (id TEXT PRIMARY KEY, chain_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);" +
    "CREATE TABLE line_chain_reads (user_id TEXT NOT NULL, chain_id TEXT NOT NULL, last_read_at TEXT NOT NULL, PRIMARY KEY (user_id, chain_id));");
  const mig = (f) => db.exec(readFileSync(new URL("./migrations/" + f, import.meta.url), "utf8"));
  mig("0004_event_chains.sql"); mig("0007_chains_shared.sql"); if (relax) mig("0008_chains_relax.sql");
  const stmt = (sql, args = []) => ({
    sql, args, bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  return { db, DB: { prepare: (sql) => stmt(sql), batch: async (list) => { db.exec("BEGIN"); try { const out = list.map((s) => /^\s*(SELECT|WITH)/i.test(s.sql) ? { results: db.prepare(s.sql).all(...s.args) } : { meta: { changes: Number(db.prepare(s.sql).run(...s.args).changes) } }); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; } } } };
}
function harness(relax = true) {
  const env = d1(relax);
  for (const u of ["aba", "kofi", "ama", "yaw", "esi"]) env.db.prepare("INSERT INTO users (id, name, username) VALUES (?, ?, ?)").run("id-" + u, u[0].toUpperCase() + u.slice(1), u);
  env.db.prepare("INSERT INTO user_events (id, user_id, title, start_iso, end_iso, created_at) VALUES ('ev-1', 'id-aba', 'party', ?, ?, 't')").run(new Date(Date.now() - 50 * 3600e3).toISOString(), new Date(Date.now() - 48 * 3600e3).toISOString());
  const call = async (who, method, path, body) => {
    const url = new URL("https://x" + path);
    const req = new Request(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const h = {
      currentUser: async () => (who ? env.db.prepare("SELECT * FROM users WHERE username = ?").get(who) : null),
      json: (_r, data, status = 200) => ({ status, data }), fail: (_r, status, error) => ({ status, data: { error } }),
      body: async (r) => { try { return await r.json(); } catch { return null; } }, avatar: (_id, v) => v || null, now: () => new Date().toISOString(),
      limited: () => false, tapIn: async (_e, u, ev) => { env.db.prepare("INSERT OR IGNORE INTO rsvps (event_id, user_id, created_at) VALUES (?, ?, 't')").run(ev, u.id); },
      isSeedId: () => false, seedById: () => null, hiddenSeeds: async () => null,
    };
    return (await handleSharedChains(req, env, url.pathname, url, h)) || (path.startsWith("/api/chains") ? await handleChains(req, env, url.pathname, h) : await handleEventChains(req, env, url.pathname, url, h));
  };
  return { env, call };
}

test("chain without an event: create, ask, approve, lines with media, episodes, react, recap", async () => {
  const { env, call } = harness();
  let r = await call("aba", "POST", "/api/chains/groups", { name: "detty december diaries", privacy: "followers", limit: 8 });
  assert.equal(r.status, 201); const id = r.data.chain.id;
  assert.equal(r.data.chain.kind, "chain"); assert.equal(r.data.chain.eventId, null); assert.equal(r.data.chain.showMode, true); assert.equal(r.data.chain.joinMode, "approve");
  env.db.prepare("INSERT INTO user_follows (follower_id, followee_id) VALUES ('id-kofi', 'id-aba')").run();
  r = await call("kofi", "POST", "/api/event-chains/" + id + "/request"); assert.equal(r.data.chain.myRequest, "requested");
  r = await call("aba", "POST", "/api/event-chains/" + id + "/approve", { userId: "id-kofi" }); assert.equal(r.data.chain.count, 2);
  r = await call("kofi", "POST", "/api/chains/" + id + "/messages", { body: "", mediaUrl: "/media/fs/h/a.jpg", mediaKind: "image" }); assert.equal(r.status, 201);
  const mid = r.data.message.id;
  r = await call("aba", "POST", "/api/chains/" + id + "/messages", { body: "it's giving opening credits" }); assert.equal(r.status, 201);
  r = await call("kofi", "GET", "/api/chains/" + id); assert.equal(r.data.messages[0].mediaUrl, "/media/fs/h/a.jpg"); assert.equal(r.data.people.length, 2); assert.equal(r.data.chain.showMode, true);
  r = await call("aba", "GET", "/api/chains/" + id + "/episodes"); assert.equal(r.data.episodes.length, 1); assert.equal(r.data.episodes[0].drops, 1);
  r = await call("aba", "POST", "/api/chains/" + id + "/episodes", { day: r.data.episodes[0].day, title: "the pregame" }); assert.equal(r.data.ok, true);
  r = await call("aba", "GET", "/api/chains/" + id + "/episodes"); assert.equal(r.data.episodes[0].title, "the pregame");
  r = await call("aba", "POST", "/api/chains/" + id + "/messages/" + mid + "/react", { emoji: "🔥" }); assert.deepEqual([r.data.mine, r.data.count], [true, 1]);
  r = await call("aba", "POST", "/api/chains/" + id + "/messages/" + mid + "/react", { emoji: "🔥" }); assert.deepEqual([r.data.mine, r.data.count], [false, 0]);
  assert.equal((await call("aba", "POST", "/api/chains/" + id + "/messages/" + mid + "/react", { emoji: "💩" })).status, 400);
  assert.equal((await call("ama", "GET", "/api/chains/" + id + "/episodes")).status, 404, "non-members see nothing");
  env.db.prepare("DELETE FROM line_chain_reads WHERE user_id = 'id-aba'").run();
  r = await call("aba", "GET", "/api/chains/" + id + "/recap"); assert.equal(r.data.recap.newDrops, 1);
  // profile: followers-only chain is not on the public profile; a public one is
  await call("aba", "POST", "/api/chains/groups", { name: "open hang", privacy: "public", limit: 12 });
  r = await call("esi", "GET", "/api/users/aba/chains"); assert.deepEqual(r.data.chains.map((c) => c.name), ["open hang"]);
  r = await call("esi", "GET", "/api/chains/discover"); assert.deepEqual(r.data.chains.map((c) => c.name), ["open hang"]);
  r = await call("kofi", "GET", "/api/chains"); assert.ok(r.data.chains.some((c) => c.id === id && c.chainKind === "chain" && c.count === 2 && c.showMode));
});

test("crew: approve by default, closes a day after the event, same people again makes a lasting chain joined by whoever taps", async () => {
  const { env, call } = harness();
  let r = await call("aba", "POST", "/api/events/ev-1/crews", { privacy: "public", limit: 4 });
  assert.equal(r.status, 201); const crew = r.data.chain.id;
  assert.equal(r.data.chain.kind, "crew"); assert.equal(r.data.chain.joinMode, "approve"); assert.ok(r.data.chain.closesAt);
  // event ended 48h ago, so +24h has passed: the crew is closed and nobody can ask
  assert.equal(r.data.chain.status, "closed");
  env.db.prepare("UPDATE event_chains SET closes_at = ? WHERE id = ?").run(new Date(Date.now() + 3600e3).toISOString(), crew);
  r = await call("kofi", "POST", "/api/event-chains/" + crew + "/request"); assert.equal(r.data.chain.myRequest, "requested");
  await call("aba", "POST", "/api/event-chains/" + crew + "/approve", { userId: "id-kofi" });
  // open join mode joins straight away
  env.db.prepare("UPDATE event_chains SET join_mode = 'open' WHERE id = ?").run(crew);
  r = await call("ama", "POST", "/api/event-chains/" + crew + "/request"); assert.equal(r.status, 200, JSON.stringify(r.data)); assert.equal(r.data.chain.isMember, true);
  assert.equal((await call("yaw", "POST", "/api/event-chains/" + crew + "/keep")).status, 403);
  r = await call("kofi", "POST", "/api/event-chains/" + crew + "/keep"); assert.equal(r.status, 201);
  const kept = r.data.chain.id; assert.equal(r.data.chain.originChainId, crew); assert.equal(r.data.chain.kind, "chain"); assert.equal(r.data.chain.showMode, true); assert.equal(r.data.chain.count, 1);
  r = await call("ama", "POST", "/api/event-chains/" + crew + "/keep"); assert.equal(r.status, 200); assert.equal(r.data.chain.id, kept); assert.equal(r.data.chain.count, 2);
});

test("community pine: no limit after 0008; refused cleanly before it", async () => {
  let { call } = harness(true);
  let r = await call("aba", "POST", "/api/chains/groups", { kind: "community", name: "groupchat", privacy: "public" });
  assert.equal(r.status, 201); assert.equal(r.data.chain.limit, null);
  r = await call("kofi", "POST", "/api/event-chains/" + r.data.chain.id + "/request"); assert.equal(r.data.chain.myRequest, "requested");
  ({ call } = harness(false));
  r = await call("aba", "POST", "/api/chains/groups", { kind: "community", name: "groupchat", privacy: "public" });
  assert.equal(r.status, 409); assert.match(r.data.error, /0008/);
  r = await call("aba", "POST", "/api/chains/groups", { name: "fits", privacy: "invite", limit: 4 }); assert.equal(r.status, 201, "event-less chains work before 0008 (sentinel event id)");
});
