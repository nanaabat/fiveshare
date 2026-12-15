#!/usr/bin/env node
/* wine-add-posts.mjs: validate new Wine posts against src/fs/wine-post.schema.json, then append them to the bundled catalog (src/fs/wine-catalog.json) or POST them to the API.
   Usage:
     node scripts/wine-add-posts.mjs new-posts.json                 validate, then upsert by id into src/fs/wine-catalog.json (sorted by date, then id)
     node scripts/wine-add-posts.mjs new-posts.json --check         validate only (exit 1 on any error)
     node scripts/wine-add-posts.mjs new-posts.json --api https://fiveshare-api.example/   POST each post to <api>/api/wine/posts with  Authorization: Bearer $WINE_ADMIN_TOKEN
   new-posts.json = one post object, an array of posts, or { posts: [...] }. No dependencies; the validator below understands the subset of JSON Schema the schema file uses. */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCHEMA = JSON.parse(readFileSync(resolve(root, "src/fs/wine-post.schema.json"), "utf8"));
const CATALOG = resolve(root, "src/fs/wine-catalog.json");
const typeOk = (t, v) => (t === "array" ? Array.isArray(v) : t === "null" ? v === null : t === "object" ? v && typeof v === "object" && !Array.isArray(v) : t === "number" ? typeof v === "number" && Number.isFinite(v) : typeof v === t);
export function validate(v, s, path = "$", out = []) {
  if (s.enum && !s.enum.includes(v)) out.push(path + ": must be one of " + s.enum.join(", ") + " (got " + JSON.stringify(v) + ")");
  if (s.type) { const ts = [].concat(s.type); if (!ts.some((t) => typeOk(t, v))) { out.push(path + ": expected " + ts.join(" or ") + ", got " + (v === null ? "null" : Array.isArray(v) ? "array" : typeof v)); return out; } }
  if (typeof v === "string") { if (s.minLength && v.length < s.minLength) out.push(path + ": too short"); if (s.pattern && !new RegExp(s.pattern).test(v)) out.push(path + ": does not match " + s.pattern); }
  if (typeof v === "number" && s.minimum !== undefined && v < s.minimum) out.push(path + ": below " + s.minimum);
  if (Array.isArray(v)) { if (s.minItems && v.length < s.minItems) out.push(path + ": needs at least " + s.minItems + " item(s)"); if (s.items) v.forEach((x, i) => validate(x, s.items, path + "[" + i + "]", out)); }
  if (v && typeof v === "object" && !Array.isArray(v)) { for (const k of s.required || []) if (!(k in v)) out.push(path + "." + k + ": required"); for (const [k, sub] of Object.entries(s.properties || {})) if (k in v) validate(v[k], sub, path + "." + k, out); }
  return out;
}
/** Extra rules the schema cannot express: the media bar and the verified-link rule. */
export function lint(p) {
  const e = [];
  if (p.date && p.date < "2026-01-01") e.push("date looks wrong: " + p.date);
  if (p.group === "restaurant" && !p.rating) e.push("restaurants need a rating with a source and url");
  if (p.group === "recipe" && !p.recipe) e.push("recipes need recipe.url (the author's page) and ingredients");
  if (p.group === "trip" && !p.trip) e.push("trips need trip { destination, iata, start, end, estTotal }");
  if (p.media?.type === "yt" && !p.media.clips.every((c) => c.yt)) e.push("yt media: every clip needs yt { id, channel } (verify with youtube.com/oembed)");
  if (p.media?.type !== "yt" && !p.media?.clips?.every((c) => c.credit)) e.push("non-trailer media needs a credit on every clip (site, creator, title, pageUrl, license)");
  if (p.links?.watchOn && !p.sources?.length) e.push("watchOn needs a source that shows the title page was checked");
  return e;
}
const args = process.argv.slice(2); const file = args.find((a) => !a.startsWith("--"));
if (!file) { console.error("usage: node scripts/wine-add-posts.mjs <posts.json> [--check] [--api <base url>]"); process.exit(2); }
const flag = (n) => { const i = args.indexOf(n); return i < 0 ? null : args[i + 1] || true; };
const raw = JSON.parse(readFileSync(resolve(file), "utf8")); const posts = Array.isArray(raw) ? raw : raw.posts || [raw];
let bad = 0; const ids = new Set();
for (const p of posts) { const errs = [...validate(p, SCHEMA), ...lint(p)]; if (ids.has(p.id)) errs.push("duplicate id in this file"); ids.add(p.id); if (errs.length) { bad++; console.error("x " + (p.id || "(no id)") + "\n   " + errs.join("\n   ")); } else console.log("ok " + p.id + "  " + p.date + "  " + p.group); }
if (bad) { console.error(bad + " of " + posts.length + " posts failed. Nothing written."); process.exit(1); }
if (args.includes("--check")) process.exit(0);
const api = flag("--api");
if (api) {
  const token = process.env.WINE_ADMIN_TOKEN; if (!token) { console.error("Set WINE_ADMIN_TOKEN to POST to the API."); process.exit(2); }
  for (const p of posts) { const r = await fetch(String(api).replace(/\/+$/, "") + "/api/wine/posts", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify(p) }); console.log((r.ok ? "posted " : "FAILED " + r.status + " ") + p.id); if (!r.ok) process.exitCode = 1; }
} else {
  const cat = JSON.parse(readFileSync(CATALOG, "utf8")); const by = new Map(cat.posts.map((p) => [p.id, p])); for (const p of posts) by.set(p.id, p);
  cat.posts = [...by.values()].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)); cat.generated = new Date().toISOString().slice(0, 10);
  writeFileSync(CATALOG, JSON.stringify(cat, null, 1) + "\n"); console.log("catalog now has " + cat.posts.length + " posts (" + posts.length + " added or updated)");
}
