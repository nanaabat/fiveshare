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
  const all = [...listed(file), ...listed(featuredFile), ...allEventPosts()];
  const order = ladderFile && ladderFile.enabled !== false && Array.isArray(ladderFile.order) ? ladderFile.order : [];
  if (!order.length) return all;
  return order.map((id, i) => { const p = all.find((x) => x.id === id); return p ? { ...p, featured: i + 1 } : null; }).filter(Boolean);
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
    eventId: null, event_id: null, forkFromId: null, isAddon: false, expiresAt: post.expiresAt || null,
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

/** Root seed Lines that are live now, minus anything taken down or claimed. */
export function seedLines(opts = {}) {
  const now = opts.now ?? Date.now();
  const hidden = opts.hidden || new Set();
  const out = [];
  for (const post of posts(opts.config)) {
    if (!isSeedId(post.id)) continue;
    if (post.expiresAt && Date.parse(post.expiresAt) <= now) continue;
    if (post.hold) continue; // parked until it has an image good enough to run
    if (hidden.has(post.id) || hidden.has("src:" + post.source)) continue;
    const source = sourceById(post.source);
    const at = post.postedAt || new Date(now).toISOString();
    out.push({
      ...base(post, source),
      id: post.id,
      body: post.caption,
      image_url: post.image ? "/line/seed/" + post.image.file : null,
      createdAt: at, created_at: at,
      parentId: null, parent_id: null, rootId: null,
      addons: (post.thread || []).length,
      permalink: post.sourceUrl || null,
      feed: post.category,
      seedKind: post.kind,
      card: seedCard(post, source),
    });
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
    return { ...base(post, sourceById(post.source)), id: threadId(rootId, i), body: text, image_url: null, createdAt: at, created_at: at, parentId: i === 0 ? rootId : threadId(rootId, i - 1), parent_id: null, rootId, isAddon: true, card: null };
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
