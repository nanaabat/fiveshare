import test from "node:test";
import assert from "node:assert/strict";
import { WORLD_MODES, isWorld, worldPath, scoreStatus, showScore, freshnessLabel } from "./line-worlds";

test("pill bar: Jesse's four worlds first, every pill unique and wired to something", () => {
  const ids = WORLD_MODES.map(([id]) => id);
  assert.deepEqual(ids.slice(0, 4), ["sports", "sport-trending", "gossip", "explore"]);
  assert.deepEqual(WORLD_MODES.map(([, l]) => l).slice(0, 4), ["Sports", "Sport trending", "Entertainment gossip", "Explore"]);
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
