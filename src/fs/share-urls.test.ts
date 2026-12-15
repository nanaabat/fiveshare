import { test } from "node:test";
import assert from "node:assert/strict";
import { shareLineUrl, shareProfileUrl } from "./share-urls";

test("Line share links use the clean /l/ path", () => {
  assert.equal(shareLineUrl("https://fiveshare.pages.dev", "abc_123", "jesse"), "https://fiveshare.pages.dev/l/abc_123?from=jesse");
  assert.equal(shareLineUrl("https://fiveshare.pages.dev/", "src-duke-f6e3a7ada7d4be", null), "https://fiveshare.pages.dev/l/src-duke-f6e3a7ada7d4be");
  assert.equal(shareLineUrl("https://fiveshare.pages.dev", "x", "@ama"), "https://fiveshare.pages.dev/l/x?from=ama");
});
test("profile share links use /@handle", () => {
  assert.equal(shareProfileUrl("https://fiveshare.pages.dev", "UMass"), "https://fiveshare.pages.dev/@umass");
  assert.equal(shareProfileUrl("https://fiveshare.pages.dev", "@jesse.n"), "https://fiveshare.pages.dev/@jesse.n");
});
