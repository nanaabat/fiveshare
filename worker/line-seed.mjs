/**
 * Seeded Line posts (config/line-seed.json): brand pop-ups, games, restaurants and trailers, each
 * authored as an unclaimed source profile, credited, linked to its source, and removable.
 * Served at request time; nothing is written to D1. Each post carries seeded: true so it is easy to
 * tell apart from real users' Lines and to phase out (set "enabled": false in the config).
 */
import file from "../config/line-seed.json" with { type: "json" };
import featuredFile from "../config/line-featured.json" with { type: "json" };
import ladderFile from "../config/line-ladder.json" with { type: "json" };
import tintsFile from "../config/line-tints.json" with { type: "json" };
import igStats from "../config/line-ig-stats.json" with { type: "json" };
import poolFile from "../config/line-pool.json" with { type: "json" };
import { allEventPosts } from "./line-events.mjs";
import { sourceById } from "./line-sources.mjs";

export const SEED_PREFIX = "seed-";
export const isSeedId = (id) => typeof id === "string" && id.startsWith(SEED_PREFIX) && /^[a-z0-9-]{1,64}$/.test(id);
const threadId = (id, i) => id + "-t" + (i + 1);

function listed(config) {
  return config && config.enabled !== false && Array.isArray(config.posts) ? config.posts : [];
}

/**
 * The seed file's posts, plus the December events and movies (config/line-events.json, config/line-movies.json) and the curated
 * extras in config/line-featured.json. When config/line-ladder.json lists an order, the Ladder is exactly those posts, pinned in
 * that order (each gets a "featured" rank that worker/line-curate.mjs keeps above the ranked feed).
 */
function posts(config = file) {
  if (config !== file) return listed(config);
  return [...curatedPosts(), ...extraPosts, ...poolPosts()];
}

function curatedPosts() {
  const all = [...listed(file), ...listed(featuredFile), ...allEventPosts()];
  const order = ladderFile && ladderFile.enabled !== false && Array.isArray(ladderFile.order) ? ladderFile.order : [];
  if (!order.length) return all;
  return order.map((id, i) => { const p = all.find((x) => x.id === id); return p ? { ...p, featured: i + 1 } : null; }).filter(Boolean);
}

/**
 * Posts built at request time from Dine's data (worker/line-dine.mjs), set by the Worker after it reads Dine's feed.
 * They are ranked with the rest of the Ladder (never pinned) and served exactly like seeds.
 */
let extraPosts = [];
/** Line's post pool built from Dine's data by scripts/build-line-pool.mjs (config/line-pool.json): the new Dine feed first, then the catalog. */
const poolPosts = () => (poolFile && Array.isArray(poolFile.posts) ? poolFile.posts : []);
export const poolInfo = () => ({ builtAt: poolFile?.builtAt || null, total: poolPosts().length });
export function setExtraSeeds(list) { extraPosts = Array.isArray(list) ? list.filter((p) => p && isSeedId(p.id)) : []; }
export function extraSeedCount() { return extraPosts.length; }

/** Titles and links of the hand-made seeds, so Dine posts never repeat one. */
export function seedIndex() {
  return curatedPosts().map((p) => ({ id: p.id, title: (p.cardExtra && p.cardExtra.title) || p.caption || "", url: p.sourceUrl || null }));
}

function base(post, source) {
  return {
    userId: "src-" + post.source,
    world: source?.id || post.source,
    school: source?.id || post.source,
    username: post.source,
    handle: source?.ig || null,
    name: source?.name || post.source,
    avatar_url: source?.avatar || null,
    eventId: post.eventId || null, event_id: post.eventId || null, forkFromId: null, isAddon: false, expiresAt: post.expiresAt || null,
    likes: 0, omg: 0, reposts: 0, views: 0, seals: 0, addons: 0, forks: 0,
    liked: false, saved: false, omgByMe: false, repostedByMe: false,
    quoteOf: null, quoteBody: null, forkHandle: null, forkName: null,
    verified: Boolean(source?.verified || source?.avatar), verifiedType: source?.verified || source?.avatar ? "official" : null,
    featured: post.featured || null,
    tint: (post.image && tintsFile[post.image.file]?.tint) || null,
    tone: (post.image && tintsFile[post.image.file]?.tone) || null,
    seeded: true, unclaimed: source ? source.claimed === false : true,
    adult: Boolean(source?.adult),
  };
}

/**
 * Real Instagram numbers for a seeded post (config/line-ig-stats.json: read from Instagram's public pages on a recorded date, never invented).
 * Returns null when nothing real is known. A null field means Instagram did not show that number.
 */
export function igFor(post, source) {
  const first = post.igPosts && post.igPosts[0];
  const m = /\/(?:p|reel)\/([A-Za-z0-9_-]+)/.exec((first && first.permalink) || "");
  const code = (post.image && post.image.ig) || (m && m[1]) || null;
  const ps = code ? igStats.posts[code] : null;
  const credit = /^@(\S+) on instagram$/i.exec((post.image && post.image.credit) || "");
  const handle = (ps && ps.handle) || (first && first.handle) || (credit && credit[1]) || (source && source.ig) || null;
  const acc = handle ? igStats.accounts[handle.toLowerCase()] : null;
  if (!ps && !acc) return null;
  return {
    handle,
    followers: acc ? acc.followers : null, followersLabel: acc ? acc.followersLabel : null,
    postLikes: ps ? ps.likes : null, postComments: ps ? ps.comments : null,
    postUrl: ps ? ps.sourceUrl : null, profileUrl: acc ? acc.sourceUrl : null,
    approx: Boolean((ps && ps.approx) || (acc && acc.approx)),
    fetchedAt: (ps && ps.fetchedAt) || (acc && acc.fetchedAt) || null,
  };
}

/** Card data the client needs for the action strip, media and credits. */
export function seedCard(post, source) {
  const v = post.video || null;
  return {
    kind: post.kind,
    startsAt: post.startsAt || null,
    endsAt: post.endsAt || null,
    place: post.place || null,
    city: post.city || null,
    sourceUrl: post.sourceUrl,
    actions: Array.isArray(post.actions) ? post.actions : [],
    reserveUrl: post.reserveUrl || null,
    reserveAlt: Array.isArray(post.reserveAlt) ? post.reserveAlt : [],
    imageCredit: post.image ? { label: post.image.credit || null, url: post.image.sourceUrl } : null,
    video: v ? { provider: v.provider, id: v.id || null, url: v.url, title: v.title || null, channel: v.channel || null, lengthSec: v.lengthSec || null } : null,
    igPosts: (post.igPosts || []).map((p) => ({ permalink: p.permalink, handle: p.handle, name: p.name || p.handle, relation: p.relation || "diner" })),
    tapinId: "ed:" + post.id,
    roomId: "room:watch:" + post.id,
    ig: igFor(post, source),
    ...(post.cardExtra || {}),
  };
}

/** The configured source, filled in by a Dine post's own author (its saved school avatar, its venue handle) where the config has nothing. */
function sourceOf(post) {
  const cfg = sourceById(post.source);
  if (!post.author) return cfg;
  if (!cfg) return post.author;
  return { ...post.author, ...cfg, avatar: cfg.avatar || post.author.avatar || null, ig: cfg.ig || post.author.ig || null, verified: cfg.verified || post.author.verified };
}

/** A seed post as a Line row (the shape the Ladder query returns). Dine posts bring their own author when the source has no config entry. */
export function seedRow(post, now = Date.now()) {
  const source = sourceOf(post);
  const at = post.postedAt || new Date(now).toISOString();
  return {
    ...base(post, source),
    id: post.id,
    body: post.caption,
    image_url: post.imageUrl || (post.image && post.image.file ? "/line/seed/" + post.image.file : null),
    createdAt: at, created_at: at,
    parentId: null, parent_id: null, rootId: null,
    addons: (post.thread || []).length,
    permalink: post.sourceUrl || null,
    feed: post.category,
    seedKind: post.seedKind || post.kind,
    festivalEvent: Boolean(post.festivalEvent || (post.cardExtra && post.cardExtra.festivalEvent)),
    card: post.textOnly ? null : seedCard(post, source),
  };
}

/** Root seed Lines that are live now, minus anything taken down or claimed. */
/**
 * Out-of-town festivals (Jesse, Dec 18: the Line feed is festivals and events happening around town, New York City).
 * Dropped from the Ladder, including the static pool copies bundled Dec 16. Other older content stays.
 */
export const OUT_OF_TOWN_FESTIVALS = new Set([
  "seed-dn-fest-rhythm-vines",        // Rhythm & Vines, Gisborne, New Zealand (static pool copy)
  "seed-dn-runway-accra",             // Accra Fashion Week, Accra
  "seed-dn-sale-rolling-loud-ca",     // Rolling Loud California, San Bernardino
  "seed-featured-afrofuture-dezemba", // AfroFuture, Future Club, Accra (pinned)
  "seed-featured-thedettyrave-spinall", // Detty Rave, Accra (pinned)
  "seed-ev-soundatopia-joburg",       // Soundatopia, Johannesburg (pinned)
  "seed-ev-detty-december-boston",    // Detty December at VENU, Boston (pinned)
  "seed-dn-runway-r-rw-14",           // Lagos Fashion Week, Lagos
]);
export const isOutOfTownFestivalId = (id) => OUT_OF_TOWN_FESTIVALS.has(String(id || ""));

export function seedLines(opts = {}) {
  const now = opts.now ?? Date.now();
  const hidden = opts.hidden || new Set();
  const out = [];
  const seen = new Set();
  for (const post of posts(opts.config)) {
    if (isOutOfTownFestivalId(post.id)) continue;
    if (!isSeedId(post.id) || seen.has(post.id)) continue;
    seen.add(post.id);
    if (post.expiresAt && Date.parse(post.expiresAt) <= now) continue;
    if (post.hold) continue; // parked until it has an image good enough to run
    if (hidden.has(post.id) || hidden.has("src:" + post.source)) continue;
    out.push(seedRow(post, now));
  }
  return out;
}

export function seedById(id, opts = {}) {
  if (!isSeedId(id)) return null;
  return seedLines(opts).find((l) => l.id === id) || null;
}

/** The author's own follow-up lines, threaded under the root like Add ons. */
export function seedThread(rootId, opts = {}) {
  const root = seedById(rootId, opts);
  if (!root) return [];
  const post = posts(opts.config).find((p) => p.id === rootId);
  const t0 = Date.parse(root.createdAt);
  return (post.thread || []).map((text, i) => {
    const at = new Date(t0 + (i + 1) * 60000).toISOString();
    return { ...base(post, sourceOf(post)), id: threadId(rootId, i), body: text, image_url: null, createdAt: at, created_at: at, parentId: i === 0 ? rootId : threadId(rootId, i - 1), parent_id: null, rootId, isAddon: true, card: null };
  });
}

/** Seed ids and sources hidden by an approved takedown or an approved claim. */
export async function hiddenSeeds(env) {
  const hidden = new Set();
  if (!env?.DB) return hidden;
  try {
    const r = await env.DB.prepare("SELECT source_id, kind FROM source_claims WHERE status = 'approved' AND kind IN ('claim', 'takedown')").all();
    for (const row of r.results || []) {
      const id = String(row.source_id || "");
      if (id.startsWith("post:")) hidden.add(id.slice(5));
      else hidden.add("src:" + id);
    }
  } catch { /* table missing until the first claim */ }
  return hidden;
}

export { file as seedConfig };
