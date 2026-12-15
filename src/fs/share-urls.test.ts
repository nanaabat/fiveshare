import { test } from "node:test";
import assert from "node:assert/strict";
import { shareLineUrl, shareProfileUrl, sharePlaceUrl } from "./share-urls";

test("Line share links use the clean /l/ path", () => {
  assert.equal(shareLineUrl("https://five.omanano.com", "abc_123", "jesse"), "https://five.omanano.com/l/abc_123?from=jesse");
  assert.equal(shareLineUrl("https://five.omanano.com/", "src-duke-f6e3a7ada7d4be", null), "https://five.omanano.com/l/src-duke-f6e3a7ada7d4be");
  assert.equal(shareLineUrl("https://five.omanano.com", "x", "@ama"), "https://five.omanano.com/l/x?from=ama");
});
test("profile share links use /@handle", () => {
  assert.equal(shareProfileUrl("https://five.omanano.com", "UMass"), "https://five.omanano.com/@umass");
  assert.equal(shareProfileUrl("https://five.omanano.com", "@jesse.n"), "https://five.omanano.com/@jesse.n");
});

test("profile links can say who invited you; a spot link carries what it needs", () => {
  assert.equal(shareProfileUrl("https://five.omanano.com", "UMass", "Jesse"), "https://five.omanano.com/@umass?from=jesse");
  assert.equal(shareProfileUrl("https://five.omanano.com", "jesse", "@jesse"), "https://five.omanano.com/@jesse");
  const u = new URL(sharePlaceUrl("https://five.omanano.com", { name: "Clover Food Lab", lat: 42.37, lon: -71.11, type: "cafe", address: "7 Holyoke St" }, "ama"));
  assert.equal(u.pathname, "/");
  assert.equal(u.searchParams.get("place"), "Clover Food Lab");
  assert.equal(u.searchParams.get("ll"), "42.37000,-71.11000");
  assert.equal(u.searchParams.get("from"), "ama");
});
