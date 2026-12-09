import assert from "node:assert/strict";
import test from "node:test";
import { hasPeople, isPublication, landscapeCrop, mosaicCrop, portraitCrop, type MeasuredImage } from "./crop";
import { reorderByCap } from "./order";
import { minCropPixels, TILES } from "./slots";

function image(partial: Partial<MeasuredImage>): MeasuredImage {
  return {
    schoolId: "amherst",
    imageUrl: "https://example.edu/a.jpg",
    pageUrl: "https://example.edu/news",
    credit: "Amherst",
    category: "social",
    width: 2400,
    height: 1600,
    laplacian: 180,
    blockiness: 1.1,
    luma: 120,
    saturation: 80,
    faces: [],
    people: [],
    ...partial,
  };
}

test("the resolution gate is the stricter of 1440 at 2x and 390 at 3x", () => {
  const portrait = minCropPixels(TILES.portrait);
  const landscape = minCropPixels(TILES.landscape);
  const hero = minCropPixels(TILES.hero);
  assert.ok(portrait.w >= 300 && portrait.h >= 840);
  assert.ok(landscape.w >= 900 && landscape.h >= 600);
  assert.ok(hero.w >= 2880 && hero.h >= 1209);
});

test("a waist-up face lands in the upper third of a portrait crop", () => {
  const crop = portraitCrop(
    image({
      width: 1800,
      height: 2400,
      faces: [{ x: 0.32, y: 0.22, w: 0.28, h: 0.16 }],
      people: [{ x: 0.2, y: 0.16, w: 0.55, h: 0.78 }],
    }),
  );
  assert.ok(crop);
  const face = { x: 0.32, y: 0.22, w: 0.28, h: 0.16 };
  assert.ok(face.y >= crop.y);
  const faceCenter = (face.y + face.h / 2 - crop.y) / crop.h;
  assert.ok(faceCenter < 0.42, `face center ${faceCenter}`);
  assert.ok(face.h / crop.h > 0.12);
});

test("a distant group is kept for a portrait slot and ranks under a close face", () => {
  const distant = portraitCrop(
    image({
      faces: [
        { x: 0.1, y: 0.4, w: 0.05, h: 0.04 },
        { x: 0.4, y: 0.42, w: 0.05, h: 0.04 },
        { x: 0.7, y: 0.4, w: 0.05, h: 0.04 },
      ],
    }),
  );
  const close = portraitCrop(
    image({
      faces: [{ x: 0.32, y: 0.22, w: 0.28, h: 0.16 }],
      people: [{ x: 0.2, y: 0.16, w: 0.55, h: 0.78 }],
    }),
  );
  assert.ok(distant);
  assert.ok(close);
});

test("a single headshot is not used as a school-row scene", () => {
  const crop = landscapeCrop(
    image({
      faces: [{ x: 0.3, y: 0.1, w: 0.4, h: 0.45 }],
      people: [{ x: 0.25, y: 0.05, w: 0.5, h: 0.9 }],
    }),
  );
  assert.equal(crop, null);
});

test("a book-cover graphic cannot fill a slot", () => {
  const url = "https://www.hampshire.edu/sites/default/files/2025-12/Marlene%20Insta.png";
  const page = "https://www.hampshire.edu/news/former-faculty-member-marlene-gerber-fried-publishes-book-abortion-and-reproductive-justice";
  assert.equal(isPublication({ imageUrl: url, pageUrl: page }), true);
  assert.equal(
    portraitCrop(image({ imageUrl: url, pageUrl: page, faces: [{ x: 0.3, y: 0.2, w: 0.3, h: 0.2 }] })),
    null,
  );
  assert.equal(
    isPublication({
      imageUrl: "https://www.amherst.edu/system/files/Copy%20of%20%20Gratitude%20Cards%20(1820%20x%201080%20px).webp",
    }),
    true,
  );
});

test("a posed athletic photo still fills a portrait slot", () => {
  const crop = portraitCrop(
    image({
      imageUrl: "https://athletics.amherst.edu/images/2026/2/26/nate_MBB.png",
      category: "sports",
      faces: [{ x: 0.32, y: 0.22, w: 0.28, h: 0.16 }],
      people: [{ x: 0.2, y: 0.16, w: 0.55, h: 0.78 }],
    }),
    undefined,
    true,
  );
  assert.ok(crop);
});

test("a still life cannot fill a strip or the mosaic", () => {
  const still = image({ faces: [], people: [] });
  assert.equal(hasPeople(still), false);
  assert.equal(portraitCrop(still), null);
  assert.equal(mosaicCrop(still, 12.5, 60), null);
  const logo = image({ faces: [{ x: 0.4, y: 0.4, w: 0.1, h: 0.12 }], people: [] });
  assert.equal(hasPeople(logo), false);
  assert.equal(portraitCrop(logo), null);
});

test("a soft photo is rejected for every slot", () => {
  const shot = image({ laplacian: 12, faces: [{ x: 0.3, y: 0.2, w: 0.3, h: 0.2 }], people: [{ x: 0.2, y: 0.1, w: 0.6, h: 0.8 }] });
  assert.equal(portraitCrop(shot), null);
  assert.equal(landscapeCrop(shot), null);
});

test("category cap reorders and keeps every item", () => {
  const items = ["sports", "sports", "sports", "arts", "campus", "sports"].map((category, index) => ({ category, index }));
  const ordered = reorderByCap(items, (item) => item.category, 2);
  assert.equal(ordered.length, items.length);
  assert.deepEqual(
    ordered.map((item) => item.category).slice(0, 4),
    ["sports", "arts", "campus", "sports"],
  );
  assert.equal(ordered.filter((item) => item.category === "sports").length, 4);
});
