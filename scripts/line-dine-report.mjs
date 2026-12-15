#!/usr/bin/env node
/**
 * What Dine's data turns into on Line, without starting anything.
 *   node scripts/line-dine-report.mjs [dir with data/v1/feed.json] [--json]
 * dir defaults to public/ (where scripts/bake-feed.ts writes feed.json). Exits 1 if a post breaks a Line rule.
 */
import fs from "node:fs";
import path from "node:path";
import { dinePostsFrom, lineRuleProblem } from "../worker/line-dine.mjs";
import { seedIndex } from "../worker/line-seed.mjs";

const args = process.argv.slice(2);
const dir = args.find((a) => !a.startsWith("--")) || "public";
const read = (f) => { const p = path.join(dir, "data/v1", f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : null; };
const feed = read("feed.json");
if (!feed) { console.error("no " + path.join(dir, "data/v1/feed.json")); process.exit(1); }
const nowArg = args.find((a) => a.startsWith("--now="));
const now = nowArg ? Date.parse(nowArg.slice(6)) : Date.now();
const r = dinePostsFrom(feed, read("campus-news.json"), { now, existing: seedIndex() });
const bad = r.posts.map((p) => [p.id, lineRuleProblem(p)]).filter((x) => x[1]);
if (args.includes("--json")) { console.log(JSON.stringify(r, null, 2)); }
else {
  console.log("feed generatedAt " + feed.generatedAt + " · " + feed.events.length + " Dine events");
  console.log("Line posts: " + r.posts.length + " " + JSON.stringify(r.counts));
  for (const p of r.posts) console.log(" ", p.dine.mode || p.kind, "|", p.author.name, "|", p.caption, p.thread.length ? "(+" + p.thread.length + " line" + (p.thread.length > 1 ? "s" : "") + ")" : "");
  const why = new Map();
  for (const s of r.skipped) { const k = s.reason.replace(/the Line card \S+/, "an existing Line card").replace(/\d+ days? out/, "N days out"); why.set(k, (why.get(k) || 0) + 1); }
  console.log("skipped " + r.skipped.length + ":");
  for (const [k, n] of [...why].sort((a, b) => b[1] - a[1])) console.log("  " + n + "  " + k);
}
if (bad.length) { console.error("rule problems:", bad); process.exit(1); }
