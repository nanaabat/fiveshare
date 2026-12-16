import test from "node:test";
import assert from "node:assert/strict";
import { pageOf, pageParams, mixWithSeed, PAGE_MAX } from "./line-page.mjs";
import { lineRuleProblem } from "./line-dine.mjs";
import { mediaCaptionOk, LINE_LIMITS } from "./line-rules.mjs";
import pool from "../config/line-pool.json" with { type: "json" };

const items = (n, pinned = 0) => Array.from({ length: n }, (_, i) => ({ line: { id: "p" + i, ...(i < pinned ? { featured: 100 + i } : {}) } }));
const walk = (list, seed, limit = 20) => { const ids = []; let cursor = 0, pages = 0; for (;;) { const r = pageOf(list, { cursor, limit, seed }); ids.push(...r.page.map((x) => x.line.id)); pages += 1; if (r.nextCursor == null) break; cursor = r.nextCursor; } return { ids, pages }; };

test("pages of 20 cover the whole ladder once, no repeats across pages", () => {
  const list = items(1134, 3);
  for (const seed of [0, 7, 123456789]) {
    const { ids, pages } = walk(list, seed);
    assert.equal(pages, Math.ceil(1134 / 20));
    assert.equal(ids.length, 1134);
    assert.equal(new Set(ids).size, 1134);
  }
});

test("duplicate ids in the ranked list are served once", () => {
  const list = [...items(30), ...items(30), { line: { id: "" } }, null];
  const { ids } = walk(list, 42);
  assert.equal(ids.length, 30);
  assert.equal(new Set(ids).size, 30);
  assert.equal(pageOf(list, { cursor: 0, limit: 20 }).total, 30);
});

test("same seed = same order (page 2 continues page 1); new seed = new mix; pinned stay first", () => {
  const list = items(200, 28);
  const a = walk(list, 99).ids, b = walk(list, 99).ids, c = walk(list, 100).ids;
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.deepEqual(a.slice(0, 3), ["p0", "p1", "p2"]);
  assert.deepEqual(c.slice(0, 3), ["p0", "p1", "p2"]);
  assert.notDeepEqual(a.slice(0, 20), c.slice(0, 20), "a refresh changes the first screen below the top 3");
  for (const ids of [a, c]) assert.deepEqual(new Set(ids.slice(0, 28)), new Set(list.slice(0, 28).map((x) => x.line.id)), "pinned posts stay above the rest");
  // shuffles stay inside windows of 12, so ranking quality holds
  const mixed = mixWithSeed(items(48), 5).map((x) => Number(x.line.id.slice(1)));
  mixed.forEach((v, i) => assert.equal(Math.floor(v / 12), Math.floor(i / 12)));
  assert.deepEqual(mixWithSeed(list, 0), list);
});

test("last page has nextCursor null; cursor past the end is empty", () => {
  const list = items(45);
  assert.equal(pageOf(list, { cursor: 40, limit: 20 }).page.length, 5);
  assert.equal(pageOf(list, { cursor: 40, limit: 20 }).nextCursor, null);
  assert.equal(pageOf(list, { cursor: 20, limit: 20 }).nextCursor, 40);
  assert.equal(pageOf(list, { cursor: 500, limit: 20 }).page.length, 0);
});

test("query params are clamped", () => {
  const q = (s) => pageParams(new URLSearchParams(s));
  assert.deepEqual(q("limit=20&cursor=40&seed=9"), { limit: 20, cursor: 40, seed: 9 });
  assert.equal(q("limit=5000").limit, PAGE_MAX);
  assert.equal(q("").limit, 40);
  assert.equal(q("cursor=-3").cursor, 0);
  assert.equal(q("cursor=abc").cursor, 0);
  assert.equal(q("seed=-12").seed, 12);
});

test("Line rules: photo/video caption is one sentence of 42 characters or fewer; text posts 280", () => {
  assert.equal(LINE_LIMITS.text, 280);
  assert.ok(mediaCaptionOk("a 3-step dezemba at future club."));
  assert.ok(!mediaCaptionOk("x".repeat(43)));
  assert.ok(!mediaCaptionOk("one sentence. then another."));
  assert.equal(lineRuleProblem({ imageUrl: "/a.jpg", caption: "y".repeat(42), thread: [] }), null);
  assert.match(lineRuleProblem({ imageUrl: "/a.jpg", caption: "y".repeat(43), thread: [] }), /42/);
  assert.equal(lineRuleProblem({ caption: "t".repeat(280), thread: [] }), null);
  assert.match(lineRuleProblem({ caption: "t".repeat(281), thread: [] }), /280/);
  assert.match(lineRuleProblem({ caption: "ok", thread: ["l".repeat(281)] }), /280/);
  assert.match(lineRuleProblem({ caption: "read the thread", thread: [] }), /thread/);
});

test("the Dine pool: 1,000+ posts, unique ids, every post within Line's limits", () => {
  const posts = pool.posts;
  assert.ok(posts.length >= 1000, "pool has " + posts.length);
  assert.equal(new Set(posts.map((p) => p.id)).size, posts.length);
  for (const p of posts) {
    assert.equal(lineRuleProblem(p), null, p.id);
    const media = Boolean(p.imageUrl || p.video);
    if (media) assert.ok(p.caption.length <= 42, p.id + " caption " + p.caption.length);
    else assert.ok(p.caption.length <= 280, p.id);
    for (const l of p.thread || []) assert.ok(l.length <= 280, p.id + " line");
  }
});
