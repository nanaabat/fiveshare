import test from "node:test";
import assert from "node:assert/strict";
import { WORLD_MODES, JOB_CHIPS, REGION_CHIPS, isWorld, worldPath, scoreStatus, showScore, freshnessLabel, postedAgo, regionOfLine } from "./line-worlds";

test("pill bar: Jesse's five worlds first (Business before Explore), every pill unique and wired to something", () => {
  const ids = WORLD_MODES.map(([id]) => id);
  assert.deepEqual(ids, ["sports", "sport-trending", "gossip", "business", "explore", "trending", "pills"]);
  assert.deepEqual(WORLD_MODES.map(([, l]) => l), ["Sports", "Sport trending", "Entertainment gossip", "Business", "Explore", "Trending", "Pills"]);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.ok(isWorld(id) ? worldPath(id) === "/api/line/worlds/feed?world=" + id : worldPath(id) === null);
});

test("score status: final / live / start time in ET; no score before the game starts", () => {
  assert.equal(scoreStatus({ state: "post", detail: "Final/SO", startsAt: null }), "final/so");
  assert.equal(scoreStatus({ state: "in", detail: "Q3 4:12", startsAt: null }), "live · q3 4:12");
  assert.equal(scoreStatus({ state: "pre", detail: "", startsAt: "2026-12-17T23:30:00Z" }, new Date("2026-12-17T15:00:00Z")), "6:30 pm");
  assert.equal(showScore({ state: "pre" }, { score: 0 }), false);
  assert.equal(showScore({ state: "post" }, { score: 0 }), true);
});

test("freshness says live vs verified snapshot", () => {
  assert.equal(freshnessLabel({ live: true, fetchedAt: "2026-12-17T09:18:00Z" }), "updated 4:18 am et");
  assert.equal(freshnessLabel({ live: false, fetchedAt: "2026-12-17T09:18:00Z" }), "verified dec 17, 4:18 am et");
});

test("business chips cover Jesse's four fields; explore chips cover every campus region", () => {
  assert.deepEqual(JOB_CHIPS.map(([id]) => id), ["all", "design", "architecture", "engineering", "fashion"]);
  assert.deepEqual(REGION_CHIPS.map(([id]) => id), ["all", "world", "us", "uk", "europe", "asia", "africa", "australia", "canada"]);
  assert.equal(regionOfLine({ region: "africa", tag: "college" }), "africa");
  assert.equal(regionOfLine({ region: null, tag: "world" }), "world");
  assert.equal(regionOfLine({ region: null, tag: "college" }), "us");
});

test("posted-ago reads the board's own date", () => {
  const now = Date.parse("2026-12-17T12:00:00Z");
  assert.equal(postedAgo("2026-12-17T08:00:00Z", now), "today");
  assert.equal(postedAgo("2026-12-14T08:00:00Z", now), "3d");
  assert.equal(postedAgo("2026-11-26T08:00:00Z", now), "3w");
  assert.equal(postedAgo(null, now), "");
});
