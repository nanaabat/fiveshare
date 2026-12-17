import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { buildEventEpisodes, buildPersonalRecap, castStories, defaultEpisodeTitle, dateRangeLabel, handleSharedChains } from "./chains-shared.mjs";
import { handleChains } from "./line-chains.mjs";
import { handleEventChains } from "./event-chains.mjs";

const L = (id, userId, createdAt, mediaUrl = null, body = "") => ({ id, userId, createdAt, mediaUrl, body });

test("event episodes: a new episode starts on the first line after a 6h gap, and one event can span days", () => {
  const lines = [
    L("a", "u1", "2026-12-12T01:00:00Z", "/m/a.jpg"), // fri 8pm ET
    L("b", "u2", "2026-12-12T03:30:00Z"),             // fri 10:30pm
    L("c", "u1", "2026-12-12T06:00:00Z", "/m/c.jpg"), // sat 1am: still friday night (2.5h later)
    L("d", "u3", "2026-12-13T20:00:00Z", "/m/d.jpg"), // sun 3pm: gap > 6h -> new episode
  ];
  const eps = buildEventEpisodes(lines);
  assert.equal(eps.length, 2);
  assert.deepEqual(eps[0].lines.map((l) => l.id), ["a", "b", "c"]);
  assert.equal(eps[0].title, "fri night"); assert.equal(eps[0].titleSource, "default"); assert.equal(eps[0].drops, 2);
  assert.equal(eps[0].dateLabel, "fri dec 11 – sat dec 12");
  assert.equal(eps[1].reason, "gap");
});

test("event episodes: a member's 'new episode' marker splits without a gap, and titles come from member or event", () => {
  const lines = [L("a", "u1", "2026-12-12T01:00:00Z", "/m/a.jpg"), L("b", "u2", "2026-12-12T02:00:00Z", "/m/b.jpg"), L("c", "u1", "2026-12-12T02:30:00Z")];
  const eps = buildEventEpisodes(lines, [{ id: "m1", started_at: "2026-12-12T01:30:00Z", title: "the coat debate", title_source: "member", started_by: "u2" }]);
  assert.equal(eps.length, 2); assert.equal(eps[1].title, "the coat debate"); assert.equal(eps[1].startedBy, "u2"); assert.equal(eps[0].endedAt, "2026-12-12T01:30:00Z");
  const linked = { id: "ue-1", title: "detty december boston", start: "2026-12-11T22:00:00Z", end: "2026-12-13T23:00:00Z", place: "boston" };
  const trip = buildEventEpisodes([L("a", "u1", "2026-12-12T01:00:00Z", "/m/a.jpg"), L("b", "u2", "2026-12-12T15:00:00Z", "/m/b.jpg"), L("c", "u1", "2026-12-13T18:00:00Z")], [], linked);
  assert.equal(trip.length, 1, "overnight gaps inside the linked event stay one episode");
  assert.equal(trip[0].title, "detty december boston"); assert.equal(trip[0].titleSource, "event"); assert.equal(trip[0].dateLabel, "fri dec 11 – sun dec 13");
  assert.equal(defaultEpisodeTitle("2026-12-11T15:00:00Z", "2026-12-13T15:00:00Z", "boston"), "boston trip");
  assert.equal(dateRangeLabel("2026-12-12T01:00:00Z", "2026-12-12T03:00:00Z"), "fri dec 11");
});

test("personal recap: per viewer, only what they missed, hidden when nothing missed", () => {
  const lines = [L("a", "u1", "2026-12-10T23:00:00Z", "/m/a.jpg"), L("b", "u2", "2026-12-12T01:00:00Z", "/m/b.jpg"), L("c", "u3", "2026-12-12T02:00:00Z")];
  const r = buildPersonalRecap(lines, "2026-12-11T02:00:00Z", "u3"); // thu night ET
  assert.equal(r.sinceDay, "thu"); assert.match(r.text, /^since you left thu: /); assert.equal(r.newLines, 1); assert.equal(r.newDrops, 1);
  assert.equal(buildPersonalRecap(lines, "2026-12-12T03:00:00Z", "u1"), null);
  assert.equal(buildPersonalRecap(lines, "2026-12-12T01:30:00Z", "u3"), null, "own lines never count as missed");
  const cast = castStories(lines, [{ id: "u1" }, { id: "u2" }], "2026-12-11T02:00:00Z", "u2");
  assert.equal(cast[0].unseen, 0); assert.equal(cast[1].unseen, 0, "your own drops are never unseen");
  assert.equal(castStories(lines, [{ id: "u2" }], "2026-12-11T02:00:00Z", "u1")[0].unseen, 1);
});

/* ---------- routes ---------- */
function d1(v9 = true) {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, name TEXT NOT NULL, school TEXT NOT NULL DEFAULT 'x', username TEXT, avatar_url TEXT, edu_confirmed INTEGER NOT NULL DEFAULT 0, show_school INTEGER NOT NULL DEFAULT 0);" +
    "CREATE TABLE user_follows (follower_id TEXT NOT NULL, followee_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT '', PRIMARY KEY (follower_id, followee_id));" +
    "CREATE TABLE rsvps (event_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (event_id, user_id));" +
    "CREATE TABLE line_posts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, scope TEXT NOT NULL, event_id TEXT, body TEXT NOT NULL, image_url TEXT, created_at TEXT NOT NULL, world TEXT, parent_id TEXT, root_id TEXT, fork_from_id TEXT, is_addon INTEGER NOT NULL DEFAULT 0, expires_at TEXT, quote_of TEXT);" +
    "CREATE TABLE user_events (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, start_iso TEXT NOT NULL, end_iso TEXT, location_label TEXT, venue TEXT, created_at TEXT NOT NULL);" +
    "CREATE TABLE line_chains (id TEXT PRIMARY KEY, a_id TEXT NOT NULL, b_id TEXT NOT NULL, created_by TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (a_id, b_id));" +
    "CREATE TABLE line_chain_msgs (id TEXT PRIMARY KEY, chain_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);" +
    "CREATE TABLE line_chain_reads (user_id TEXT NOT NULL, chain_id TEXT NOT NULL, last_read_at TEXT NOT NULL, PRIMARY KEY (user_id, chain_id));");
  const mig = (f) => db.exec(readFileSync(new URL("./migrations/" + f, import.meta.url), "utf8"));
  for (const f of ["0004_event_chains.sql", "0008_chains_shared.sql", "0009_chains_relax.sql"]) mig(f);
  if (v9) mig("0010_chain_event_episodes.sql");
  const stmt = (sql, args = []) => ({
    sql, args, bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  });
  return { db, DB: { prepare: (sql) => stmt(sql), batch: async (list) => { db.exec("BEGIN"); try { const out = list.map((s) => /^\s*(SELECT|WITH)/i.test(s.sql) ? { results: db.prepare(s.sql).all(...s.args) } : { meta: { changes: Number(db.prepare(s.sql).run(...s.args).changes) } }); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; } } } };
}
function harness(v9 = true) {
  const env = d1(v9);
  for (const u of ["aba", "kofi", "ama"]) env.db.prepare("INSERT INTO users (id, name, username) VALUES (?, ?, ?)").run("id-" + u, u, u);
  const call = async (who, method, path, body) => {
    const url = new URL("https://x" + path);
    const req = new Request(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const h = { currentUser: async () => (who ? env.db.prepare("SELECT * FROM users WHERE username = ?").get(who) : null), json: (_r, data, status = 200) => ({ status, data }), fail: (_r, status, error) => ({ status, data: { error } }),
      body: async (r) => { try { return await r.json(); } catch { return null; } }, avatar: (_id, v) => v || null, now: () => new Date().toISOString(), limited: () => false, tapIn: async () => {}, isSeedId: () => false, seedById: () => null, hiddenSeeds: async () => null };
    return (await handleSharedChains(req, env, url.pathname, url, h)) || (path.startsWith("/api/chains") ? await handleChains(req, env, url.pathname, h) : await handleEventChains(req, env, url.pathname, url, h));
  };
  return { env, call };
}
const put = (env, chain, user, at, media = null, body = "hi") => env.db.prepare("INSERT INTO line_chain_msgs (id, chain_id, user_id, body, created_at, media_url, media_kind) VALUES (?, ?, ?, ?, ?, ?, ?)").run(crypto.randomUUID(), chain, "id-" + user, body, at, media, media ? "image" : null);

test("routes: new episode, event episodes, photo data URL, recap stays personal after opening the chat, cast stories", async () => {
  const { env, call } = harness();
  let r = await call("aba", "POST", "/api/chains/groups", { name: "detty december diaries", privacy: "followers", limit: 8 });
  const id = r.data.chain.id; assert.equal(r.data.chain.showMode, true);
  for (const u of ["kofi", "ama"]) { env.db.prepare("INSERT INTO user_follows (follower_id, followee_id) VALUES (?, 'id-aba')").run("id-" + u); await call(u, "POST", "/api/event-chains/" + id + "/request"); await call("aba", "POST", "/api/event-chains/" + id + "/approve", { userId: "id-" + u }); }
  const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  put(env, id, "kofi", ago(80), "/m/1.jpg"); put(env, id, "ama", ago(79));
    r = await call("kofi", "POST", "/api/chains/" + id + "/messages", { body: "", mediaUrl: "data:image/jpeg;base64,/9j/4AAQ" }); assert.equal(r.status, 201, JSON.stringify(r.data)); assert.equal(r.data.message.mediaUrl, "data:image/jpeg;base64,/9j/4AAQ");
  r = await call("aba", "POST", "/api/chains/" + id + "/episodes", { title: "the afterparty" }); assert.equal(r.status, 201);
  put(env, id, "ama", new Date(Date.now() + 1000).toISOString(), "/m/3.jpg");
  r = await call("aba", "GET", "/api/chains/" + id + "/episodes");
  assert.equal(r.data.eventBased, true); assert.ok(r.data.episodes.length >= 2);
  assert.equal(r.data.episodes[r.data.episodes.length - 1].reason, "member"); assert.equal(r.data.episodes[r.data.episodes.length - 1].title, "the afterparty");
  // kofi last opened long ago; ama opened recently
  env.db.prepare("INSERT OR REPLACE INTO line_chain_reads (user_id, chain_id, last_read_at) VALUES ('id-kofi', ?, ?)").run(id, ago(50));
  env.db.prepare("INSERT OR REPLACE INTO line_chain_reads (user_id, chain_id, last_read_at) VALUES ('id-ama', ?, ?)").run(id, new Date(Date.now() + 5000).toISOString());
  await call("kofi", "GET", "/api/chains/" + id); // opening moves last_read_at forward
  r = await call("kofi", "GET", "/api/chains/" + id + "/recap"); assert.ok(r.data.recap, "kofi still sees what he missed before this visit"); assert.equal(r.data.viewer, "id-kofi");
  r = await call("ama", "GET", "/api/chains/" + id + "/recap"); assert.equal(r.data.recap, null, "ama missed nothing");
  r = await call("kofi", "GET", "/api/chains/" + id + "/stories");
  const ama = r.data.cast.find((c) => c.id === "id-ama"); assert.equal(ama.unseen, 1);
  assert.equal(r.data.cast.find((c) => c.id === "id-kofi").unseen, 0);
});

test("show mode routes stay off for chat-first chains, and event episodes say when 0009 is missing", async () => {
  let { env, call } = harness();
  let r = await call("aba", "POST", "/api/chains/groups", { name: "open hang", privacy: "public", limit: 12 });
  assert.equal(r.data.chain.showMode, false);
  r = await call("aba", "GET", "/api/chains/" + r.data.chain.id + "/recap"); assert.equal(r.data.showMode, false); assert.equal(r.data.recap, null);
  ({ env, call } = harness(false));
  r = await call("aba", "POST", "/api/chains/groups", { name: "fits", privacy: "invite", limit: 4 });
  r = await call("aba", "POST", "/api/chains/" + r.data.chain.id + "/episodes", { title: "x" }); assert.equal(r.status, 409);
});

test("ring episode tag: a tagged ring joins its episode and doesn't start a new one", () => {
  const lines = [L("a", "u1", "2026-12-12T01:00:00Z", "/m/a.jpg"), L("b", "u2", "2026-12-14T01:00:00Z", "/m/b.jpg"), { ...L("r", "u3", "2026-12-16T20:00:00Z", "/m/r.mp4"), episodeId: "m1" }];
  const eps = buildEventEpisodes(lines, [{ id: "m1", started_at: "2026-12-12T01:00:00Z", title: "the pregame", start_reason: "gap" }]);
  assert.equal(eps.length, 2, "the late ring adds no third episode");
  assert.deepEqual(eps[0].lines.map((l) => l.id), ["a", "r"]); assert.equal(eps[0].id, "m1"); assert.equal(eps[0].drops, 2);
  const cast = castStories(lines, [{ id: "u3" }], null, "u1"); assert.equal(cast[0].drops[0].episodeId, "m1");
});

test("routes: a ring tagged with episodeStart saves the episode and keeps the tag", async () => {
  const { env, call } = harness();
  let r = await call("aba", "POST", "/api/chains/groups", { name: "trip", privacy: "invite", limit: 4 });
  const id = r.data.chain.id;
  const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
  const first = ago(100); put(env, id, "aba", first, "/m/1.jpg"); put(env, id, "aba", ago(50), "/m/2.jpg");
  r = await call("aba", "GET", "/api/chains/" + id + "/episodes"); assert.equal(r.data.episodes.length, 2); assert.equal(r.data.episodes[0].id, null);
  r = await call("aba", "POST", "/api/chains/" + id + "/messages", { body: "late ring", mediaUrl: "https://x/api/chains/media/00000000-0000-4000-8000-000000000000", mediaKind: "video", episodeStart: r.data.episodes[0].startAt });
  assert.equal(r.status, 201, JSON.stringify(r.data)); assert.ok(r.data.message.episodeId); assert.equal(r.data.message.mediaKind, "video");
  const tag = r.data.message.episodeId;
  r = await call("aba", "GET", "/api/chains/" + id + "/episodes");
  assert.equal(r.data.episodes.length, 2); assert.equal(r.data.episodes[0].id, tag); assert.equal(r.data.episodes[0].lines.length, 2, "ring sits in episode 1");
  r = await call("aba", "POST", "/api/chains/" + id + "/messages", { body: "", mediaUrl: "/media/3.jpg", episodeId: tag }); assert.equal(r.data.message.episodeId, tag);
  r = await call("aba", "POST", "/api/chains/" + id + "/messages", { body: "", mediaUrl: "/media/4.jpg", episodeStart: ago(3) }); assert.equal(r.data.message.episodeId, null, "a start that isn't a line is ignored");
});


test("1:1 chains: show mode routes work for the two people, media posts, outsiders get 404", async () => {
  const { env, call } = harness();
  const [a, b] = ["id-aba", "id-kofi"].sort();
  env.db.prepare("INSERT INTO line_chains (id, a_id, b_id, created_by, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'accepted', ?, ?)").run("pair-0001-aaaa", a, b, a, new Date().toISOString(), new Date().toISOString());
  let r = await call("kofi", "POST", "/api/chains/pair-0001-aaaa/messages", { body: "look", mediaUrl: "/media/ig/bostonu.jpg", mediaKind: "image" }); assert.equal(r.status, 201, JSON.stringify(r.data));
  r = await call("aba", "GET", "/api/chains/pair-0001-aaaa"); assert.equal(r.data.chain.showMode, true); assert.equal(r.data.messages[0].mediaUrl, "/media/ig/bostonu.jpg"); assert.equal(r.data.people.length, 2);
  r = await call("aba", "GET", "/api/chains/pair-0001-aaaa/episodes"); assert.equal(r.status, 200); assert.equal(r.data.showMode, true); assert.equal(r.data.eventBased, true);
  r = await call("aba", "GET", "/api/chains/pair-0001-aaaa/stories"); assert.equal(r.data.cast.length, 2); assert.equal(r.data.cast.find((c) => c.id === "id-kofi").drops.length, 1);
  r = await call("aba", "GET", "/api/chains/pair-0001-aaaa/recap"); assert.equal(r.status, 200);
  r = await call("ama", "GET", "/api/chains/pair-0001-aaaa/episodes"); assert.equal(r.status, 404);
});
