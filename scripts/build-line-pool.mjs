#!/usr/bin/env node
/**
 * Build Line's post pool (config/line-pool.json) from Dine's data. Re-run after scripts/sync-line-dine.mjs or when Dine's catalog refreshes.
 *   node scripts/build-line-pool.mjs [--catalog=<feed.json>] [--news=<campus-news.json>] [--media=<dir with h/*.jpg>] [--report=<file>]
 * 1. The new Dine feed (config/line-dine-items.json snapshot) goes first, ranked right under the pinned Ladder.
 * 2. The rest comes from the event catalog Dine draws on (live data/v1/feed.json; /workspace/dine-curation/live-feed.json),
 *    using the Dine builder's go-out rules, relaxed only as far as needed for a deep pool: every post keeps a real title, photo, source and date.
 * Fails if the pool has fewer than 1,000 posts or any post breaks a Line rule.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dineItemPosts, dinePostsFrom, lineRuleProblem } from "../worker/line-dine.mjs";
import { seedIndex } from "../worker/line-seed.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith("--" + k + "=")); return a ? a.slice(k.length + 3) : d; };
const bundle = "/workspace/five-line-ship-deploy/pages-chainname";
const catalogFile = arg("catalog", fs.existsSync(path.join(root, "public/data/v1/feed.json")) ? path.join(root, "public/data/v1/feed.json") : "/workspace/dine-curation/live-feed.json");
const newsFile = arg("news", fs.existsSync(path.join(root, "public/data/v1/campus-news.json")) ? path.join(root, "public/data/v1/campus-news.json") : bundle + "/data/v1/campus-news.json");
const mediaDir = arg("media", fs.existsSync(path.join(root, "public/media/fs/h")) ? path.join(root, "public/media/fs/h") : bundle + "/media/fs/h");
const MIN = Number(arg("min", "1000"));
const now = Date.now();

const snap = JSON.parse(fs.readFileSync(path.join(root, "config/line-dine-items.json"), "utf8"));
const feed = JSON.parse(fs.readFileSync(catalogFile, "utf8"));
const news = fs.existsSync(newsFile) ? JSON.parse(fs.readFileSync(newsFile, "utf8")) : null;
const photos = new Set(fs.readdirSync(mediaDir).filter((f) => f.endsWith(".jpg") && fs.statSync(path.join(mediaDir, f)).size > 2000).map((f) => f.slice(0, -4)));

const existing = seedIndex();
const top = dineItemPosts(snap, { now, existing });
top.posts.forEach((p, i) => { p.featured = 100 + i; });
const poolCfg = { enabled: true, windowDays: 90, widenDays: 90, minUpcoming: 0, recapDays: 4, newsDays: 14, maxRunDays: 3,
  caps: { events: 100000, recaps: 200, specials: 200, news: 200, perSchool: 1e9, perCity: 1e9, games: 1e9, lines: 1, newsPerSource: 3 },
  publishers: JSON.parse(fs.readFileSync(path.join(root, "config/line-dine.json"), "utf8")).publishers || {}, avatars: JSON.parse(fs.readFileSync(path.join(root, "config/line-dine.json"), "utf8")).avatars || {} };
const cat = dinePostsFrom(feed, news, { now, config: poolCfg, pool: true, photoReuse: Number(arg("photo-reuse", "3")), imageExists: (h) => photos.has(h),
  existing: [...existing, ...top.posts.map((p) => ({ id: p.id, title: p.cardExtra.title, url: p.sourceUrl }))] });

const prune = (o) => { if (Array.isArray(o)) return o.map(prune); if (!o || typeof o !== "object") return o; const x = {}; for (const [k, v] of Object.entries(o)) { if (v === null || v === false || (Array.isArray(v) && !v.length && k !== "actions" && k !== "thread")) continue; x[k] = prune(v); } return x; };
const slim = (p) => { const q = prune(p); if (q.cardExtra) delete q.cardExtra.event; if (q.author) { delete q.author.type; delete q.author.claimed; delete q.author.adult; } return q; };
const posts = [...top.posts, ...cat.posts].map(slim);
const bad = posts.map((p) => [p.id, lineRuleProblem(p)]).filter((x) => x[1]);
const kinds = {}, sources = {};
for (const p of posts) { const k = p.dine.as || p.dine.mode || (p.textOnly ? "text" : "photo"); kinds[k] = (kinds[k] || 0) + 1; const s = p.dine.from === "dine-d" ? "new Dine feed (items.json)" : p.dine.from === "news" ? "campus news" : (feed.schools.find((x) => x.id === p.dine.school)?.city ? "city calendars" : "school calendars"); sources[s] = (sources[s] || 0) + 1; }
const dropped = {};
for (const s of [...top.skipped, ...cat.skipped]) { const k = s.reason.replace(/the Line card \S+/, "an existing Line card").replace(/\d+/g, "N"); dropped[k] = (dropped[k] || 0) + 1; }
const doc = { builtAt: new Date(now).toISOString(), from: { dine: snap.from, catalog: { file: catalogFile, generatedAt: feed.generatedAt, events: feed.events.length }, news: news ? { generatedAt: news.generatedAt, items: news.items.length } : null },
  counts: { total: posts.length, kinds, sources, dropped: top.skipped.length + cat.skipped.length }, posts };
fs.writeFileSync(path.join(root, "config/line-pool.json"), JSON.stringify(doc) + "\n");
const report = arg("report", null);
if (report) fs.writeFileSync(report, JSON.stringify({ counts: doc.counts, dropped, skipped: [...top.skipped, ...cat.skipped] }, null, 1));
console.log("pool " + posts.length + " posts · " + JSON.stringify(kinds) + " · " + JSON.stringify(sources));
console.log("dropped " + doc.counts.dropped + ": " + JSON.stringify(Object.entries(dropped).sort((a, b) => b[1] - a[1])));
console.log("top (new Dine feed): " + top.posts.map((p) => p.caption).join(" · "));
console.log("bytes " + fs.statSync(path.join(root, "config/line-pool.json")).size);
if (bad.length) { console.error("rule problems", bad.slice(0, 5)); process.exit(1); }
if (posts.length < MIN) { console.error("pool under " + MIN); process.exit(1); }
