/**
 * Link previews for shared Lines and profiles, the way X, Instagram and Threads do them.
 * Crawlers (iMessage, WhatsApp, X, Slack, Discord...) never run JS, so the tags must be in the HTML response.
 * This module is pure: the privacy rules, the meta tags, the HTML and the 1200x630 card layouts (satori element
 * trees). worker/index.js does the D1 reads and worker/og-render.mjs rasterizes the cards. Covered by share-meta.test.mjs.
 */
import { WORDMARK_D, WORDMARK_W } from "./og-assets.mjs";

// Link-preview crawlers. Real in-app browsers (Instagram, FBAN, LinkedInApp...) are not matched, so people get the app.
// pages-edge/_worker.js carries a copy of this exact regex (share-meta.test.mjs checks they match).
export const BOT_UA = /twitterbot|linkedinbot|facebookexternalhit|facebot|meta-external(agent|fetcher)|^whatsapp\/|slackbot|slack-imgproxy|discordbot|telegrambot|skypeuripreview|applebot|pinterestbot|embedly|iframely|redditbot|googlebot|bingbot|vkshare|\bbot\b|crawler|spider/i;
export const isBot = (ua) => BOT_UA.test(String(ua || ""));

export const SITE_TITLE = "five · what’s happening, near you";
export const SITE_DESC = "Campus events, the Line and Rooms across the East Coast. See what’s on tonight, who’s going, and drop a Line.";
export const CARD_W = 1200, CARD_H = 630;
// Bump when a card layout changes, so crawlers and the edge cache fetch the new image.
export const CARD_VERSION = "1";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ENT = { "&amp;": "&", "&#39;": "’", "&rsquo;": "’", "&lsquo;": "‘", "&quot;": '"', "&ldquo;": "“", "&rdquo;": "”", "&lt;": "<", "&gt;": ">", "&nbsp;": " ", "&mdash;": "—", "&ndash;": "–", "&hellip;": "…" };
export const deEnt = (s) => String(s || "").replace(/&(amp|#39|rsquo|lsquo|quot|ldquo|rdquo|lt|gt|nbsp|mdash|ndash|hellip);/g, (m) => ENT[m] || m);
/** One-line text for a description: entities decoded, whitespace collapsed. */
export const oneLine = (s) => deEnt(s).replace(/\s+/g, " ").trim();
/** Clip at a word boundary with an ellipsis. Counts code points, so an emoji is never cut in half. */
export function clip(s, n) {
  const cps = Array.from(String(s || ""));
  if (cps.length <= n) return cps.join("");
  let cut = cps.slice(0, n - 1).join("");
  const sp = cut.lastIndexOf(" ");
  if (sp > n * 0.5) cut = cut.slice(0, sp);
  return cut.replace(/[\s,.;:–—-]+$/, "") + "…";
}
export const nfmt = (n) => { n = Number(n) || 0; return n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M" : n >= 1e4 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, "") + "K" : n.toLocaleString("en-US"); };
const plural = (n, one, many) => nfmt(n) + " " + (Number(n) === 1 ? one : many);

/**
 * Privacy for a shared Line. A crawler is always signed out, so it gets exactly what a signed-out visitor could open:
 * - missing: deleted, never existed, or a mirrored post that is not a Line row
 * - followers: followers-only Lines (world = 'followers'), and replies or continuations under one
 * - expired: past its 24h (or event) expiry, or its parent chain has expired
 * Anything not "ok" gets the generic site card and no content from the Line.
 */
export function lineVisibility(row, root, now = new Date()) {
  if (!row) return "missing";
  const t = now instanceof Date ? now.toISOString() : String(now);
  const gone = (r) => r.expires_at && String(r.expires_at) <= t;
  if (row.world === "followers") return "followers";
  if (gone(row)) return "expired";
  if (row.root_id) {
    if (!root) return "missing";
    if (root.world === "followers") return "followers";
    if (gone(root)) return "expired";
  }
  if (!String(row.body || "").trim() && !row.image_url) return "missing";
  return "ok";
}

export const titleFor = (name, handle) => (name || (handle ? "@" + handle : "Someone")) + (handle ? " (@" + handle + ")" : "") + " on five";

/** The site card: root, Chains (private), and anything private, hidden or gone. */
export function genericMeta(app, kind = "site") {
  const m = { title: SITE_TITLE, desc: SITE_DESC, url: app + "/", image: app + "/og.png", imageW: 1200, imageH: 630, imageType: "image/png", imageAlt: "five, what’s happening near you", type: "website", card: "summary_large_image", status: 200 };
  if (kind === "chain") return { ...m, title: "A Chain on five", desc: "Chains are private conversations on five. Open five to read it if it’s yours." };
  if (kind === "line") return { ...m, title: "A Line on five", desc: "This Line isn’t available. It may be private, expired or deleted. See what’s happening near you on five." };
  if (kind === "profile") return { ...m, title: "five", desc: "This profile isn’t available. See what’s happening near you on five.", status: 404 };
  return m;
}

/**
 * A public Line. Title is the poster (X / Threads style), description is the Line text, image is the Line's photo
 * or, for a text-only Line, the generated card at /og/l/<id>.png.
 * line: { id, body, image (absolute URL or null), name, username, createdAt, world }
 */
/** A Line's text as one description line. A line break reads as a sentence break ("Reading Days. Days for studying..."). */
export const lineText = (body) => deEnt(body).split(/\n+/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).map((x, i, a) => (i < a.length - 1 && !/[.!?…:;,—–-]$/.test(x) ? x + "." : x)).join(" ");
export function lineMeta(line, { app, api, from }) {
  const text = lineText(line.body);
  const url = app + "/l/" + encodeURIComponent(line.id) + (from ? "?from=" + encodeURIComponent(from) : "");
  // A shared Line is an invite to its chain: "<from> invited you to join the chain". Without ?from= it names the author instead.
  const who = line.name || (line.username ? "@" + line.username : "Someone");
  // The action depends on what the Line is: one with a chain (seals under it) invites you to join the chain; a fresh one invites you to seal it.
  const handle = line.username ? "@" + line.username : who;
  const title = line.chain === false
    ? (from ? "@" + from + " invited you to seal this line on five" : "Seal " + handle + "’s line on five")
    : (from ? "@" + from + " invited you to join the chain on five" : "Join " + handle + "’s chain on five");
  const body = text ? clip(text, 280) : "A photo on the Line";
  const desc = from ? clip(body, 240) + " — " + who + (line.username ? " (@" + line.username + ")" : "") : body;
  const m = { title, desc, url, type: "article", card: "summary_large_image", status: 200, published: line.createdAt || null, author: line.username || null };
  if (line.image) return { ...m, image: line.image, imageW: line.imageW || null, imageH: line.imageH || null, imageType: line.imageType || null, imageAlt: text ? clip(text, 120) : "Photo by " + (line.name || "someone") + " on five" };
  return { ...m, image: api + "/og/l/" + encodeURIComponent(line.id) + ".png?v=" + CARD_VERSION, imageW: CARD_W, imageH: CARD_H, imageType: "image/png", imageAlt: clip(text, 120) || title };
}

/** Cheap stable hash for cache-busting an image URL when the content it draws changes. */
export function shortHash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }

/**
 * A public profile, Instagram style: "12 Followers · 3 Following · 8 Lines – bio".
 * u: { name, username, bio, avatar, followers, following, lines, verified }
 */
export function profileMeta(u, { app, api, from = "" }) {
  const counts = [plural(u.followers, "Follower", "Followers"), plural(u.following, "Following", "Following"), plural(u.lines, "Line", "Lines")].join(" · ");
  const bio = oneLine(u.bio);
  const desc = counts + " – " + (bio ? clip(bio, 200) : "See Lines and plans from " + (u.name || "@" + u.username) + " (@" + u.username + ") on five.");
  const v = CARD_VERSION + "." + shortHash([u.name, u.bio, u.avatar ? String(u.avatar).length + String(u.avatar).slice(-24) : "", u.followers, u.following, u.lines, u.verified ? 1 : 0].join("|"));
  return { title: from ? "@" + from + " invited you to follow @" + u.username + " on five" : titleFor(u.name, u.username), desc, url: app + "/@" + u.username + (from ? "?from=" + encodeURIComponent(from) : ""), type: "profile", card: "summary_large_image", status: 200, username: u.username,
    image: api + "/og/u/" + encodeURIComponent(u.username) + ".png?v=" + v, imageW: CARD_W, imageH: CARD_H, imageType: "image/png", imageAlt: (u.name || "@" + u.username) + " on five" };
}

/** The HTML a crawler reads. People who land on it (no redirect done upstream) are sent on to the app. */
export function shareHtml(m, { redirect = null } = {}) {
  const tag = (p, c) => (c == null || c === "" ? "" : '<meta property="' + p + '" content="' + esc(c) + '">');
  const name = (p, c) => (c == null || c === "" ? "" : '<meta name="' + p + '" content="' + esc(c) + '">');
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    "<title>" + esc(m.title) + "</title>" + name("description", m.desc) +
    tag("og:type", m.type) + tag("og:site_name", "five") + tag("og:locale", "en_US") + tag("og:title", m.title) + tag("og:description", m.desc) + tag("og:url", m.url) +
    tag("og:image", m.image) + tag("og:image:secure_url", /^https:/.test(m.image || "") ? m.image : "") + tag("og:image:type", m.imageType) + tag("og:image:width", m.imageW) + tag("og:image:height", m.imageH) + tag("og:image:alt", m.imageAlt) +
    (m.type === "profile" ? tag("profile:username", m.username) : "") + (m.type === "article" ? tag("article:published_time", m.published) + tag("article:author", m.author ? "@" + m.author : "") : "") +
    name("twitter:card", m.card) + name("twitter:title", m.title) + name("twitter:description", m.desc) + name("twitter:image", m.image) + name("twitter:image:alt", m.imageAlt) +
    name("theme-color", "#f5f5f7") + '<link rel="canonical" href="' + esc(m.url) + '">' +
    (redirect ? '<meta http-equiv="refresh" content="0;url=' + esc(redirect) + '">' : "") +
    "<style>body{margin:0;font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;background:#f5f5f7;color:#1d1d1f;display:grid;place-items:center;min-height:100vh}a{color:#1d1d1f;font-weight:700}</style>" +
    '</head><body><p><a href="' + esc(redirect || m.url) + '">' + esc(m.title) + "</a></p>" +
    (redirect ? "<script>location.replace(" + JSON.stringify(redirect).replace(/</g, "\\u003c") + ")<\/script>" : "") + "</body></html>";
}

/* ------------------------------------------------------------------ cards (satori element trees) */
const INK = "#1d1d1f", MUTED = "#6e6e73", BG = "#f5f5f7", LINE = "#e3e3e8";
const h = (type, style, ...children) => ({ type, props: { style, children: children.flat().filter((c) => c != null && c !== false) } });
const img = (src, style) => ({ type: "img", props: { src, style, width: style.width, height: style.height } });
const svgUri = (svg) => "data:image/svg+xml;base64," + btoa(svg);
export function wordmarkUri(color = INK) {
  return svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + WORDMARK_W + ' 100" width="' + WORDMARK_W + '" height="100"><path d="' + WORDMARK_D + '" fill="' + color + '"/></svg>');
}
const DROP = "M12 3.2c0 0 6.4 7.1 6.4 11.2A6.4 6.4 0 0 1 12 20.8 6.4 6.4 0 0 1 5.6 14.4C5.6 10.3 12 3.2 12 3.2Z";
const dropUri = () => svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path d="' + DROP + '" fill="#fff"/></svg>');
const checkUri = () => svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="12" r="12" fill="' + INK + '"/><path d="M7 12.4l3.2 3.2L17.2 8.6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>');

function avatar(src, name, size) {
  if (src) return h("div", { width: size, height: size, borderRadius: size / 2, border: "2px solid " + LINE, display: "flex", overflow: "hidden", background: "#fff" }, img(src, { width: size - 4, height: size - 4, borderRadius: (size - 4) / 2, objectFit: "cover" }));
  const ch = Array.from(String(name || "five").trim())[0] || "f";
  return h("div", { width: size, height: size, borderRadius: size / 2, background: INK, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: Math.round(size * 0.44), fontWeight: 700 }, ch.toUpperCase());
}
function footer(label) {
  return h("div", { position: "absolute", left: 72, right: 72, bottom: 40, height: 60, display: "flex", alignItems: "center", justifyContent: "space-between" },
    img(wordmarkUri(), { width: Math.round(WORDMARK_W * 0.46), height: 46 }),
    h("div", { display: "flex", alignItems: "center", fontSize: 26, fontWeight: 600, color: MUTED },
      h("div", { display: "flex" }, label),
      h("div", { width: 52, height: 52, marginLeft: 18, borderRadius: 26, background: INK, display: "flex", alignItems: "center", justifyContent: "center" }, img(dropUri(), { width: 30, height: 30 }))));
}
function frame(...children) {
  return h("div", { width: CARD_W, height: CARD_H, display: "flex", position: "relative", background: BG, fontFamily: "Inter", color: INK },
    h("div", { position: "absolute", left: 56, right: 56, top: 52, height: 432, background: "#fff", borderRadius: 40, border: "2px solid " + LINE, display: "flex", flexDirection: "column", padding: "48px 60px" }, ...children.slice(0, -1)),
    children[children.length - 1]);
}
/** Font size and line clamp so a Line's text fills the card without overflowing (968px wide, ~230px tall). */
export function lineTextFit(text) {
  const n = Array.from(text).length + (text.split("\n").length - 1) * 24;
  if (n <= 56) return { size: 66, lines: 3 };
  if (n <= 110) return { size: 48, lines: 4 };
  if (n <= 180) return { size: 40, lines: 5 };
  return { size: 34, lines: 6 };
}
const nameRow = (av, name, handle, sub, verified) => h("div", { display: "flex", alignItems: "center" },
  av,
  h("div", { display: "flex", flexDirection: "column", marginLeft: 22 },
    h("div", { display: "flex", alignItems: "center", fontSize: 36, fontWeight: 700, letterSpacing: -0.6, lineHeight: 1.15 }, clip(name, 34), verified ? img(checkUri(), { width: 30, height: 30, marginLeft: 10 }) : null),
    h("div", { display: "flex", fontSize: 26, fontWeight: 400, color: MUTED, marginTop: 4 }, [handle ? "@" + handle : "", sub].filter(Boolean).join(" · "))));

/** A text-only Line: the poster, the text big, the wordmark. avatarSrc is a data: URI or null. */
export function lineCard({ name, username, text, avatarSrc, verified, sub }) {
  const t = deEnt(text).replace(/\r/g, "").replace(/\n{3,}/g, "\n\n").trim();
  const fit = lineTextFit(t);
  return frame(
    nameRow(avatar(avatarSrc, name || username, 84), name || "@" + username, username, sub, verified),
    h("div", { display: "flex", flex: 1, alignItems: "center", marginTop: 18 }, h("div", { display: "flex", fontSize: fit.size, fontWeight: 600, lineHeight: 1.2, letterSpacing: fit.size >= 48 ? -1.2 : -0.6, whiteSpace: "pre-wrap", lineClamp: fit.lines, overflow: "hidden", maxHeight: Math.floor(fit.size * 1.2 * Math.min(fit.lines, Math.floor(240 / (fit.size * 1.2)))) }, clip(t, 320))),
    footer("Line on five"));
}

/** A profile: avatar, name, @handle, bio, counts. */
export function profileCard({ name, username, bio, avatarSrc, followers, following, lines, verified }) {
  const stat = (n, label) => h("div", { display: "flex", alignItems: "baseline", marginRight: 34 }, h("div", { display: "flex", fontSize: 32, fontWeight: 700 }, nfmt(n)), h("div", { display: "flex", fontSize: 28, fontWeight: 400, color: MUTED, marginLeft: 10 }, label));
  const b = oneLine(bio);
  return frame(
    h("div", { display: "flex", alignItems: "center", height: "100%" },
      avatar(avatarSrc, name || username, 200),
      h("div", { display: "flex", flexDirection: "column", marginLeft: 48, flex: 1 },
        h("div", { display: "flex", alignItems: "center", fontSize: 56, fontWeight: 700, letterSpacing: -1.4, lineHeight: 1.1 }, clip(name || "@" + username, 22), verified ? img(checkUri(), { width: 42, height: 42, marginLeft: 14 }) : null),
        h("div", { display: "flex", fontSize: 32, color: MUTED, marginTop: 6 }, "@" + username),
        b ? h("div", { display: "flex", fontSize: 30, lineHeight: 1.3, marginTop: 20, lineClamp: 2, overflow: "hidden", maxHeight: 78 }, clip(b, 96)) : null,
        h("div", { display: "flex", marginTop: b ? 22 : 30 }, stat(followers, Number(followers) === 1 ? "follower" : "followers"), stat(following, "following"), stat(lines, Number(lines) === 1 ? "line" : "lines")))),
    footer("Lines on five"));
}

/** A shared spot from the Wine tab (restaurant or shop). The link carries what it needs (name, place, coordinates); nothing is looked up. */
export function placeMeta(q, { app }) {
  const name = oneLine(q.name).slice(0, 80) || "A spot";
  const what = oneLine(q.type).slice(0, 40);
  const desc = [what, oneLine(q.address).slice(0, 120)].filter(Boolean).join(" · ") || "Directions, hours and more on five.";
  return { title: q.from ? "@" + q.from + " invited you to check out " + name + " on five" : name + " on five", desc, url: app + "/", type: "website", card: "summary_large_image", status: 200,
    image: app + "/og.png", imageW: 1200, imageH: 630, imageType: "image/png", imageAlt: name + " on five" };
}
