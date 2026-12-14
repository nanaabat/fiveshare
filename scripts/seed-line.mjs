#!/usr/bin/env node
/**
 * Seeded Line content: validate config/line-seed.json and (re)build its images.
 *
 *   node scripts/seed-line.mjs            validate only (CI-safe, no network)
 *   node scripts/seed-line.mjs --fetch    download each image.sourceUrl into public/line/seed/<file>
 *                                         (resized to 1600px wide max, JPEG), then validate
 *   node scripts/seed-line.mjs --fetch --force   re-download even when the file exists
 *
 * Images: prefer the account's own Instagram post. Set image.ig to the post shortcode and
 * image.sourceUrl to https://www.instagram.com/p/<code>/media/?size=l (Instagram's public media route);
 * the crop is cut to 4:5, the same frame II.i posts use. Avatars: sources with "avatar" get their public
 * Instagram profile picture saved to public/line/avatars/<ig>.jpg.
 *
 * Seeds are served by the Worker straight from the config (worker/line-seed.mjs). Nothing is written
 * to D1, so phasing seeds out is a config change: set "enabled": false or delete entries.
 */
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LINE_LIMITS, mediaCaptionOk } from "../worker/line-rules.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cfgPath = path.join(root, "config/line-seed.json");
const srcPath = path.join(root, "config/line-sources.json");
const outDir = path.join(root, "public/line/seed");
const args = new Set(process.argv.slice(2));
const KINDS = new Set(["popup", "game", "restaurant", "trailer", "event", "travel", "campus"]);
const ACTIONS = new Set(["tapin", "join", "reserve", "watch"]);

const exists = (p) => access(p).then(() => true, () => false);

export function validateSeed(cfg, sources, opts = {}) {
  const errors = [];
  const ids = new Set();
  const srcIds = new Set((sources.sources || []).map((s) => String(s.id).toLowerCase()));
  const now = opts.now ?? Date.now();
  for (const p of cfg.posts || []) {
    const at = (m) => errors.push(p.id + ": " + m);
    if (!/^seed-[a-z0-9-]{3,58}$/.test(p.id || "")) at("id must look like seed-<slug>");
    if (ids.has(p.id)) at("duplicate id");
    ids.add(p.id);
    if (!srcIds.has(String(p.source || "").toLowerCase())) at("source " + p.source + " is not in config/line-sources.json");
    if (!KINDS.has(p.kind)) at("unknown kind " + p.kind);
    const cap = String(p.caption || "");
    const capMax = p.image || p.video ? LINE_LIMITS.media : LINE_LIMITS.text;
    if (!cap || cap.length > capMax || /\n/.test(cap) || ((p.image || p.video) && !mediaCaptionOk(cap))) at("caption must be one sentence on one line, " + capMax + " chars or fewer (the rest continues as the next lines)");
    if ((cap.match(/[.!?](\s|$)/g) || []).length > 1) at("caption must be one sentence");
    if (/\btap(ped)?[ -]?in\b/i.test(cap + " " + (p.thread || []).join(" "))) at("copy must not say tap in (the button does that)");
    if (!Array.isArray(p.thread) || p.thread.some((t) => typeof t !== "string" || !t || t.length > 200)) at("thread must be a list of short lines");
    if (!/^https:\/\//.test(p.sourceUrl || "")) at("sourceUrl (https) is required");
    if (!p.image || !p.image.file || !/^https:\/\//.test(p.image.sourceUrl || "")) at("image.file and image.sourceUrl are required");
    if (p.image?.ig && !/^[A-Za-z0-9_-]{9,14}$/.test(p.image.ig)) at("image.ig must be an Instagram post shortcode");
    if (p.image?.slide != null && !(Number.isInteger(p.image.slide) && p.image.slide >= 1 && p.image.slide <= 20)) at("image.slide must be a carousel position (1-20)");
    if (p.video && !(p.video.provider === "youtube" ? /^[A-Za-z0-9_-]{11}$/.test(p.video.id || "") : /^https:\/\//.test(p.video.url || ""))) at("video needs a YouTube id or an https url");
    for (const a of p.actions || []) if (!ACTIONS.has(a)) at("unknown action " + a);
    if ((p.actions || []).includes("reserve") && !/^https:\/\//.test(p.reserveUrl || "")) at("reserve needs a real reserveUrl");
    if ((p.actions || []).includes("watch") && !p.video) at("watch needs a video");
    for (const ig of p.igPosts || []) if (!/^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]+\/(p|reel)\/[A-Za-z0-9_-]+\/?$/.test(ig.permalink || "") || !ig.handle) at("igPosts need a public instagram permalink and the poster's handle");
    for (const k of ["startsAt", "endsAt", "postedAt", "expiresAt"]) if (p[k] && Number.isNaN(Date.parse(p[k]))) at(k + " is not a date");
    if (!p.expiresAt) at("expiresAt is required so seeds age out");
    else if (!opts.allowExpired && Date.parse(p.expiresAt) < now) at("expired on " + p.expiresAt + " (remove it)");
  }
  return errors;
}

/** The media route only returns a carousel's first slide; the public embed page lists every slide's image. */
async function carouselSlide(code, slide) {
  const res = await fetch("https://www.instagram.com/p/" + code + "/embed/captioned/", { headers: { "User-Agent": "facebookexternalhit/1.1" } });
  if (!res.ok) throw new Error(code + ": embed " + res.status);
  const t = (await res.text()).replace(/\\+\//g, "/").replace(/\\"/g, '"').replace(/\\+u0025/g, "%").replace(/\\+u0026/g, "&");
  const seg = t.slice(Math.max(0, t.indexOf("edge_sidecar_to_children")));
  const urls = [...seg.matchAll(/"display_url":"([^"]+)"/g)].map((m) => m[1]);
  if (!urls[slide - 1]) throw new Error(code + ": slide " + slide + " not found in the embed");
  return urls[slide - 1];
}

async function fetchImage(p, sharp) {
  const dest = path.join(outDir, p.image.file);
  if (!args.has("--force") && (await exists(dest))) return "kept";
  const url = p.image.ig && p.image.slide > 1 ? await carouselSlide(p.image.ig, p.image.slide) : p.image.sourceUrl;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (fiveshare seed-line)" } });
  if (!res.ok) throw new Error(p.id + ": image fetch " + res.status);
  let img = sharp(Buffer.from(await res.arrayBuffer())).rotate();
  if (p.image.crop) img = img.extract(p.image.crop);
  const buf = await img.resize({ width: 1350, height: 1688, fit: "cover", position: "attention", withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  await writeFile(dest, buf);
  return "fetched";
}

const avDir = path.join(root, "public/line/avatars");
async function fetchAvatar(s, sharp) {
  const dest = path.join(root, "public", s.avatar);
  if (!args.has("--force") && (await exists(dest))) return "kept";
  // The public profile page carries the profile picture as og:image for link previews.
  const page = await fetch("https://www.instagram.com/" + s.ig + "/", { headers: { "User-Agent": "Discordbot/2.0" }, redirect: "manual" });
  const html = page.ok ? await page.text() : "";
  const m = /property="og:image" content="([^"]+)"/.exec(html);
  if (!m) return "unavailable (" + page.status + "), retry later";
  const img = await fetch(m[1].replace(/&amp;/g, "&"));
  if (!img.ok) return "image " + img.status;
  await writeFile(dest, await sharp(Buffer.from(await img.arrayBuffer())).resize(150, 150, { fit: "cover" }).jpeg({ quality: 88 }).toBuffer());
  return "fetched";
}

async function main() {
  const cfg = JSON.parse(await readFile(cfgPath, "utf8"));
  const sources = JSON.parse(await readFile(srcPath, "utf8"));
  if (args.has("--fetch")) {
    const sharp = (await import("sharp")).default;
    await mkdir(outDir, { recursive: true });
    for (const p of cfg.posts) console.log(p.id, await fetchImage(p, sharp));
    await mkdir(avDir, { recursive: true });
    for (const s of sources.sources || []) if (s.avatar && s.ig) console.log("avatar @" + s.ig, await fetchAvatar(s, sharp));
  }
  const errors = validateSeed(cfg, sources, { allowExpired: args.has("--allow-expired") });
  for (const p of cfg.posts || []) if (p.image?.file && !(await exists(path.join(outDir, p.image.file)))) errors.push(p.id + ": missing public/line/seed/" + p.image.file + " (run with --fetch)");
  if (errors.length) { console.error(errors.join("\n")); process.exit(1); }
  console.log("line seed ok: " + cfg.posts.filter((p) => !p.hold).length + " live, " + cfg.posts.filter((p) => p.hold).length + " on hold" + (cfg.enabled === false ? " (disabled)" : ""));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
