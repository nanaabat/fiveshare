#!/usr/bin/env node
/**
 * Verified fallback snapshot for Line Worlds (worker/line-worlds.mjs). The Worker serves these four worlds live;
 * when a source is down it serves this file instead, labelled with fetchedAt. Re-run any time:
 *   node scripts/sync-line-worlds.mjs
 * Writes config/line-worlds-snapshot.json and the publisher marks in public/line/worlds/av/. Prints what each world
 * shows and every story whose photo was rejected (< 8/10 or a failed gate). config/line-worlds-reject.json lists items an
 * editor turned down after looking at them (ids), which never run, live or from the snapshot.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WORLDS, fetchSources, buildWorld, verifyHeadshots } from "../worker/line-worlds.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const now = Date.now();
const AV = { espn: "https://a.espncdn.com/wireless/mw5/r1/images/bookmark-icons-v2/espn-icon-180x180.png", eonline: "https://www.eonline.com/apple-touch-icon.png", variety: "https://variety.com/wp-content/themes/pmc-variety-2020/assets/app/icons/apple-touch-icon.png", nyt: "https://www.nytimes.com/vi-assets/static-assets/apple-touch-icon-28865b72953380a40aa43318108876cb.png", harvard: "https://news.harvard.edu/wp-content/uploads/2024/01/cropped-favicon.png?resize=180%2C180", mit: "https://news.mit.edu/themes/mit/src/img/favicon/apple-touch-icon.png", usmagazine: "site:https://www.usmagazine.com/" };
const avDir = path.join(root, "public/line/worlds/av"); fs.mkdirSync(avDir, { recursive: true });
for (let [k, u] of Object.entries(AV)) {
  const f = path.join(avDir, k + ".png"); if (fs.existsSync(f)) continue;
  try {
    if (u.startsWith("site:")) { const html = await (await fetch(u.slice(5), { headers: { "user-agent": "Mozilla/5.0" } })).text(); const m = /<link[^>]+rel="apple-touch-icon"[^>]*href="([^"]+)"/i.exec(html) || /<link[^>]+href="([^"]+)"[^>]*rel="apple-touch-icon"/i.exec(html); if (!m) { console.log("no icon", k); continue; } u = new URL(m[1].replace(/&amp;/g, "&"), u.slice(5)).href; }
    const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0" } }); if (r.ok && /image/.test(r.headers.get("content-type") || "")) fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); else console.log("avatar missing", k, r.status); } catch (e) { console.log("avatar failed", k, String(e)); }
}
const out = { version: 1, fetchedAt: new Date(now).toISOString(), note: "Verified fetch from the listed public sources; nothing edited except captions cut at a whole phrase.", worlds: {} };
for (const w of WORLDS) {
  const src = await fetchSources(w, fetch);
  if (!src.ok) { console.log(w, "SOURCES FAILED"); continue; }
  const b = buildWorld(w, src.data, now);
  if (w === "sport-trending") b.players = await verifyHeadshots(b.players, fetch);
  const lines = b.lines || [];
  out.worlds[w] = { sources: src.sourcesUsed, scores: b.scores || [], players: b.players || [], lines, rejected: b.rejected || [] };
  console.log("==", w, "sources", src.sourcesUsed.length, "scores", (b.scores || []).length, "players", (b.players || []).length, "lines", lines.length, "photo", lines.filter((l) => l.imageUrl).length, "rejected", out.worlds[w].rejected.length);
}
fs.writeFileSync(path.join(root, "config/line-worlds-snapshot.json"), JSON.stringify(out, null, 1) + "\n");
console.log("wrote config/line-worlds-snapshot.json", out.fetchedAt);
