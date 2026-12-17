import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite"; // built into Node 22.13+: no native module to build
import { buildWrapped, parseWrappedQuery, wrappedOpen, WRAPPED_OPENS_AT, WRAPPED_CLOSES_AT, yearRange, localParts, rhythmOf, rankPeople } from "./wrapped.mjs";

// a D1-shaped wrapper over an in-memory SQLite, with just the tables Wrapped reads
function makeDb({ members = true } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT, username TEXT, avatar_url TEXT, created_at TEXT);
    CREATE TABLE line_posts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, scope TEXT NOT NULL, event_id TEXT, body TEXT NOT NULL, image_url TEXT, created_at TEXT NOT NULL, world TEXT, parent_id TEXT, root_id TEXT, fork_from_id TEXT, is_addon INTEGER NOT NULL DEFAULT 0, expires_at TEXT);
    CREATE TABLE line_likes (post_id TEXT, user_id TEXT, created_at TEXT);
    CREATE TABLE user_follows (follower_id TEXT, followee_id TEXT, created_at TEXT);
    CREATE TABLE rsvps (event_id TEXT, user_id TEXT, created_at TEXT);
    CREATE TABLE user_events (id TEXT PRIMARY KEY, title TEXT, start_iso TEXT, location_label TEXT);
    CREATE TABLE activity_log (id TEXT, event_type TEXT, user_id TEXT, target_id TEXT, metadata_json TEXT, created_at TEXT);
    CREATE TABLE cart_items (id TEXT, user_id TEXT, store_name TEXT, store_kind TEXT, created_at TEXT);
    CREATE TABLE line_chains (id TEXT, a_id TEXT, b_id TEXT, status TEXT, created_at TEXT);
  `);
  if (members) db.exec("CREATE TABLE line_chain_members (root_id TEXT, user_id TEXT, invited_by TEXT, joined_at TEXT)");
  const env = { DB: { prepare: (sql) => ({ bind: (...a) => ({ all: async () => ({ results: db.prepare(sql).all(...a) }), first: async () => db.prepare(sql).get(...a) ?? null }) }) } };
  return { db, env };
}
const NOW = "2026-12-15T12:00:00.000Z";
function seed(db) {
  const u = db.prepare("INSERT INTO users VALUES (?,?,?,?,?)");
  u.run("me", "Jesse N", "jesse", null, "2026-02-01T00:00:00.000Z");
  u.run("ama", "Ama", "ama", "https://x/ama.png", "2026-01-01T00:00:00.000Z");
  u.run("kwame", "Kwame", "kwame", null, "2026-01-01T00:00:00.000Z");
  u.run("priv", "Private Pat", "pat", null, "2026-01-01T00:00:00.000Z");
  const p = db.prepare("INSERT INTO line_posts (id,user_id,scope,body,image_url,created_at,world,parent_id,root_id,is_addon,expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)");
  // my lines in 2026
  p.run("m1", "me", "all", "first line", null, "2026-03-10T15:00:00.000Z", "all", null, null, 0, null);
  p.run("m2", "me", "all", "photo line", "https://x/p.jpg", "2026-06-05T23:30:00.000Z", "all", null, null, 0, null);
  p.run("m3", "me", "all", "my most sealed line", null, "2026-09-01T01:00:00.000Z", "all", null, null, 0, null);
  p.run("mfo", "me", "followers", "followers only SECRET-OWN", null, "2026-09-02T01:00:00.000Z", "followers", null, null, 0, null);
  p.run("mold", "me", "all", "last year", null, "2025-12-31T23:00:00.000Z", "all", null, null, 0, null);
  p.run("mtap", "me", "tapin-root", "system chain root", null, "2026-04-01T10:00:00.000Z", "all", null, null, 0, null);
  // seals under my lines
  for (let i = 0; i < 3; i++) p.run("s-m3-" + i, i < 2 ? "ama" : "kwame", "all", "seal " + i, null, "2026-09-0" + (i + 3) + "T12:00:00.000Z", "all", "m3", "m3", 0, null);
  p.run("s-m1", "ama", "all", "seal", null, "2026-03-11T12:00:00.000Z", "all", "m1", "m1", 0, null);
  p.run("add-m3", "me", "all", "add on by me", null, "2026-09-10T12:00:00.000Z", "all", "m3", "m3", 1, null);
  // followers-only line of mine with MORE seals than m3: must not be the top line
  for (let i = 0; i < 6; i++) p.run("s-mfo-" + i, "ama", "all", "seal", null, "2026-09-1" + i + "T12:00:00.000Z", "all", "mfo", "mfo", 0, null);
  // other people's lines I sealed under
  p.run("a1", "ama", "all", "ama public line", null, "2026-05-01T12:00:00.000Z", "all", null, null, 0, null);
  p.run("k1", "kwame", "all", "kwame line", null, "2026-05-02T12:00:00.000Z", "all", null, null, 0, null);
  p.run("pfo", "priv", "followers", "PRIVATE-FOLLOWERS-ONLY", null, "2026-05-03T12:00:00.000Z", "followers", null, null, 0, null);
  p.run("pexp", "ama", "all", "EXPIRED-LINE", null, "2026-05-04T12:00:00.000Z", "all", null, null, 0, "2026-05-05T12:00:00.000Z");
  p.run("pfol", "kwame", "followers", "kwame followers line I follow", null, "2026-05-06T12:00:00.000Z", "followers", null, null, 0, null);
  p.run("mS1", "me", "all", "sealing ama", null, "2026-05-01T13:00:00.000Z", "all", "a1", "a1", 0, null);
  p.run("mS2", "me", "all", "sealing ama again", null, "2026-05-01T14:00:00.000Z", "all", "a1", "a1", 0, null);
  p.run("mS3", "me", "all", "sealing kwame", null, "2026-05-02T13:00:00.000Z", "all", "k1", "k1", 0, null);
  p.run("mS4", "me", "all", "sealing private", null, "2026-05-03T13:00:00.000Z", "all", "pfo", "pfo", 0, null);
  p.run("mS5", "me", "all", "sealing expired", null, "2026-05-04T13:00:00.000Z", "all", "pexp", "pexp", 0, null);
  p.run("mS6", "me", "all", "sealing a deleted line", null, "2026-05-05T13:00:00.000Z", "all", "gone", "gone", 0, null);
  p.run("mS7", "me", "all", "sealing followed followers-only", null, "2026-05-06T13:00:00.000Z", "all", "pfol", "pfol", 0, null);
  p.run("mS8", "me", "all", "last year seal", null, "2025-05-01T13:00:00.000Z", "all", "a1", "a1", 0, null);
  p.run("mTap", "me", "tapin-join", "Tapped in", null, "2026-04-02T13:00:00.000Z", "all", "mtap", "mtap", 0, null);
  db.prepare("INSERT INTO user_follows VALUES (?,?,?)").run("me", "kwame", "2026-01-05T00:00:00.000Z"); // I follow kwame
  const l = db.prepare("INSERT INTO line_likes VALUES (?,?,?)");
  l.run("m3", "ama", "2026-09-04T00:00:00.000Z"); l.run("m3", "kwame", "2026-09-04T01:00:00.000Z"); l.run("m1", "ama", "2026-03-12T00:00:00.000Z"); l.run("m1", "ama", "2025-03-12T00:00:00.000Z");
  l.run("a1", "me", "2026-05-01T15:00:00.000Z");
  // followers
  const f = db.prepare("INSERT INTO user_follows VALUES (?,?,?)");
  f.run("ama", "me", "2026-02-02T00:00:00.000Z"); f.run("kwame", "me", "2026-07-02T00:00:00.000Z"); f.run("priv", "me", "2025-07-02T00:00:00.000Z");
  // tap ins
  db.prepare("INSERT INTO user_events VALUES (?,?,?,?)").run("ue1", "Rooftop night", "2026-08-01T22:00:00.000Z", "Brooklyn");
  const r = db.prepare("INSERT INTO rsvps VALUES (?,?,?)");
  r.run("ue1", "me", "2026-07-20T10:00:00.000Z"); r.run("feed-9", "me", "2026-11-01T10:00:00.000Z"); r.run("feed-9", "ama", "2026-11-01T10:00:00.000Z"); r.run("feed-old", "me", "2025-11-01T10:00:00.000Z");
  db.prepare("INSERT INTO activity_log VALUES (?,?,?,?,?,?)").run("a", "rsvp_on", "me", "feed-9", JSON.stringify({ title: "Jazz at the Lab" }), "2026-11-01T10:00:00.000Z");
  // spots
  const c = db.prepare("INSERT INTO cart_items VALUES (?,?,?,?,?)");
  c.run("c1", "me", "Tatte Bakery", "cafe", "2026-04-01T10:00:00.000Z"); c.run("c2", "me", "tatte bakery ", "cafe", "2026-04-02T10:00:00.000Z"); c.run("c3", "me", "Pizza Nova", "restaurant", "2026-04-03T10:00:00.000Z"); c.run("c4", "ama", "Ama Only Cafe", null, "2026-04-03T10:00:00.000Z"); c.run("c5", "me", "", null, "2026-04-03T10:00:00.000Z");
  // chains: invited into ama's a1 chain (member row), kwame's k1; direct chain
  db.prepare("INSERT INTO line_chain_members VALUES (?,?,?,?)").run("a1", "me", "ama", "2026-05-01T12:30:00.000Z");
  db.prepare("INSERT INTO line_chains VALUES (?,?,?,?,?)").run("d1", "me", "ama", "accepted", "2026-06-01T00:00:00.000Z");
  db.prepare("INSERT INTO line_chains VALUES (?,?,?,?,?)").run("d2", "me", "kwame", "pending", "2026-06-01T00:00:00.000Z");
}
const run = (env, tz = 0, id = "me") => buildWrapped(env, { id, name: id === "me" ? "Jesse N" : "Ama", username: id === "me" ? "jesse" : "ama", avatar_url: null, created_at: "2026-02-01T00:00:00.000Z" }, { year: 2026, tz, now: NOW });

test("year bounds follow the caller's time zone (getTimezoneOffset sign)", () => {
  assert.deepEqual(yearRange(2026, 0), { start: "2026-01-01T00:00:00.000Z", end: "2027-01-01T00:00:00.000Z" });
  assert.equal(yearRange(2026, 300).start, "2026-01-01T05:00:00.000Z"); // New York, UTC-5
  assert.equal(yearRange(2026, -60).start, "2025-12-31T23:00:00.000Z");
});
test("query: year defaults to now, rejects the future and junk, clamps tz", () => {
  const now = new Date("2026-12-15T00:00:00Z");
  assert.deepEqual(parseWrappedQuery(new URLSearchParams(""), now), { year: 2026, tz: 0 });
  assert.deepEqual(parseWrappedQuery(new URLSearchParams("year=2025&tz=300"), now), { year: 2025, tz: 300 });
  assert.ok(parseWrappedQuery(new URLSearchParams("year=2027"), now).error);
  assert.ok(parseWrappedQuery(new URLSearchParams("year=abc"), now).error);
  assert.ok(parseWrappedQuery(new URLSearchParams("year=1999"), now).error);
  assert.equal(parseWrappedQuery(new URLSearchParams("tz=99999"), now).tz, 840);
  assert.equal(parseWrappedQuery(new URLSearchParams("tz=x"), now).tz, 0);
});
test("rhythm buckets in local time", () => {
  assert.deepEqual(localParts("2026-06-05T23:30:00.000Z", 300), { month: 5, dow: 5, hour: 18, date: "2026-06-05" });
  assert.deepEqual(localParts("2026-06-05T01:30:00.000Z", 300), { month: 5, dow: 4, hour: 20, date: "2026-06-04" });
  const r = rhythmOf(["2026-03-01T00:00:00Z", "2026-03-01T01:00:00Z", "2026-03-02T21:00:00Z", "2026-07-04T21:00:00Z", "nope"], 0);
  assert.equal(r.total, 4); assert.equal(r.topMonth, 2); assert.equal(r.topHour, 21); assert.deepEqual(r.busiestDay, { date: "2026-03-01", count: 2 });
  assert.equal(rhythmOf([], 0).topMonth, null);
});
test("people rank by total, then seals given", () => {
  assert.deepEqual(rankPeople(["a", "a", "b"], ["b", "c", "c", "c"], 2).map((p) => p.id + p.total), ["c3", "a2"]);
  assert.equal(rankPeople([], []).length, 0);
});

test("Wrapped counts only my own year and respects privacy", async () => {
  const { db, env } = makeDb(); seed(db);
  const w = await run(env);
  assert.equal(w.hasData, true);
  assert.equal(w.lines.count, 4, "m1, m2, m3, mfo (not last year, not the system tap-in root)");
  assert.equal(w.lines.photos, 1);
  assert.equal(w.lines.loves, 3, "loves received in 2026 on my lines");
  assert.equal(w.lines.perMonth[2], 1); assert.equal(w.lines.perMonth[8], 2);
  // top line: m3 (2 ama + 1 kwame seals, not my own add-on), NOT the followers-only line even though it has 6 seals
  assert.equal(w.topLine.id, "m3"); assert.equal(w.topLine.seals, 3); assert.equal(w.topLine.loves, 2);
  // seals given: a1 x2, k1, followed followers-only pfol = 4. Not: private (not followed), expired, deleted root, last year, tap-in system post
  assert.equal(w.seals.given, 4);
  // seals received: 3 on m3 + 1 on m1 + 6 on mfo (own followers-only line still counts), not my own add-on
  assert.equal(w.seals.received, 10);
  assert.deepEqual(w.people.map((x) => [x.username, x.given, x.received]), [["ama", 2, 9], ["kwame", 2, 1]]);
  // chains: sealed into a1, k1, pfol (member row on a1 is the same chain) + 1 accepted direct chain
  assert.equal(w.chains.shared, 3); assert.equal(w.chains.direct, 1); assert.equal(w.chains.joined, 4); assert.equal(w.chains.biggestPeople, 2);
  // tap ins: this year only, mine only; title from my event or the activity log
  assert.equal(w.tapIns.count, 2);
  assert.deepEqual(w.tapIns.events.map((e) => [e.id, e.title, e.startIso]), [["feed-9", "Jazz at the Lab", null], ["ue1", "Rooftop night", "2026-08-01T22:00:00.000Z"]]);
  // spots: my cart only, names merged case-insensitively, blanks skipped
  assert.deepEqual(w.spots.map((s) => [s.name, s.count]), [["Tatte Bakery", 2], ["Pizza Nova", 1]]);
  assert.deepEqual(w.followers, { gained: 2, total: 3 });
  assert.equal(w.rhythm.total, 15, "12 own posts + 2 tap ins + 1 love given"); assert.equal(w.rhythm.topMonth, 4, "May is the busiest month");
  // nothing private leaks anywhere in the payload
  const out = JSON.stringify(w);
  for (const secret of ["PRIVATE-FOLLOWERS-ONLY", "EXPIRED-LINE", "followers only SECRET-OWN", "Ama Only Cafe", "Private Pat", "last year", "kwame followers line"]) assert.ok(!out.includes(secret), secret);
});
test("someone else's Wrapped never includes my numbers", async () => {
  const { db, env } = makeDb(); seed(db);
  const w = await run(env, 0, "ama");
  assert.equal(w.lines.count, 2, "a1 and the expired pexp (still hers)");
  assert.equal(w.spots.length, 1); assert.equal(w.spots[0].name, "Ama Only Cafe");
  assert.ok(!JSON.stringify(w).includes("Tatte"));
});
test("an empty account has no data, and a missing members table does not break chains", async () => {
  const { db, env } = makeDb({ members: false });
  db.prepare("INSERT INTO users VALUES ('me','Jesse N','jesse',NULL,'2026-02-01T00:00:00.000Z')").run();
  const empty = await run(env);
  assert.equal(empty.hasData, false); assert.equal(empty.topLine, null); assert.deepEqual(empty.people, []); assert.equal(empty.rhythm.topMonth, null);
  const m = makeDb({ members: false }); seed2(m.db);
  const w = await run(m.env); assert.equal(w.chains.shared, 1);
  function seed2(d) {
    d.prepare("INSERT INTO users VALUES ('me','Jesse N','jesse',NULL,'2026-02-01'),('ama','Ama','ama',NULL,'2026-02-01')").run();
    d.prepare("INSERT INTO line_posts (id,user_id,scope,body,created_at,world,parent_id,root_id) VALUES ('a1','ama','all','hi','2026-05-01T00:00:00.000Z','all',NULL,NULL),('s1','me','all','yo','2026-05-02T00:00:00.000Z','all','a1','a1')").run();
  }
});
test("time zone moves a late-night line into the right month", async () => {
  const { db, env } = makeDb();
  db.prepare("INSERT INTO users VALUES ('me','Jesse N','jesse',NULL,'2026-02-01')").run();
  db.prepare("INSERT INTO line_posts (id,user_id,scope,body,created_at,world) VALUES ('x','me','all','new years','2027-01-01T03:00:00.000Z','all'),('y','me','all','in','2026-12-31T20:00:00.000Z','all')").run();
  const ny = await run(env, 300); // New York: Jan 1 03:00Z is still Dec 31 22:00 local
  assert.equal(ny.lines.count, 2); assert.equal(ny.lines.perMonth[11], 2);
  assert.equal((await run(env, 0)).lines.count, 1);
});

test("release gate: closed before 2026-12-29T00:00Z, open from then, closed after the window", () => {
  assert.equal(wrappedOpen({}, Date.UTC(2026, 11, 15, 12)), false);
  assert.equal(wrappedOpen({}, Date.UTC(2026, 11, 28, 23, 59, 59)), false);
  assert.equal(wrappedOpen({}, WRAPPED_OPENS_AT), true);
  assert.equal(wrappedOpen({}, Date.UTC(2027, 0, 20)), true);
  assert.equal(wrappedOpen({}, WRAPPED_CLOSES_AT), false);
  assert.equal(wrappedOpen(undefined, Date.UTC(2026, 11, 15)), false);
});
test("release gate overrides: always, never, or an ISO open time", () => {
  const now = Date.UTC(2026, 11, 15, 12);
  assert.equal(wrappedOpen({ WRAPPED_OPEN: "always" }, now), true);
  assert.equal(wrappedOpen({ WRAPPED_OPEN: "never" }, Date.UTC(2027, 0, 1)), false);
  assert.equal(wrappedOpen({ WRAPPED_OPEN: "2026-12-10T00:00:00Z" }, now), true);
  assert.equal(wrappedOpen({ WRAPPED_OPEN: "2026-12-20T00:00:00Z" }, now), false);
  assert.equal(wrappedOpen({ WRAPPED_OPEN: "garbage" }, now), false); // an unreadable value falls back to the normal dates
});
