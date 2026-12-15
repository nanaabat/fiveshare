import assert from "node:assert/strict";
import test from "node:test";
import { seedLines, seedThread } from "./line-seed.mjs";
import { curateLadder } from "./line-curate.mjs";
import { mediaCaptionOk, LINE_LIMITS } from "./line-rules.mjs";
import ladder from "../config/line-ladder.json" with { type: "json" };
import featured from "../config/line-featured.json" with { type: "json" };
import sources from "../config/line-sources.json" with { type: "json" };
import { sourceById } from "./line-sources.mjs";

const NOW = Date.parse("2026-12-14T20:00:00.000Z");

test("the Ladder is exactly the curated list, in order, above the ranked feed", () => {
  const lines = seedLines({ now: NOW });
  assert.deepEqual(lines.map((l) => l.id).sort(), ladder.order.slice().sort());
  const { kept } = curateLadder(lines, { viewer: null, rank: true });
  assert.deepEqual(kept.map((k) => k.line.id), ladder.order);
});

test("every Ladder post: media caption one sentence and 42 characters or fewer, lines 280 or fewer, a known source, no raw Instagram link", () => {
  for (const l of seedLines({ now: NOW })) {
    assert.ok(mediaCaptionOk(l.body) && l.body.length <= LINE_LIMITS.media, l.id + ": " + l.body + " (" + l.body.length + ")");
    assert.ok(sourceById(l.card && l.userId.replace(/^src-/, "")), l.id + " source");
    if (featured.posts.some((p) => p.id === l.id)) assert.ok(!/instagram\.com/i.test(JSON.stringify([l.permalink, l.card.sourceUrl, l.card.igPosts])), l.id + " has an instagram link");
    for (const t of seedThread(l.id, { now: NOW })) assert.ok(t.body.length <= LINE_LIMITS.text, t.id);
  }
  for (const p of featured.posts) assert.ok(!/thread/i.test(p.caption + p.thread.join(" ")), p.id);
  assert.equal(sources.sources.filter((s) => s.id === "afrofuture" || s.id === "dettyrave").length, 0, "those sources come from config/line-event-sources.json");
});

test("only dated events carry a window; example posts carry no link or removal text", () => {
  const byId = Object.fromEntries(seedLines({ now: NOW }).map((l) => [l.id, l]));
  assert.equal(byId["seed-featured-afrofuture-dezemba"].card.place, "Future Club, 1 Shiashie, Accra");
  assert.equal(byId["seed-featured-rhode-holidays"].expiresAt, null);
  assert.equal(byId["seed-featured-rhode-holidays"].permalink, null);
  assert.equal(byId["seed-featured-afrofuture-dezemba"].addons, 3);
});
