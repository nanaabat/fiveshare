import { test } from "node:test";
import assert from "node:assert/strict";
import { shareLineUrl, shareProfileUrl } from "./share-urls";

test("Line share links use the clean /l/ path", () => {
  assert.equal(shareLineUrl("https://five.omanano.com", "abc_123", "jesse"), "https://five.omanano.com/l/abc_123?from=jesse");
  assert.equal(shareLineUrl("https://five.omanano.com/", "src-duke-f6e3a7ada7d4be", null), "https://five.omanano.com/l/src-duke-f6e3a7ada7d4be");
  assert.equal(shareLineUrl("https://five.omanano.com", "x", "@ama"), "https://five.omanano.com/l/x?from=ama");
});
test("profile share links use /@handle", () => {
  assert.equal(shareProfileUrl("https://five.omanano.com", "UMass"), "https://five.omanano.com/@umass");
  assert.equal(shareProfileUrl("https://five.omanano.com", "@jesse.n"), "https://five.omanano.com/@jesse.n");
});
