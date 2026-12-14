import assert from "node:assert/strict";
import test from "node:test";
import { attachInstagramAvatars, handleFor, igEnabled, resetIgCache, safeHandle } from "./line-instagram.mjs";

const line = {
  id: "1",
  school: "harvard",
  world: "harvard",
  body: "Oh Yoko!",
  image_url: "https://fiveshare.pages.dev/media/fs/h/event.jpg",
  avatar_url: "https://fiveshare.pages.dev/media/ig/harvard.jpg",
};

test("feature is off without env vars and the current avatar stays", async () => {
  resetIgCache();
  let calls = 0;
  const out = await attachInstagramAvatars([line], {}, { fetch: async () => { calls += 1; return { ok: false }; } });
  assert.equal(igEnabled({}), false);
  assert.equal(igEnabled({ IG_ACCESS_TOKEN: "x" }), false);
  assert.equal(calls, 0);
  assert.equal(out[0].avatar_url.includes("harvard.jpg"), true);
  assert.equal(out[0].image_url.includes("event.jpg"), true);
  assert.equal(out[0].avatarPermalink, undefined);
});

test("profile_picture_url replaces the avatar only, and the event image stays", async () => {
  resetIgCache();
  const env = { IG_ACCESS_TOKEN: "token", IG_BUSINESS_ACCOUNT_ID: "1789" };
  let calls = 0;
  const fetch = async (url) => {
    calls += 1;
    const decoded = decodeURIComponent(url);
    assert.equal(decoded.includes("business_discovery.username(harvard)"), true);
    assert.equal(decoded.includes("profile_picture_url"), true);
    assert.equal(decoded.includes("media.limit"), false);
    return {
      ok: true,
      json: async () => ({
        business_discovery: {
          username: "harvard",
          profile_picture_url: "https://cdn.example.com/harvard-profile.jpg",
        },
      }),
    };
  };
  const out = await attachInstagramAvatars([{ ...line }], env, { fetch, now: 1_000 });
  assert.equal(out[0].avatar_url, "https://cdn.example.com/harvard-profile.jpg");
  assert.equal(out[0].avatarPermalink, "https://www.instagram.com/harvard/");
  assert.equal(out[0].image_url.includes("event.jpg"), true);
  const again = await attachInstagramAvatars([{ ...line, image_url: "https://fiveshare.pages.dev/media/fs/h/event.jpg" }], env, { fetch, now: 2_000 });
  assert.equal(again[0].avatar_url, "https://cdn.example.com/harvard-profile.jpg");
  assert.equal(again[0].image_url.includes("event.jpg"), true);
  assert.equal(calls, 1);
});

test("a missing profile picture keeps the current avatar", async () => {
  resetIgCache();
  const env = { IG_ACCESS_TOKEN: "token", IG_BUSINESS_ACCOUNT_ID: "1789" };
  const fetch = async () => ({ ok: true, json: async () => ({ business_discovery: { username: "harvard" } }) });
  const out = await attachInstagramAvatars([{ ...line }], env, { fetch, now: 5_000 });
  assert.equal(out[0].avatar_url.includes("harvard.jpg"), true);
  assert.equal(out[0].avatarPermalink, undefined);
  assert.equal(out[0].image_url.includes("event.jpg"), true);
});

test("handles are taken from the map and rejected when unsafe", () => {
  assert.equal(handleFor({ school: "bu" }), "bostonu");
  assert.equal(handleFor({ school: "not-a-school" }), null);
  assert.equal(safeHandle("dukeuniversity"), "dukeuniversity");
  assert.equal(safeHandle("bad handle"), null);
  assert.equal(safeHandle("inject){"), null);
});
