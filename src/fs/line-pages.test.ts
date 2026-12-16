import test from "node:test";
import assert from "node:assert/strict";
import { ladderUrl, mergePage, newSeed, pullDistance, LADDER_PAGE, PULL_TRIGGER, PULL_MAX } from "./line-pages";

test("ladder url carries cursor, seed and about 20 a page", () => {
  assert.equal(LADDER_PAGE, 20);
  assert.equal(ladderUrl({ seed: 5 }), "/api/line?scope=all&limit=20&cursor=0&seed=5");
  assert.equal(ladderUrl({ cursor: 40, seed: 5, following: true }), "/api/line?scope=all&limit=20&cursor=40&seed=5&tip=following");
});

test("mergePage appends only posts not already shown", () => {
  const a = [{ id: "1" }, { id: "2" }];
  const b = mergePage(a, [{ id: "2" }, { id: "3" }, { id: "3" }, { id: "4" }]);
  assert.deepEqual(b.map((x) => x.id), ["1", "2", "3", "4"]);
  assert.equal(mergePage(a, [{ id: "1" }]), a);
  assert.deepEqual(mergePage([], [{ id: "x" }, { id: "x" }]).map((x) => x.id), ["x"]);
});

test("seeds are never 0 and change per refresh", () => {
  assert.ok(newSeed(() => 0) >= 1);
  assert.ok(newSeed(() => 0.999999999) < 2 ** 31);
  assert.notEqual(newSeed(() => 0.1), newSeed(() => 0.2));
});

test("pull is damped and capped; a real pull arms the refresh", () => {
  assert.equal(pullDistance(-20), 0);
  assert.ok(pullDistance(40) < 40);
  assert.ok(pullDistance(160) >= PULL_TRIGGER);
  assert.ok(pullDistance(100) < PULL_TRIGGER);
  assert.equal(pullDistance(5000), PULL_MAX);
});
