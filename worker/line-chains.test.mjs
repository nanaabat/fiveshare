import test from "node:test";
import assert from "node:assert/strict";
import { chainFolder, pairOf, shapeChain, cleanChainText } from "./line-chains.mjs";

test("folders follow nana classifyChainFolder for direct chains", () => {
  assert.equal(chainFolder({ status: "accepted", isCreator: false }), "primary");
  assert.equal(chainFolder({ status: "pending", isCreator: true }), "primary");
  assert.equal(chainFolder({ status: "pending", isCreator: false }), "requests");
  assert.equal(chainFolder({ status: "hidden", isCreator: false }), "requests");
});
test("pairs are order independent", () => { assert.deepEqual(pairOf("b", "a"), ["a", "b"]); assert.deepEqual(pairOf("a", "b"), ["a", "b"]); });
test("shapeChain marks unread only for the peer's newer message", () => {
  const row = { id: "c1", createdBy: "me", status: "accepted", updatedAt: "2026-12-14T00:00:00Z", peerId: "p", peerHandle: "kofi", peerName: "Kofi", peerAvatar: null, lastBody: "yo", lastAt: "2026-12-14T01:00:00Z", lastSenderId: "p", readAt: "2026-12-14T00:30:00Z" };
  const s = shapeChain(row, "me", () => null);
  assert.equal(s.unread, true); assert.equal(s.folder, "primary"); assert.equal(s.peerHandle, "kofi");
  assert.equal(shapeChain({ ...row, lastSenderId: "me" }, "me", () => null).unread, false);
  assert.equal(shapeChain({ ...row, createdBy: "p", status: "pending" }, "me", () => null).folder, "requests");
});
test("cleanChainText trims and strips control chars", () => { assert.equal(cleanChainText("  hi\u0007 there \r\n"), "hi there"); });
