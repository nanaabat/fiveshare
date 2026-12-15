import test from "node:test";
import assert from "node:assert/strict";
import { chainState, spotsLeft, countLabel, createBody, defaultChainName, cleanChainName, tidyTitle } from "./line-groupchain";

const base = { status: "open" as const, isMember: false, count: 3, limit: 8, privacy: "public" as const, invited: false };
test("state", () => {
  assert.equal(chainState(base), "open");
  assert.equal(chainState({ ...base, isMember: true }), "joined");
  assert.equal(chainState({ ...base, isMember: true, count: 8 }), "joined");
  assert.equal(chainState({ ...base, count: 8 }), "full");
  assert.equal(chainState({ ...base, status: "closed" }), "closed");
  assert.equal(chainState({ ...base, privacy: "invite" }), "invite");
  assert.equal(chainState({ ...base, privacy: "invite", invited: true }), "open");
  assert.equal(chainState({ ...base, privacy: "invite", invited: true, count: 8 }), "full");
});
test("labels", () => {
  assert.equal(spotsLeft(base), 5);
  assert.equal(spotsLeft({ count: 9, limit: 8 }), 0);
  assert.equal(countLabel(base), "3/8 joined");
});
test("create body", () => {
  const b = createBody({ eventId: "e1", name: "  hi   there ", privacy: "followers", limit: 5, invite: ["@Kofi", "kofi", "ama"] });
  assert.equal(b.limit, 8); assert.equal(b.name, "hi there"); assert.deepEqual(b.invite, ["kofi", "ama"]);
  assert.equal(createBody({ eventId: "e1", name: "", privacy: "public", limit: 4, invite: ["a", "b", "c", "d", "e"] }).invite.length, 3);
  assert.equal(createBody({ eventId: "e1", name: "", privacy: "public", limit: 4, invite: [] }).name, "going together");
});
test("default name is lowercase, short and ends on a whole word", () => {
  assert.equal(defaultChainName("Afrofuture: A 3-step Dezemba at Future Club"), "going to afrofuture a 3-step");
  assert.equal(defaultChainName("Knicks vs Spurs"), "going to knicks vs spurs");
  assert.equal(defaultChainName(""), "going together");
  assert.ok(defaultChainName("x".repeat(200)).length <= 60);
  assert.equal(cleanChainName("a".repeat(100)).length, 60);
  assert.equal(tidyTitle("virginia-northwestern at yankee stadium."), "virginia-northwestern at yankee stadium");
});
