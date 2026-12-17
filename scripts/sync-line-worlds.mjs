#!/usr/bin/env node
/**
 * Verified fallback snapshot for Line Worlds (worker/line-worlds.mjs). The Worker serves these worlds live;
 * when a source is down it serves this file instead, labelled with fetchedAt. Re-run any time:
 *   node scripts/sync-line-worlds.mjs
 * Writes config/line-worlds-snapshot.json and the publisher marks in public/line/worlds/av/. Prints what each world
 * shows and every story whose photo was rejected (< 8/10 or a failed gate). config/line-worlds-reject.json lists items an
 * editor turned down after looking at them (ids), which never run, live or from the snapshot.
 *
 * Business startup programs (config/line-worlds-opportunities.json): each official page is fetched and an item is kept only
 * when every one of its proof phrases is on that page right now. Anything else is printed as DROPPED and never ships.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WORLDS, fetchSources, buildWorld, verifyHeadshots, openOpps, decode } from "../worker/line-worlds.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const now = Date.now();
const UA = { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36" };
const AV = { espn: "https://a.espncdn.com/wireless/mw5/r1/images/bookmark-icons-v2/espn-icon-180x180.png", eonline: "https://www.eonline.com/apple-touch-icon.png", variety: "https://variety.com/wp-content/themes/pmc-variety-2020/assets/app/icons/apple-touch-icon.png", nyt: "https://www.nytimes.com/vi-assets/static-assets/apple-touch-icon-28865b72953380a40aa43318108876cb.png", harvard: "https://news.harvard.edu/wp-content/uploads/2024/01/cropped-favicon.png?resize=180%2C180", mit: "https://news.mit.edu/themes/mit/src/img/favicon/apple-touch-icon.png", usmagazine: "site:https://www.usmagazine.com/",
  eth: "site:https://ethz.ch/en.html", epfl: "site:https://www.epfl.ch/en/", tum: "site:https://www.tum.de/en/", heidelberg: "site:https://www.uni-heidelberg.de/en", kyoto: "site:https://www.kyoto-u.ac.jp/en", uct: "site:https://www.news.uct.ac.za/", ashesi: "site:https://ashesi.edu.gh/", unimelb: "https://www.unimelb.edu.au/__data/assets/image/0012/4587591/favicon.png", ubc: "site:https://news.ubc.ca/", mcmaster: "site:https://news.mcmaster.ca/",
  techcrunch: "site:https://techcrunch.com/", techcabal: "https://c76c7bbc41.mjedge.net/wp-content/uploads/tc/2018/10/cropped-tcbig-180x180.png", restofworld: "https://restofworld.org/wp-content/themes/orbis/assets/icons/icon-180.png?1" };
const avDir = path.join(root, "public/line/worlds/av"); fs.mkdirSync(avDir, { recursive: true });
for (let [k, u] of Object.entries(AV)) {
  const f = path.join(avDir, k + ".png"); if (fs.existsSync(f)) continue;
  try {
    if (u.startsWith("site:")) {
      const html = await (await fetch(u.slice(5), { headers: UA })).text();
      const links = [...html.matchAll(/<link[^>]+>/gi)].map((m) => m[0]).filter((l) => /rel="(apple-touch-icon|apple-touch-icon-precomposed|icon)"/i.test(l) && /href="/i.test(l) && !/\.svg|\.ico/i.test(l));
      const pick = links.find((l) => /apple-touch-icon/i.test(l)) || links.find((l) => /sizes="(1[5-9]\d|[2-9]\d\d)x/i.test(l));
      if (!pick) { console.log("no icon", k); continue; }
      u = new URL(/href="([^"]+)"/i.exec(pick)[1].replace(/&amp;/g, "&"), u.slice(5)).href;
    }
    const r = await fetch(u, { headers: UA }); if (r.ok && /image\/(png|jpe?g|webp)/.test(r.headers.get("content-type") || "")) fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); else console.log("avatar missing", k, r.status, r.headers.get("content-type")); } catch (e) { console.log("avatar failed", k, String(e)); }
}

/* Startup programs: keep only what the official page says right now. */
const pageText = (html) => decode(String(html).replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")).toLowerCase().replace(/\s+/g, " ");
async function verifyOpps() {
  const cfg = JSON.parse(fs.readFileSync(path.join(root, "config/line-worlds-opportunities.json"), "utf8"));
  const pages = new Map(); const kept = []; const dropped = [];
  for (const o of cfg.items) {
    if (!pages.has(o.url)) { try { const r = await fetch(o.url, { headers: UA }); pages.set(o.url, r.ok ? pageText(await r.text()) : null); } catch { pages.set(o.url, null); } }
    const t = pages.get(o.url);
    const missing = t == null ? ["page did not load"] : o.proof.filter((p) => !t.includes(p.toLowerCase().replace(/\s+/g, " ")));
    if (missing.length) { dropped.push({ id: o.id, missing }); continue; }
    const { proof, ...show } = o; kept.push({ ...show, verifiedAt: new Date(now).toISOString() });
  }
  const open = openOpps(kept, now);
  for (const d of dropped) console.log("  DROPPED opportunity", d.id, JSON.stringify(d.missing));
  for (const o of kept.filter((x) => !open.includes(x))) console.log("  CLOSED opportunity", o.id);
  return open;
}

const out = { version: 2, fetchedAt: new Date(now).toISOString(), note: "Verified fetch from the listed public sources; nothing edited except captions cut at a whole phrase. Business jobs are copied from each employer's own board; startup programs are kept only when their official page still says every fact shown.", worlds: {} };
for (const w of WORLDS) {
  const src = await fetchSources(w, fetch);
  if (!src.ok) { console.log(w, "SOURCES FAILED"); continue; }
  if (w === "business") src.data.opps = await verifyOpps();
  const b = buildWorld(w, src.data, now);
  if (w === "sport-trending") b.players = await verifyHeadshots(b.players, fetch);
  const lines = b.lines || [];
  out.worlds[w] = { sources: src.sourcesUsed, scores: b.scores || [], players: b.players || [], lines, jobs: b.jobs || [], opps: b.opps || [], rejected: b.rejected || [] };
  console.log("==", w, "sources", src.sourcesUsed.length, "scores", (b.scores || []).length, "players", (b.players || []).length, "lines", lines.length, "photo", lines.filter((l) => l.imageUrl).length, "jobs", (b.jobs || []).length, "opps", (b.opps || []).length, "rejected", out.worlds[w].rejected.length);
}
fs.writeFileSync(path.join(root, "config/line-worlds-snapshot.json"), JSON.stringify(out, null, 1) + "\n");
console.log("wrote config/line-worlds-snapshot.json", out.fetchedAt);
