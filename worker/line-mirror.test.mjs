import assert from "node:assert/strict";
import test from "node:test";
import { curateLadder } from "./line-curate.mjs";
import { buildClaim, buildOutreachClaim, buildTakedown } from "./line-claims.mjs";
import { attachEmbeds, mediaToLine, mirrorPosts, resetMirrorCache, sanitizeEmbed } from "./line-mirror.mjs";
import { sourceById } from "./line-sources.mjs";

const celeb = sourceById("aliciakeys");
const sip = sourceById("818");
const photo = { id: "1", caption: "in the studio tonight", media_type: "IMAGE", media_url: "https://cdn.example.com/scene.jpg", permalink: "https://www.instagram.com/p/abc/", timestamp: "2026-12-14T12:00:00.000Z" };

test("celebrity and unclaimed sources are in the registry", () => {
  assert.equal(celeb.type, "celebrity");
  assert.equal(celeb.claimed, false);
  assert.equal(celeb.mirror, true);
  assert.equal(sourceById("rhode").officialDomain, "rhodeskin.com");
  assert.equal(sourceById("dukehoops").feed, "sports");
  assert.equal(sourceById("harvard").profile, false);
});

test("a celebrity photo stays, a text-only post and an 818 post do not", () => {
  const keptPhoto = mediaToLine(celeb, photo);
  const text = mediaToLine(celeb, { ...photo, id: "2", media_url: null, permalink: "https://www.instagram.com/p/text/" });
  const drink = mediaToLine(sip, { ...photo, id: "3", caption: "new bottle", permalink: "https://www.instagram.com/p/sip/" });
  const { kept, hidden } = curateLadder([keptPhoto, text, drink]);
  assert.equal(kept.some((k) => k.line.id === keptPhoto.id && k.curation.category === "celebrity"), true);
  assert.equal(hidden.some((h) => h.id === text.id), true);
  assert.equal(hidden.some((h) => h.id === drink.id && h.category === "restricted"), true);
});

test("mirror stays empty without Instagram env vars", async () => {
  resetMirrorCache();
  let calls = 0;
  const lines = await mirrorPosts({}, { fetch: async () => { calls += 1; return { ok: false }; } });
  assert.equal(lines.length, 0);
  assert.equal(calls, 0);
});

test("discovery uses Business Discovery and oEmbed, and the CDN image is not returned", async () => {
  resetMirrorCache();
  const env = { IG_ACCESS_TOKEN: "token", IG_BUSINESS_ACCOUNT_ID: "1789" };
  const fetch = async (url) => {
    const decoded = decodeURIComponent(url);
    if (decoded.includes("instagram_oembed")) {
      assert.equal(decoded.includes("https://www.instagram.com/p/abc/"), true);
      return { ok: true, json: async () => ({ html: "<blockquote class=\"instagram-media\" data-instgrm-permalink=\"https://www.instagram.com/p/abc/\">post</blockquote><script>bad()</script>" }) };
    }
    assert.equal(decoded.includes("business_discovery.username(aliciakeys)"), true);
    assert.equal(decoded.includes("media.limit(6)"), true);
    return { ok: true, json: async () => ({ business_discovery: { media: { data: [photo] } } }) };
  };
  const lines = await mirrorPosts(env, { fetch, now: 5_000, sources: [celeb] });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].permalink, "https://www.instagram.com/p/abc/");
  const shown = await attachEmbeds(lines, env, { fetch, now: 5_000 });
  assert.equal(shown[0].image_url, null);
  assert.equal(sanitizeEmbed(shown[0].embedHtml).includes("<script"), false);
  assert.match(shown[0].embedHtml, /instagram-media/);
});

test("claim checks the official domain and a takedown needs a note", () => {
  const rhode = sourceById("rhode");
  assert.equal(buildClaim(rhode, { email: "fan@gmail.com", method: "domain" }).error.includes("rhodeskin.com"), true);
  const ok = buildClaim(rhode, { email: "press@rhodeskin.com", method: "domain" }, { id: "c1", now: "2026-12-14T00:00:00.000Z" });
  assert.equal(ok.row.status, "pending");
  assert.equal(ok.row.method, "domain");
  const dm = buildClaim(rhode, { email: "me@example.com", method: "dm" }, { id: "c2", code: "five-abc" });
  assert.equal(dm.row.code, "five-abc");
  assert.equal(buildTakedown(rhode, { email: "legal@rhode.com", note: "no" }).error.includes("briefly"), true);
  assert.equal(buildTakedown(rhode, { email: "legal@rhode.com", note: "Please take this down" }).row.kind, "takedown");
  assert.ok(buildClaim(sourceById("harvard"), { email: "a@harvard.edu", method: "domain" }).error);
  const outreach = buildOutreachClaim(rhode, "owner@rhodeskin.com", { id: "c3" });
  assert.equal(outreach.row.status, "approved");
  assert.equal(outreach.row.method, "outreach");
});
