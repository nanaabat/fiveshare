import assert from "node:assert/strict";
import test from "node:test";
import { attachSourceAvatars, avatarProviders, resetAvatarCache, xImageUrl } from "./line-avatars.mjs";
import { sourceFor } from "./line-sources.mjs";

const line = {
  id: "1",
  school: "harvard",
  world: "harvard",
  body: "Oh Yoko!",
  image_url: "https://fiveshare.pages.dev/media/fs/h/event.jpg",
  avatar_url: "https://fiveshare.pages.dev/media/ig/harvard.jpg",
};

test("both networks stay off without env vars and the current avatar stays", async () => {
  resetAvatarCache();
  let calls = 0;
  const out = await attachSourceAvatars([line], {}, { fetch: async () => { calls += 1; return { ok: false }; } });
  assert.deepEqual(avatarProviders({}), { ig: false, x: false });
  assert.equal(avatarProviders({ IG_ACCESS_TOKEN: "x" }).ig, false);
  assert.equal(avatarProviders({ X_BEARER_TOKEN: "x" }).x, true);
  assert.equal(calls, 0);
  assert.equal(out[0].avatar_url.includes("harvard.jpg"), true);
  assert.equal(out[0].image_url.includes("event.jpg"), true);
  assert.equal(out[0].source.type, "school");
});

test("Instagram profile_picture_url wins and the event image stays", async () => {
  resetAvatarCache();
  const env = { IG_ACCESS_TOKEN: "token", IG_BUSINESS_ACCOUNT_ID: "1789", X_BEARER_TOKEN: "x" };
  let calls = 0;
  const fetch = async (url) => {
    calls += 1;
    assert.equal(decodeURIComponent(url).includes("profile_picture_url"), true);
    assert.equal(url.includes("api.x.com"), false);
    return { ok: true, json: async () => ({ business_discovery: { username: "harvard", profile_picture_url: "https://cdn.example.com/harvard.jpg" } }) };
  };
  const out = await attachSourceAvatars([{ ...line }], env, { fetch, now: 1_000 });
  assert.equal(out[0].avatar_url, "https://cdn.example.com/harvard.jpg");
  assert.equal(out[0].avatarPermalink, "https://www.instagram.com/harvard/");
  assert.equal(out[0].avatarFrom, "instagram");
  assert.equal(out[0].image_url.includes("event.jpg"), true);
  await attachSourceAvatars([{ ...line }], env, { fetch, now: 2_000 });
  assert.equal(calls, 1);
});

test("X is next, and _normal becomes _400x400", async () => {
  resetAvatarCache();
  assert.equal(xImageUrl("https://pbs.twimg.com/profile_images/1/a_normal.jpg"), "https://pbs.twimg.com/profile_images/1/a_400x400.jpg");
  const env = { IG_ACCESS_TOKEN: "token", IG_BUSINESS_ACCOUNT_ID: "1789", X_BEARER_TOKEN: "bearer-secret" };
  const fetch = async (url, init) => {
    if (url.includes("graph.facebook.com")) return { ok: true, json: async () => ({ business_discovery: { username: "harvard" } }) };
    assert.equal(url.includes("api.x.com/2/users/by/username/Harvard"), true);
    assert.equal(url.includes("user.fields=profile_image_url"), true);
    assert.equal(url.includes("bearer-secret"), false);
    assert.equal(init.headers.Authorization, "Bearer bearer-secret");
    return { ok: true, json: async () => ({ data: { profile_image_url: "https://pbs.twimg.com/profile_images/9/h_normal.jpg" } }) };
  };
  const out = await attachSourceAvatars([{ ...line }], env, { fetch, now: 8_000 });
  assert.equal(out[0].avatar_url, "https://pbs.twimg.com/profile_images/9/h_400x400.jpg");
  assert.equal(out[0].avatarPermalink, "https://x.com/Harvard");
  assert.equal(out[0].avatarFrom, "x");
  assert.equal(out[0].image_url.includes("event.jpg"), true);
});

test("no picture from either network clears the avatar for the black silhouette", async () => {
  resetAvatarCache();
  const env = { X_BEARER_TOKEN: "bearer" };
  const fetch = async () => ({ ok: true, json: async () => ({ data: {} }) });
  const out = await attachSourceAvatars([{ ...line, school: "nike", world: "nike" }], env, { fetch, now: 12_000 });
  assert.equal(out[0].avatar_url, null);
  assert.equal(out[0].source.type, "company");
  assert.equal(out[0].source.name, "nike");
  assert.equal(out[0].image_url.includes("event.jpg"), true);
});

test("sources cover companies and creators, and unsafe handles are dropped", () => {
  assert.equal(sourceFor({ school: "rhode" }).type, "company");
  assert.equal(sourceFor({ username: "turkson" }).type, "student/creator");
  assert.equal(sourceFor({ world: "dc-city" }).type, "venue");
  assert.equal(sourceFor({ school: "harvard" }).ig, "harvard");
  assert.equal(sourceFor({ school: "not-a-source" }), null);
  assert.equal(sourceFor({ school: "bu" }).x, "BU_Tweets");
});
