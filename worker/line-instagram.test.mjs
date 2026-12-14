import assert from "node:assert/strict";
import test from "node:test";
import { attachInstagramImages, handleFor, igEnabled, pickMedia, resetIgCache, safeHandle } from "./line-instagram.mjs";

const photo = "https://cdn.example.com/scene.jpg";
const line = { id: "1", school: "harvard", world: "harvard", body: "Duke vs. Campbell (Men's Basketball)\nCameron Indoor", image_url: "https://fiveshare.pages.dev/media/fs/h/old.jpg" };

test("feature is off without env vars", async () => {
  resetIgCache();
  let calls = 0;
  const out = await attachInstagramImages([line], {}, { fetch: async () => { calls += 1; return { ok: false }; } });
  assert.equal(igEnabled({}), false);
  assert.equal(igEnabled({ IG_ACCESS_TOKEN: "x" }), false);
  assert.equal(calls, 0);
  assert.equal(out[0].image_url.includes("old.jpg"), true);
  assert.equal(out[0].imagePermalink, undefined);
});

test("a matching caption replaces the image and keeps the permalink", async () => {
  resetIgCache();
  const env = { IG_ACCESS_TOKEN: "token", IG_BUSINESS_ACCOUNT_ID: "1789" };
  let calls = 0;
  const fetch = async (url) => {
    calls += 1;
    assert.equal(decodeURIComponent(url).includes("business_discovery.username(harvard)"), true);
    assert.equal(url.includes("access_token=token"), true);
    return {
      ok: true,
      json: async () => ({
        business_discovery: {
          media: {
            data: [
              { caption: "lunch on the yard", media_type: "IMAGE", media_url: "https://cdn.example.com/lunch.jpg", permalink: "https://www.instagram.com/p/abc/" },
              { caption: "Cameron Indoor Duke basketball", media_type: "IMAGE", media_url: photo, permalink: "https://www.instagram.com/p/hoops/" },
              { caption: "Duke basketball flyer", media_type: "IMAGE", media_url: "https://cdn.example.com/game-flyer.jpg", permalink: "https://www.instagram.com/p/flyer/" },
            ],
          },
        },
      }),
    };
  };
  const row = { ...line, curation: { category: "sports", score: 1, reason: "college sports" } };
  const out = await attachInstagramImages([row], env, { fetch, now: 1_000 });
  assert.equal(out[0].image_url, photo);
  assert.equal(out[0].imagePermalink, "https://www.instagram.com/p/hoops/");
  assert.match(out[0].curation.reason, /instagram photo from @harvard/);
  const again = await attachInstagramImages([{ ...line }], env, { fetch, now: 2_000 });
  assert.equal(again[0].imagePermalink, "https://www.instagram.com/p/hoops/");
  assert.equal(calls, 1);
});

test("no caption overlap keeps the existing image", () => {
  const pick = pickMedia([
    { caption: "sunset", media_type: "IMAGE", media_url: photo, permalink: "https://www.instagram.com/p/sun/" },
  ], line);
  assert.equal(pick, null);
});

test("handles are taken from the map and rejected when unsafe", () => {
  assert.equal(handleFor({ school: "bu" }), "bostonu");
  assert.equal(handleFor({ school: "not-a-school" }), null);
  assert.equal(safeHandle("dukeuniversity"), "dukeuniversity");
  assert.equal(safeHandle("bad handle"), null);
  assert.equal(safeHandle("inject){"), null);
});
