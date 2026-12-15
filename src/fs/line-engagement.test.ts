import test from "node:test";
import assert from "node:assert/strict";
import { engagementKind, rowFor, visibleActions, tapIdOf, ENGAGEMENT_ACTIONS, hintLabels, hintKey } from "./line-engagement";

const now = Date.parse("2026-12-15T12:00:00Z");
const card = (o: Record<string, unknown>) => ({ kind: "event", actions: ["tapin"], startsAt: "2026-12-20T17:00:00Z", endsAt: "2026-12-21T03:00:00Z", ...o });

test("kinds", () => {
  assert.equal(engagementKind({ card: card({}), imageUrl: "x" }, now), "event");
  assert.equal(engagementKind({ eventId: "duke-1", imageUrl: "x" }, now), "event");
  assert.equal(engagementKind({ card: card({ startsAt: "2026-12-06T17:00:00Z", endsAt: "2026-12-07T03:00:00Z", video: {} }), imageUrl: "x" }, now), "recap");
  assert.equal(engagementKind({ card: card({ kind: "restaurant", actions: ["join", "reserve"], endsAt: null }), imageUrl: "x" }, now), "outing");
  assert.equal(engagementKind({ card: card({ kind: "movie", actions: ["together"] }), imageUrl: "x" }, now), "outing");
  assert.equal(engagementKind({ card: { kind: "video", actions: [], video: {} }, imageUrl: "x" }, now), "video");
  assert.equal(engagementKind({ card: { kind: "photos", actions: [] }, imageUrl: "x" }, now), "photo");
  assert.equal(engagementKind({ imageUrl: "x" }, now), "photo");
  assert.equal(engagementKind({}, now), "text");
});

test("rows end with lines and never say thread", () => {
  for (const k of ["event", "recap", "outing", "video", "photo", "text"] as const) {
    const r = rowFor(k, card({ actions: ["tapin", "watch"] }));
    assert.ok(r.rail.includes("lines"), k);
    assert.ok(!JSON.stringify(r).includes("thread"));
  }
  assert.deepEqual(rowFor("event", card({ actions: ["tapin", "watch"] })).plan, ["tapin", "going", "watch"]);
  assert.deepEqual(rowFor("outing", card({ actions: ["join"] })).plan, ["join"]);
  assert.deepEqual(rowFor("outing", card({ actions: ["join", "reserve"] })).plan, ["join", "reserve"]);
});

test("unwired actions are hidden outside preview", () => {
  assert.deepEqual(visibleActions(["was", "next"], false), []);
  assert.deepEqual(visibleActions(["was", "next"], true), ["was", "next"]);
  assert.equal(ENGAGEMENT_ACTIONS.tapin.wiring, "wired");
  assert.deepEqual(visibleActions(["tapin", "going"], false), ["tapin", "going"]);
});

test("tap id", () => {
  assert.equal(tapIdOf({ card: { tapinId: "ed:x" }, eventId: "y" }), "ed:x");
  assert.equal(tapIdOf({ eventId: "duke-1" }), "duke-1");
  assert.equal(tapIdOf({}), null);
});

test("hints name every icon in the row, in order, and hide unwired ones", () => {
  assert.deepEqual(hintLabels("event", card({ actions: ["tapin"] })), ["tap in", "who's going", "bring a friend", "save", "lines"]);
  assert.deepEqual(hintLabels("recap", card({}), false), ["love", "bring a friend next time", "lines"]);
  assert.deepEqual(hintLabels("recap", card({}), true), ["love", "i was there", "next one", "bring a friend next time", "lines"]);
  assert.deepEqual(hintLabels("text"), ["love", "reply", "invite", "lines"]);
  assert.deepEqual(hintLabels("photo"), ["love", "omg", "reply", "repost", "send to a friend", "lines"]);
  assert.equal(hintKey("event"), "fs_eng_hint_event");
  for (const k of ["event", "recap", "outing", "video", "photo", "text"] as const) assert.ok(!hintLabels(k, card({ actions: ["tapin", "join", "reserve"] }), true).join(" ").includes("thread"));
});
