import { test } from "node:test";
import assert from "node:assert/strict";
import { inviteGate, chainRootOf } from "./line-invite.mjs";

const now = new Date("2026-12-15T12:00:00Z");
const pub = { id: "a", user_id: "au", world: "all", body: "hi", image_url: null, expires_at: null, root_id: null };
const follows = (set) => (id) => set.has(id);

test("a public, live Line is open to anyone, signed in or not", () => {
  assert.equal(inviteGate(pub, null, null, follows(new Set()), now), "ok");
  assert.equal(inviteGate(pub, null, "u1", follows(new Set()), now), "ok");
});
test("missing, deleted, expired and empty Lines show nothing", () => {
  assert.equal(inviteGate(null, null, "u1", follows(new Set()), now), "missing");
  assert.equal(inviteGate({ ...pub, expires_at: "2026-12-15T11:00:00Z" }, null, "u1", follows(new Set()), now), "expired");
  assert.equal(inviteGate({ ...pub, body: " " }, null, "u1", follows(new Set()), now), "missing");
});
test("followers-only Lines: strangers and signed-out people are turned away; the author and followers get in", () => {
  const fo = { ...pub, world: "followers" };
  assert.notEqual(inviteGate(fo, null, null, follows(new Set()), now), "ok");
  assert.notEqual(inviteGate(fo, null, "stranger", follows(new Set()), now), "ok");
  assert.equal(inviteGate(fo, null, "au", follows(new Set()), now), "ok");
  assert.equal(inviteGate(fo, null, "fan", follows(new Set(["au"])), now), "ok");
});
test("a reply is only as open as its root, and the chain root is the root", () => {
  const reply = { ...pub, id: "r", root_id: "a" };
  assert.equal(inviteGate(reply, { ...pub, world: "followers" }, "stranger", follows(new Set()), now), "followers");
  assert.equal(inviteGate(reply, { ...pub, expires_at: "2026-12-01T00:00:00Z" }, "u1", follows(new Set()), now), "expired");
  assert.equal(inviteGate(reply, null, "u1", follows(new Set()), now), "missing");
  assert.equal(chainRootOf(reply), "a");
  assert.equal(chainRootOf(pub), "a");
});
