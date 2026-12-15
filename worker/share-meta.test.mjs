import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { BOT_UA, isBot, lineVisibility, lineMeta, profileMeta, genericMeta, shareHtml, lineCard, profileCard, clip, lineTextFit } from "./share-meta.mjs";

const app = "https://five.omanano.com", api = "https://fiveshare-api.aprewaturkson.workers.dev";
const now = new Date("2026-12-14T12:00:00Z");

test("crawlers are recognised, people are not", () => {
  for (const ua of ["facebookexternalhit/1.1 Facebot Twitterbot/1.0", "Twitterbot/1.0", "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)", "WhatsApp/2.23.20.0 A", "LinkedInBot/1.0 (compatible; Mozilla/5.0)", "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)", "TelegramBot (like TwitterBot)"]) assert.ok(isBot(ua), ua);
  for (const ua of ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1", "Mozilla/5.0 (iPhone) Instagram 300.0", ""]) assert.ok(!isBot(ua), ua);
});
test("pages/_worker.js uses the same crawler regex", () => {
  const src = fs.readFileSync(new URL("../pages-edge/_worker.js", import.meta.url), "utf8");
  assert.ok(src.includes("const BOT_UA = " + BOT_UA.toString() + ";"));
});

test("privacy: only public, live Lines get a preview", () => {
  const base = { id: "a", body: "hello", image_url: null, world: "all", expires_at: null, root_id: null };
  assert.equal(lineVisibility(base, null, now), "ok");
  assert.equal(lineVisibility(null, null, now), "missing");
  assert.equal(lineVisibility({ ...base, world: "followers" }, null, now), "followers");
  assert.equal(lineVisibility({ ...base, expires_at: "2026-12-14T11:59:59.000Z" }, null, now), "expired");
  assert.equal(lineVisibility({ ...base, expires_at: "2026-12-15T00:00:00.000Z" }, null, now), "ok");
  assert.equal(lineVisibility({ ...base, root_id: "r" }, { world: "followers" }, now), "followers");
  assert.equal(lineVisibility({ ...base, root_id: "r" }, null, now), "missing");
  assert.equal(lineVisibility({ ...base, root_id: "r" }, { world: "all", expires_at: "2026-12-01T00:00:00Z" }, now), "expired");
  assert.equal(lineVisibility({ ...base, body: "  " }, null, now), "missing");
});

test("a Line with a photo: poster as title, text as description, photo as image", () => {
  const m = lineMeta({ id: "src-duke-1", body: "Duke vs. Campbell (Men's Basketball)\nMen&#39;s Basketball: Campbell at Duke.", image: app + "/media/fs/h/b2.jpg", name: "Duke University", username: null }, { app, api, from: "ama" });
  assert.equal(m.title, "@ama invited you to join the chain on five");
  assert.equal(m.desc, "Duke vs. Campbell (Men's Basketball). Men’s Basketball: Campbell at Duke. — Duke University");
  assert.equal(m.image, app + "/media/fs/h/b2.jpg");
  assert.equal(m.url, app + "/l/src-duke-1?from=ama");
  assert.equal(m.card, "summary_large_image");
});
test("a text-only Line gets the generated card", () => {
  const m = lineMeta({ id: "L1", body: "finals week but make it cozy", image: null, name: "Jesse", username: "jesse" }, { app, api });
  assert.equal(m.title, "Join @jesse’s chain on five", "no ?from=: names the author");
  assert.equal(m.desc, "finals week but make it cozy");
  assert.equal(lineMeta({ id: "L1", body: "x", image: null, name: "Jesse", username: "jesse" }, { app, api, from: "ama" }).title, "@ama invited you to join the chain on five");
  assert.equal(m.image, api + "/og/l/L1.png?v=1");
  assert.deepEqual([m.imageW, m.imageH, m.imageType], [1200, 630, "image/png"]);
});
test("profile: Instagram-style counts and bio", () => {
  const m = profileMeta({ name: "UMass Amherst", username: "umass", bio: "Go Minutemen", avatar: null, followers: 1, following: 0, lines: 12 }, { app, api });
  assert.equal(m.title, "UMass Amherst (@umass) on five");
  assert.equal(m.desc, "1 Follower · 0 Following · 12 Lines – Go Minutemen");
  assert.equal(m.url, app + "/@umass");
  assert.match(m.image, /^https:\/\/fiveshare-api\.aprewaturkson\.workers\.dev\/og\/u\/umass\.png\?v=1\.[a-z0-9]+$/);
  const m2 = profileMeta({ name: "UMass Amherst", username: "umass", bio: "Go Minutemen", avatar: null, followers: 2, following: 0, lines: 12 }, { app, api });
  assert.notEqual(m.image, m2.image, "a count change busts the image cache");
});
test("generic cards carry no content", () => {
  const c = genericMeta(app, "chain");
  assert.equal(c.image, app + "/og.png");
  assert.equal(c.title, "A Chain on five");
  assert.equal(genericMeta(app, "line").image, app + "/og.png");
});
test("HTML has every tag, escaped", () => {
  const m = lineMeta({ id: "L2", body: 'a "quote" <b>& more</b>', image: null, name: "A<B", username: "ab" }, { app, api });
  const html = shareHtml(m, { redirect: app + "/?line=L2" });
  for (const t of ['property="og:title"', 'property="og:description"', 'property="og:image"', 'property="og:image:width" content="1200"', 'property="og:url"', 'name="twitter:card" content="summary_large_image"', 'name="twitter:image"', 'rel="canonical"']) assert.ok(html.includes(t), t);
  assert.ok(html.includes("Join @ab’s chain on five"));
  assert.ok(shareHtml(lineMeta({ id: "L2", body: "hi", image: null, name: "A<B", username: "ab" }, { app, api, from: "x" })).includes("A&lt;B (@ab)"));
  assert.ok(!html.includes("<b>&"));
});
test("text helpers", () => {
  assert.equal(clip("one two three four five", 12), "one two…");
  assert.equal(Array.from(clip("😀".repeat(20), 10)).length, 10);
  assert.ok(lineTextFit("short").size > lineTextFit("x".repeat(200)).size);
});
test("cards are satori trees at 1200x630", () => {
  const a = lineCard({ name: "Jesse", username: "jesse", text: "hi", avatarSrc: null, verified: true, sub: "Dec 14" });
  const b = profileCard({ name: "Jesse", username: "jesse", bio: "", avatarSrc: null, followers: 3, following: 4, lines: 5 });
  for (const el of [a, b]) { assert.equal(el.type, "div"); assert.equal(el.props.style.width, 1200); assert.equal(el.props.style.height, 630); }
});
