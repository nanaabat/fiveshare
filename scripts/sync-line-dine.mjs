#!/usr/bin/env node
/**
 * Line's snapshot of the new Dine feed. Re-run whenever Dine rebuilds its items:
 *   node scripts/sync-line-dine.mjs [dine worktree]      (default /workspace/fiveshare-dine)
 * Reads <dine>/public/dine/d/items.json (and Dine's own photo copies in public/dine/d/h|p), never writes there.
 * Writes config/line-dine-items.json and public/line/dine/<id>.jpg (4:5, 1350x1688 max, like the seed photos),
 * then prints what Line will show and what it skips. Exits 1 if any post breaks a Line rule.
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dine = path.resolve(process.argv[2] || "/workspace/fiveshare-dine");
const itemsFile = path.join(dine, "public/dine/d/items.json");
const items = JSON.parse(fs.readFileSync(itemsFile, "utf8"));
const imgOut = path.join(root, "public/line/dine");
fs.mkdirSync(imgOut, { recursive: true });
const git = (...a) => { try { return execFileSync("git", ["-C", dine, ...a], { encoding: "utf8" }).trim(); } catch { return null; } };
const logFile = "/workspace/dine-content/image-log.tsv";
const imageSource = new Map(fs.existsSync(logFile) ? fs.readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((l) => l.split("\t")).map((c) => [c[0], c[4]]) : []);
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");

const out = [];
for (const it of items) {
  const local = ["h", "p"].map((d) => path.join(dine, "public/dine/d", d, it.id + ".jpg")).find((f) => fs.existsSync(f));
  let file = null;
  if (local && /^[a-z0-9-]{1,48}$/.test(it.id)) {
    file = it.id + ".jpg";
    await sharp(fs.readFileSync(local)).rotate().resize({ width: 1350, height: 1688, fit: "cover", position: "attention", withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(imgOut, file));
  }
  const av = slug(it.host);
  out.push({
    ...it,
    image: file ? "/line/dine/" + file : null,
    imageSource: imageSource.get(it.id) || (/^https?:/.test(it.src || "") ? it.src : null),
    hostAvatar: av && fs.existsSync(path.join(root, "public/line/avatars", av + ".jpg")) ? "/line/avatars/" + av + ".jpg" : null,
  });
}
const snap = { syncedAt: new Date().toISOString(), from: { repo: "fiveshare-dine", branch: git("branch", "--show-current"), commit: git("rev-parse", "--short", "HEAD"), dirty: Boolean(git("status", "--short", "public/dine/d/items.json")), file: "public/dine/d/items.json" }, items: out };
fs.writeFileSync(path.join(root, "config/line-dine-items.json"), JSON.stringify(snap, null, 2) + "\n");

const { dinePosts, lineRuleProblem } = await import("../worker/line-dine.mjs?" + Date.now());
const { seedIndex } = await import("../worker/line-seed.mjs");
const r = dinePosts(snap, { now: Date.now(), existing: seedIndex({ withDine: false }) });
console.log("synced " + out.length + " Dine items from " + snap.from.branch + "@" + snap.from.commit + (snap.from.dirty ? " (+ uncommitted items.json)" : "") + " · " + out.filter((x) => x.image).length + " photos copied");
console.log("Line posts: " + r.posts.length + " " + JSON.stringify(r.counts));
for (const p of r.posts) console.log("  " + p.dine.as + " | " + (p.author?.name || p.source) + " | " + p.caption + (p.video ? " | video " + p.video.id : "") + (p.thread.length ? " (+" + p.thread.length + " line)" : ""));
console.log("skipped " + r.skipped.length + ":");
for (const s of r.skipped) console.log("  " + s.id + " | " + s.reason);
const bad = r.posts.map((p) => [p.id, lineRuleProblem(p)]).filter((x) => x[1]);
if (bad.length) { console.error("rule problems:", bad); process.exit(1); }
