import test from "node:test";
import assert from "node:assert/strict";
import { chainState, spotsLeft, countLabel, createBody, defaultChainName, cleanChainName, tidyTitle, canApprove, mutualsLabel, chatMode, requestsLabel, CHAIN_LIMITS, CHAIN_NAME_MAX } from "./line-groupchain";

const base = { status: "open" as const, isMember: false, isCreator: false, count: 3, limit: 8, privacy: "public" as const, invited: false, myRequest: "none" as const };
test("state: no auto join, everything is a request", () => {
  assert.equal(chainState(base), "open");
  assert.equal(chainState({ ...base, myRequest: "requested" }), "requested");
  assert.equal(chainState({ ...base, isMember: true }), "joined");
  assert.equal(chainState({ ...base, isMember: true, count: 8 }), "joined");
  assert.equal(chainState({ ...base, isCreator: true, isMember: true }), "creator");
  assert.equal(chainState({ ...base, count: 8 }), "full");
  assert.equal(chainState({ ...base, status: "closed" }), "closed");
  assert.equal(chainState({ ...base, privacy: "invite" }), "invite");
  assert.equal(chainState({ ...base, privacy: "invite", invited: true }), "open");
  assert.equal(chainState({ ...base, privacy: "invite", invited: true, count: 8 }), "full");
});
test("declined and removed people can never re-request", () => {
  assert.equal(chainState({ ...base, myRequest: "declined" }), "barred");
  assert.equal(chainState({ ...base, myRequest: "removed" }), "barred");
  assert.equal(chainState({ ...base, myRequest: "declined", count: 8 }), "barred");
});
test("limits are 4, 8, 12, 24 only", () => {
  assert.deepEqual([...CHAIN_LIMITS], [4, 8, 12, 24]);
  assert.equal(createBody({ eventId: "e", name: "", privacy: "public", limit: 0, invite: [] }).limit, 8);
  assert.equal(createBody({ eventId: "e", name: "", privacy: "public", limit: 99, invite: [] }).limit, 8);
});
test("approvals stop at the limit", () => {
  assert.equal(canApprove({ count: 7, limit: 8, status: "open" }), true);
  assert.equal(canApprove({ count: 8, limit: 8, status: "open" }), false);
  assert.equal(canApprove({ count: 2, limit: 8, status: "closed" }), false);
});
test("labels", () => {
  assert.equal(spotsLeft(base), 5);
  assert.equal(spotsLeft({ count: 9, limit: 8 }), 0);
  assert.equal(countLabel(base), "3/8 joined");
  assert.equal(requestsLabel(1), "1 request"); assert.equal(requestsLabel(3), "3 requests");
  assert.equal(mutualsLabel(["kofi", "ama"]), "2 mutuals: kofi, ama");
  assert.equal(mutualsLabel(["kofi"]), "1 mutual: kofi");
  assert.equal(mutualsLabel([]), "no mutuals");
  assert.equal(mutualsLabel(["a", "b", "c", "d", "e"]), "5 mutuals: a, b, c +2");
});
test("chat is hidden until approved and read-only at event end + 3h", () => {
  const end = Date.parse("2026-12-20T03:00:00Z");
  assert.equal(chatMode({ isMember: false, isCreator: false }, end, end), "hidden");
  assert.equal(chatMode({ isMember: true, isCreator: false }, end, end + 2.9 * 3600e3), "open");
  assert.equal(chatMode({ isMember: true, isCreator: false }, end, end + 3.1 * 3600e3), "read-only");
  assert.equal(chatMode({ isMember: false, isCreator: true }, end, end + 5 * 3600e3), "read-only");
  assert.equal(chatMode({ isMember: true, isCreator: false }, null, end), "open");
});
test("create body", () => {
  const b = createBody({ eventId: "e1", name: "  hi   there ", privacy: "followers", limit: 5, invite: ["@Kofi", "kofi", "ama"] });
  assert.equal(b.limit, 8); assert.equal(b.name, "hi there"); assert.deepEqual(b.invite, ["kofi", "ama"]);
  assert.equal(createBody({ eventId: "e1", name: "", privacy: "public", limit: 4, invite: ["a", "b", "c", "d", "e"] }).invite.length, 3);
  assert.equal(createBody({ eventId: "e1", name: "", privacy: "public", limit: 4, invite: [] }).name, "going together");
});
test("default name is lowercase, short and ends on a whole phrase", () => {
  assert.equal(defaultChainName("A 3-step Dezemba at Future Club"), "going to a 3-step dezemba at future club");
  assert.equal(defaultChainName("Afrofuture: A 3-step Dezemba at Future Club"), "going to afrofuture a 3-step dezemba at future club");
  assert.equal(defaultChainName("Knicks vs Spurs"), "going to knicks vs spurs");
  assert.equal(defaultChainName(""), "going together");
  assert.equal(defaultChainName("", ""), "going together");
  assert.ok(defaultChainName("x".repeat(200)).length <= CHAIN_NAME_MAX);
  assert.equal(cleanChainName("a".repeat(100)).length, 60);
  assert.equal(tidyTitle("virginia-northwestern at yankee stadium."), "virginia-northwestern at yankee stadium");
});
test("default name: trailing punctuation and dangling words never end the name", () => {
  assert.equal(defaultChainName("Rooftop party!!!"), "going to rooftop party");
  assert.equal(defaultChainName("Rooftop party at"), "going to rooftop party");
  assert.equal(defaultChainName("Night market & "), "going to night market");
  assert.equal(defaultChainName("Open mic - "), "going to open mic");
  assert.equal(defaultChainName("at the"), "going together");
  assert.equal(defaultChainName("Dinner for two in the"), "going to dinner for two");
});
test("default name: too long cuts at a word, drops dangling words, adds an ellipsis only mid-phrase", () => {
  const long = "Afrofuture: a 3-step dezemba at future club with the whole crew and friends from everywhere";
  const n = defaultChainName(long);
  assert.ok(n.length <= CHAIN_NAME_MAX, n);
  assert.ok(n.endsWith("…"), n);
  assert.ok(!/\b(at|to|the|a|of|in|on|for|and|with)…$/.test(n), n);
  assert.equal(n, "going to afrofuture a 3-step dezemba at future club…");
  // cut would land right after "with": it is dropped too
  assert.equal(defaultChainName("Afrofuture a 3-step dezemba at future club with friends and family"), "going to afrofuture a 3-step dezemba at future club…");
  // one very long word is hard cut
  const w = defaultChainName("x".repeat(200));
  assert.ok(w.length <= CHAIN_NAME_MAX && w.endsWith("…"));
});
test("default name falls back to the post text: first line, no links", () => {
  assert.equal(defaultChainName("", "Pull up to the rooftop Friday\nhttps://x.co/abc"), "going to pull up to the rooftop friday");
  assert.equal(defaultChainName("", "https://x.co/abc"), "going together");
  assert.equal(defaultChainName("Real title", "other text"), "going to real title");
});
