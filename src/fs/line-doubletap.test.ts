import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { nextTap, doubleTapTurnsOn, isInteractiveTarget, DOUBLE_TAP_MS } from "./line-doubletap";

test("two quick taps close together are a double tap", () => {
  const a = nextTap(null, { t: 1000, x: 100, y: 200 });
  assert.equal(a.double, false);
  assert.equal(nextTap(a.keep, { t: 1000 + DOUBLE_TAP_MS - 20, x: 106, y: 204 }).double, true);
});

test("slow or far-apart taps are two single taps", () => {
  assert.equal(nextTap({ t: 1000, x: 100, y: 200 }, { t: 1000 + DOUBLE_TAP_MS + 50, x: 100, y: 200 }).double, false);
  assert.equal(nextTap({ t: 1000, x: 100, y: 200 }, { t: 1100, x: 200, y: 200 }).double, false);
});

test("a double tap only turns OMG on, never off", () => {
  assert.equal(doubleTapTurnsOn(false), true);
  assert.equal(doubleTapTurnsOn(true), false);
});

test("buttons, links and the rail are ignored", () => {
  assert.equal(isInteractiveTarget({ closest: (s) => (s.includes("button") ? {} : null) }), true);
  assert.equal(isInteractiveTarget({ closest: () => null }), false);
  assert.equal(isInteractiveTarget(null), false);
});

test("the Ladder card wires double tap to the existing OMG toggle", () => {
  const s = readFileSync(new URL("./nana-line.tsx", import.meta.url), "utf8");
  assert.match(s, /onPointerUp=\{onCardTap\}/);
  assert.match(s, /if \(doubleTapTurnsOn\(eng\.omgByMe\)\) void toggle\("omg"\)/);
});

test("the video hero (role=button for sound) counts as media, but its sound pill button does not", () => {
  const hero = { hasAttribute: (n: string) => n === "data-line-vid" };
  const pill = { hasAttribute: () => false };
  assert.equal(isInteractiveTarget({ closest: () => hero }), false);
  assert.equal(isInteractiveTarget({ closest: () => pill }), true);
});
