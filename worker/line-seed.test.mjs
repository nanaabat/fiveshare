import assert from "node:assert/strict";
import test from "node:test";
import { seedLines, seedThread, seedById, isSeedId } from "./line-seed.mjs";
import { curateLadder, isSourcePost } from "./line-curate.mjs";
import { cleanAttach, attachCard, youtubeId } from "./line-attach.mjs";
import { validateSeed } from "../scripts/seed-line.mjs";
import seedCfg from "../config/line-seed.json" with { type: "json" };
import sources from "../config/line-sources.json" with { type: "json" };
import stats from "../config/line-ig-stats.json" with { type: "json" };

const NOW = Date.parse("2026-12-14T20:00:00.000Z");

test("seed config is valid: one-sentence captions, sources, images, real links", () => {
  assert.deepEqual(validateSeed(seedCfg, sources, { now: NOW }), []);
});

test("seeded posts are marked, credited, linked and expire on their own", () => {
  const lines = seedLines({ now: NOW });
  assert.ok(lines.length >= 6);
  for (const l of lines.filter((x) => !x.featured)) { // featured Ladder posts are covered by line-featured.test.mjs
    assert.equal(l.seeded, true);
    assert.ok(isSeedId(l.id));
    assert.match(l.permalink, /^https?:\/\//);
    assert.match(l.image_url || l.imageUrl || '/line/seed/text.jpg', /^\/(line\/seed|line\/dine|media\/fs\/h|line\/run)\/.+\.jpg$/);
    if (l.card) assert.ok(l.card.sourceUrl && l.card.imageCredit, l.id); // text posts from the Dine pool carry no card
    assert.equal(isSourcePost(l), true);
  }
  const at = Date.parse("2027-03-01T00:00:00.000Z");
  const later = seedLines({ now: at });
  assert.equal(later.filter((l) => l.expiresAt && Date.parse(l.expiresAt) <= at).length, 0); // long-running pool events may still be on; nothing past its end is served
});

test("a takedown or claim hides a seed by post or by source", () => {
  const all = seedLines({ now: NOW });
  const one = all[0];
  assert.equal(seedLines({ now: NOW, hidden: new Set([one.id]) }).some((l) => l.id === one.id), false);
  assert.equal(seedLines({ now: NOW, hidden: new Set(["src:" + one.username]) }).some((l) => l.username === one.username), false);
  assert.equal(seedById(one.id, { now: NOW, hidden: new Set([one.id]) }), null);
});

test("each seed's details thread under it as the author's add-ons", () => {
  const root = seedLines({ now: NOW })[0];
  const thread = seedThread(root.id, { now: NOW });
  assert.equal(thread.length, root.addons);
  assert.ok(thread.every((t) => t.isAddon && t.rootId === root.id && t.userId === root.userId));
});

test("seeded games, pop-ups and trailers outrank campus recitals", () => {
  const seeds = seedLines({ now: NOW });
  const recital = { id: "r1", userId: "src-bu", body: "Student Recital\nDec 15 at 7:00 pm", school: "bu", world: "bu", eventId: "bu-9", createdAt: "2026-12-14T19:00:00.000Z", image_url: "https://fiveshare.pages.dev/media/fs/h/x.jpg" };
  const { kept } = curateLadder([recital, ...seeds]);
  const top = kept.slice(0, 4).map((k) => k.line.id);
  assert.equal(top.includes("r1"), false);
  assert.ok(kept.findIndex((k) => k.line.id === "r1") > 3);
});

test("a real person's plain Line is never hidden for lacking a date, a link, or the East Coast", () => {
  const mine = { id: "u1", userId: "8b3f-user", body: "first snow in la, miss the quad", school: "local", world: "all", createdAt: "2026-12-14T19:00:00.000Z" };
  const { kept, hidden } = curateLadder([mine]);
  assert.equal(hidden.length, 0);
  assert.equal(kept[0].line.id, "u1");
  const school = { ...mine, id: "s1", userId: "src-bu" };
  assert.equal(curateLadder([school]).hidden.length, 1);
});

test("attachments: real links only, and they turn into the same buttons", () => {
  assert.equal(cleanAttach(null), null);
  assert.equal(cleanAttach({ kind: "restaurant", title: "x" }), undefined);
  assert.equal(cleanAttach({ kind: "nope", title: "dinner" }), undefined);
  const r = cleanAttach({ kind: "restaurant", title: "ci siamo", place: "seaport", reserveUrl: "https://www.opentable.com/r/ci-siamo-boston" });
  assert.deepEqual(attachCard("p1", r).actions, ["join", "reserve"]);
  const g = cleanAttach({ kind: "game", title: "knicks vs spurs", videoUrl: "https://youtu.be/7xCtdPHci7M", startsAt: "2026-12-25T17:00:00Z" });
  assert.equal(g.video.id, "7xCtdPHci7M");
  assert.deepEqual(attachCard("p2", g).actions, ["tapin", "watch"]);
  assert.equal(cleanAttach({ kind: "game", title: "x game", videoUrl: "javascript:alert(1)" }), undefined);
  assert.equal(youtubeId("https://www.youtube.com/watch?v=DT_0VPfvDko&t=3"), "DT_0VPfvDko");
});

test("Instagram numbers on a seed are the recorded real ones, and missing ones stay null", () => {
  for (const [code, p] of Object.entries(stats.posts)) { assert.match(p.sourceUrl, /^https:\/\/www\.instagram\.com\/p\//, code); assert.match(p.fetchedAt, /^\d{4}-\d\d-\d\d$/); }
  for (const [h, a] of Object.entries(stats.accounts)) { assert.match(a.sourceUrl, /^https:\/\/www\.instagram\.com\//, h); assert.ok(a.followers > 0 && a.followersLabel); }
  const lines = seedLines({ now: NOW });
  const knicks = lines.find((l) => l.id === "seed-knicks-spurs-xmas");
  assert.equal(knicks.card.ig.postLikes, stats.posts.DgyzaSPkV3S.likes);
  assert.equal(knicks.card.ig.postComments, 92);
  const landbar = lines.find((l) => l.id === "seed-landbar-tanaka-open");
  assert.equal(landbar.card.ig.postLikes, null);
  // AfroFuture (Accra) is an out-of-town festival, removed from the Ladder on Dec 18.
  assert.equal(lines.find((l) => l.id === "seed-featured-afrofuture-dezemba"), undefined);
});
