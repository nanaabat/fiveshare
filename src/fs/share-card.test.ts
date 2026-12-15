import { test } from "node:test";
import assert from "node:assert/strict";
import { pickTiles, variantsFor, bgsFor, kickerOf, mainImage, type ShareTarget } from "./share-card";

const page = (items: { imageUrl: string | null; label: string }[]): ShareTarget => ({ kind: "page", url: "https://five.omanano.com/?tab=line", title: "Line", tagline: "t", kicker: "see the line on five", items });

test("a page collage leads with photos, then text tiles, and never more than four", () => {
  const got = pickTiles([{ imageUrl: null, label: "a" }, { imageUrl: "x1", label: "b" }, { imageUrl: null, label: "c" }, { imageUrl: "x2", label: "d" }, { imageUrl: "x3", label: "e" }]);
  assert.deepEqual(got.map((i) => i.label), ["b", "d", "e", "a"]);
});
test("page cards offer Page and Story, and the soft photo background only when a tile has a photo", () => {
  assert.deepEqual(variantsFor(page([])), ["page", "story"]);
  assert.deepEqual(bgsFor(page([{ imageUrl: null, label: "a" }])), ["white", "black", "orange"]);
  const withPhoto = page([{ imageUrl: null, label: "a" }, { imageUrl: "https://x/y.jpg", label: "b" }]);
  assert.equal(mainImage(withPhoto), "https://x/y.jpg");
  assert.equal(bgsFor(withPhoto).includes("photo"), true);
  assert.equal(kickerOf(withPhoto), "see the line on five");
});
test("events and spots with a photo keep it as the main image so the card can lead with it", () => {
  const ev: ShareTarget = { kind: "event", url: "u", title: "t", when: "w", where: "v", imageUrl: "https://x/e.jpg" };
  assert.equal(mainImage(ev), "https://x/e.jpg");
  assert.deepEqual(variantsFor(ev), ["event", "story"]);
});
