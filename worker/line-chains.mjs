// Chains: private 1:1 chains between people, copied from nana's direct Chains
// (nana new/esi lib/db/line-chains.ts + lib/projects/line-inbox.ts classifyChainFolder).
// Folders: Primary (people you talk with), General (Lines you started or sealed),
// Hidden (chain requests you have not accepted yet).

import { ecInbox, ecChatAccess, ecAnswerInvite } from "./event-chains.mjs";
import { episodeDay } from "./chains-shared.mjs";

export const CHAIN_MSG_MAX = 1000;
export const CHAINS_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS line_chains (id TEXT PRIMARY KEY, a_id TEXT NOT NULL, b_id TEXT NOT NULL, created_by TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (a_id, b_id))",
  "CREATE INDEX IF NOT EXISTS idx_line_chains_a ON line_chains (a_id, updated_at)",
  "CREATE INDEX IF NOT EXISTS idx_line_chains_b ON line_chains (b_id, updated_at)",
  "CREATE TABLE IF NOT EXISTS line_chain_msgs (id TEXT PRIMARY KEY, chain_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_line_chain_msgs ON line_chain_msgs (chain_id, created_at)",
  "CREATE TABLE IF NOT EXISTS line_chain_reads (user_id TEXT NOT NULL, chain_id TEXT NOT NULL, last_read_at TEXT NOT NULL, PRIMARY KEY (user_id, chain_id))",
];

/** nana classifyChainFolder, direct kind only. */
export function chainFolder({ status, isCreator }) {
  if ((status === "pending" || status === "hidden") && !isCreator) return "requests";
  return "primary";
}
export const pairOf = (x, y) => (x < y ? [x, y] : [y, x]);
export function cleanChainText(v) {
  return String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim();
}

const SUMMARY = "SELECT c.id, c.created_by AS createdBy, c.status, c.created_at AS createdAt, c.updated_at AS updatedAt, u.id AS peerId, u.username AS peerHandle, u.name AS peerName, u.avatar_url AS peerAvatar, (SELECT m.body FROM line_chain_msgs m WHERE m.chain_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS lastBody, (SELECT m.created_at FROM line_chain_msgs m WHERE m.chain_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS lastAt, (SELECT m.user_id FROM line_chain_msgs m WHERE m.chain_id = c.id ORDER BY m.created_at DESC LIMIT 1) AS lastSenderId, (SELECT r.last_read_at FROM line_chain_reads r WHERE r.chain_id = c.id AND r.user_id = ?1) AS readAt FROM line_chains c JOIN users u ON u.id = CASE WHEN c.a_id = ?1 THEN c.b_id ELSE c.a_id END WHERE (c.a_id = ?1 OR c.b_id = ?1) ";

export function shapeChain(row, me, avatar) {
  const isCreator = row.createdBy === me;
  const memberStatus = row.status === "accepted" ? "accepted" : isCreator ? "accepted" : row.status;
  return {
    id: row.id, kind: "direct", folder: chainFolder({ status: row.status, isCreator }), memberStatus, isCreator,
    peerUserId: row.peerId, peerHandle: row.peerHandle || "", peerDisplayName: row.peerName || row.peerHandle || "Chain",
    peerAvatarUrl: avatar(row.peerId, row.peerAvatar), updatedAt: row.updatedAt, lastBody: row.lastBody || "", lastAt: row.lastAt || row.updatedAt,
    lastSenderId: row.lastSenderId || null,
    unread: Boolean(row.lastAt && row.lastSenderId && row.lastSenderId !== me && (!row.readAt || row.readAt < row.lastAt)),
  };
}

/**
 * Routes: GET/POST /api/chains, GET /api/chains/:id, POST /api/chains/:id/messages,
 * POST /api/chains/:id/accept, POST /api/chains/:id/hide. Returns null when the path is not a Chains route.
 */
/** A ring tagged to an episode: { episodeId } of a chain_episodes row, or { episodeStart } of an automatic episode (saved as a row). Null when untagged or before 0010. */
async function tagEpisode(env, chainId, b, t, season = 1) {
  if (!b || !(b.episodeId || b.episodeStart)) return null;
  try {
    if (typeof b.episodeId === "string" && /^[A-Za-z0-9:-]{8,90}$/.test(b.episodeId)) {
      const e = await env.DB.prepare("SELECT id FROM chain_episodes WHERE chain_id = ?1 AND id = ?2 AND started_at IS NOT NULL").bind(chainId, b.episodeId).first();
      if (e) return e.id;
    }
    const st = typeof b.episodeStart === "string" && Number.isFinite(Date.parse(b.episodeStart)) ? new Date(b.episodeStart).toISOString() : null;
    if (!st) return null;
    const e = await env.DB.prepare("SELECT id FROM chain_episodes WHERE chain_id = ?1 AND started_at = ?2").bind(chainId, st).first();
    if (e) return e.id;
    if (!(await env.DB.prepare("SELECT 1 AS ok FROM line_chain_msgs WHERE chain_id = ?1 AND created_at = ?2").bind(chainId, st).first())) return null;
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO chain_episodes (id, chain_id, season, day, title, titled_by, created_at, updated_at, title_source, started_by, started_at, start_reason) VALUES (?1, ?2, ?3, ?4, NULL, NULL, ?5, ?5, 'default', NULL, ?6, 'gap')").bind(id, chainId, season, episodeDay(st), t, st).run();
    return id;
  } catch { return null; }
}

export async function handleChains(req, env, p, h) {
  if (p !== "/api/chains" && !p.startsWith("/api/chains/")) return null;
  const { currentUser, json, fail, body, avatar, now } = h;
  const u = await currentUser(req, env);
  if (!u) return fail(req, 401, "Sign in to see your Chains");
  const me = u.id;
  const one = async (id) => env.DB.prepare(SUMMARY + "AND c.id = ?2").bind(me, id).first();

  if (p === "/api/chains" && req.method === "GET") {
    const r = await env.DB.prepare(SUMMARY + "AND c.status != 'blocked' ORDER BY COALESCE(lastAt, c.updated_at) DESC LIMIT 100").bind(me).all();
    // Event chains you joined (Primary) or were invited to (Hidden) sit in the same inbox.
    const groups = await ecInbox(env, me, avatar);
    const all = r.results.map((x) => shapeChain(x, me, avatar)).concat(groups).sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0));
    return json(req, { chains: all });
  }
  if (p === "/api/chains" && req.method === "POST") {
    const b = (await body(req)) || {};
    const handle = String(b.handle || "").trim().replace(/^@/, "").toLowerCase();
    if (!handle) return fail(req, 400, "Pick someone to chain with");
    const peer = await env.DB.prepare("SELECT id, username FROM users WHERE lower(username) = ?1").bind(handle).first();
    if (!peer) return fail(req, 404, "No one on five goes by @" + handle);
    if (peer.id === me) return fail(req, 400, "You can't start a chain with yourself");
    const [a, z] = pairOf(me, peer.id);
    let row = await env.DB.prepare("SELECT id FROM line_chains WHERE a_id = ?1 AND b_id = ?2").bind(a, z).first();
    if (!row) {
      // Like nana: a chain from someone the recipient follows lands in Primary; otherwise it waits in Hidden.
      const follows = await env.DB.prepare("SELECT 1 AS yes FROM user_follows WHERE follower_id = ?1 AND followee_id = ?2").bind(peer.id, me).first();
      const id = crypto.randomUUID(), t = now();
      await env.DB.prepare("INSERT INTO line_chains (id, a_id, b_id, created_by, status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)").bind(id, a, z, me, follows ? "accepted" : "pending", t).run();
      row = { id };
    }
    const text = cleanChainText(b.body).slice(0, CHAIN_MSG_MAX);
    if (text) await sendMsg(env, row.id, me, text, now());
    return json(req, { chain: shapeChain(await one(row.id), me, avatar) }, 201);
  }
  const m = /^\/api\/chains\/([A-Za-z0-9-]{8,64})(?:\/(messages|accept|hide))?$/.exec(p);
  if (!m) return fail(req, 404, "Not found");
  const action = m[2] || "";
  const row = await one(m[1]);
  if (!row) {
    // Event chains: only joined members read and write; invitees can accept or hide; read-only after event end + 3h.
    const ec = await ecChatAccess(env, m[1], me);
    if (!ec || (!ec.canRead && !ec.invited)) return fail(req, 404, "Chain not found");
    return eventChainRoute(req, env, ec, action, me, h);
  }
  if (!action && req.method === "GET") {
    let msgs;
    try { msgs = await env.DB.prepare("SELECT id, user_id AS userId, body, created_at AS createdAt, media_url AS mediaUrl, media_kind AS mediaKind, episode_id AS episodeId FROM line_chain_msgs WHERE chain_id = ?1 ORDER BY created_at ASC LIMIT 400").bind(row.id).all(); }
    catch { msgs = await env.DB.prepare("SELECT id, user_id AS userId, body, created_at AS createdAt FROM line_chain_msgs WHERE chain_id = ?1 ORDER BY created_at ASC LIMIT 400").bind(row.id).all(); }
    const peerRead = await env.DB.prepare("SELECT last_read_at AS at FROM line_chain_reads WHERE chain_id = ?1 AND user_id = ?2").bind(row.id, row.peerId).first();
    try { // show mode on 1:1: remember where this viewer was before this visit (personal recap, cast rings)
      await env.DB.prepare("INSERT INTO line_chain_reads (user_id, chain_id, last_read_at, prev_read_at) VALUES (?1, ?2, ?3, NULL) ON CONFLICT (user_id, chain_id) DO UPDATE SET prev_read_at = last_read_at, last_read_at = excluded.last_read_at").bind(me, row.id, now()).run();
    } catch { await env.DB.prepare("INSERT INTO line_chain_reads (user_id, chain_id, last_read_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id, chain_id) DO UPDATE SET last_read_at = excluded.last_read_at").bind(me, row.id, now()).run(); }
    const mine = await env.DB.prepare("SELECT id, name, username, avatar_url FROM users WHERE id = ?1").bind(me).first();
    const people = [{ id: row.peerId, name: row.peerName || row.peerHandle || "", username: row.peerHandle || null, avatarUrl: avatar(row.peerId, row.peerAvatar) }];
    if (mine) people.push({ id: mine.id, name: mine.name || mine.username || "", username: mine.username || null, avatarUrl: avatar(mine.id, mine.avatar_url) });
    // Every 1:1 chain is private, so show mode is always available (opens in chat, one tap to show).
    return json(req, { chain: { ...shapeChain(row, me, avatar), unread: false, showMode: true, direct: true }, messages: msgs.results, people, peerReadAt: peerRead ? peerRead.at : null });
  }
  if (action === "messages" && req.method === "POST") {
    const b = (await body(req)) || {};
    const text = cleanChainText(b.body);
    // Rings and drops in a 1:1 chain: same media rule as group chains (uploaded /api/chains/media URL, https, /media, or a small data URL).
    const mediaUrl = typeof b.mediaUrl === "string" && (/^(https:\/\/|\/media\/)[^\s]{1,600}$/.test(b.mediaUrl) || (b.mediaUrl.length <= 140000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(b.mediaUrl))) ? b.mediaUrl : null;
    if (b.mediaUrl && !mediaUrl) return fail(req, 400, "Photo must be a small JPEG/PNG/WebP or an https link");
    const mediaKind = mediaUrl ? (b.mediaKind === "video" ? "video" : "image") : null;
    if (!text && !mediaUrl) return fail(req, 400, "Say something first");
    if (text.length > CHAIN_MSG_MAX) return fail(req, 400, "Keep it under " + CHAIN_MSG_MAX + " characters");
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM line_chain_msgs WHERE user_id = ?1 AND created_at > ?2").bind(me, new Date(Date.now() - 60000).toISOString()).first();
    if ((recent && recent.n) >= 30) return fail(req, 429, "Slow down a little");
    // Replying to a request accepts it (nana: continuing the chain moves it into your inbox).
    if (row.status !== "accepted" && row.createdBy !== me) await env.DB.prepare("UPDATE line_chains SET status = 'accepted' WHERE id = ?1").bind(row.id).run();
    if (mediaUrl) {
      const t = now();
      const episodeId = await tagEpisode(env, row.id, b, t);
      const message = { id: crypto.randomUUID(), userId: me, body: text, createdAt: t, mediaUrl, mediaKind, episodeId };
      await env.DB.batch([
        env.DB.prepare("INSERT INTO line_chain_msgs (id, chain_id, user_id, body, created_at, media_url, media_kind, episode_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)").bind(message.id, row.id, me, text, t, mediaUrl, mediaKind, episodeId),
        env.DB.prepare("UPDATE line_chains SET updated_at = ?2 WHERE id = ?1").bind(row.id, t),
        env.DB.prepare("INSERT INTO line_chain_reads (user_id, chain_id, last_read_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id, chain_id) DO UPDATE SET last_read_at = excluded.last_read_at").bind(me, row.id, t),
      ]);
      return json(req, { message }, 201);
    }
    const message = await sendMsg(env, row.id, me, text, now());
    return json(req, { message }, 201);
  }
  if ((action === "accept" || action === "hide") && req.method === "POST") {
    if (row.createdBy === me) return fail(req, 400, "Only the person you chained can answer the request");
    await env.DB.prepare("UPDATE line_chains SET status = ?2 WHERE id = ?1").bind(row.id, action === "accept" ? "accepted" : "hidden").run();
    return json(req, { chain: shapeChain(await one(row.id), me, avatar) });
  }
  return fail(req, 405, "Method not allowed");
}

async function sendMsg(env, chainId, me, text, t) {
  const message = { id: crypto.randomUUID(), userId: me, body: text, createdAt: t };
  await env.DB.batch([
    env.DB.prepare("INSERT INTO line_chain_msgs (id, chain_id, user_id, body, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(message.id, chainId, me, text, t),
    env.DB.prepare("UPDATE line_chains SET updated_at = ?2 WHERE id = ?1").bind(chainId, t),
    env.DB.prepare("INSERT INTO line_chain_reads (user_id, chain_id, last_read_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id, chain_id) DO UPDATE SET last_read_at = excluded.last_read_at").bind(me, chainId, t),
  ]);
  return message;
}

async function eventChainRoute(req, env, ec, action, me, h) {
  const { json, fail, body, avatar, now } = h;
  const x = ec.row;
  const summary = () => ({ id: x.id, kind: "direct", group: true, folder: ec.canRead ? "primary" : "requests", memberStatus: ec.canRead ? "accepted" : "pending", isCreator: x.creator_id === me, peerUserId: x.creator_id, peerHandle: x.c_username || "", peerDisplayName: x.name, peerAvatarUrl: avatar(x.creator_id, x.c_avatar), updatedAt: x.updated_at, lastBody: "", lastAt: x.updated_at, lastSenderId: null, unread: false, readOnly: !ec.canWrite });
  if (!action && req.method === "GET") {
    if (!ec.canRead) return fail(req, 403, "Accept the invite to see the chain");
    let msgs;
    try { msgs = await env.DB.prepare("SELECT id, user_id AS userId, body, created_at AS createdAt, media_url AS mediaUrl, media_kind AS mediaKind, episode_id AS episodeId FROM line_chain_msgs WHERE chain_id = ?1 ORDER BY created_at ASC LIMIT 400").bind(x.id).all(); }
    catch { msgs = await env.DB.prepare("SELECT id, user_id AS userId, body, created_at AS createdAt FROM line_chain_msgs WHERE chain_id = ?1 ORDER BY created_at ASC LIMIT 400").bind(x.id).all(); } // before migration 0007
    // Group chat layout: names and small avatars for received lines.
    const ppl = await env.DB.prepare("SELECT u.id, u.name, u.username, u.avatar_url FROM event_chain_members m JOIN users u ON u.id = m.user_id WHERE m.chain_id = ?1 AND m.status = 'joined' ORDER BY (m.role = 'creator') DESC, m.created_at ASC LIMIT 400").bind(x.id).all();
    const people = (ppl.results || []).map((q) => ({ id: q.id, name: q.name || q.username || "", username: q.username || null, avatarUrl: avatar(q.id, q.avatar_url) }));
    try { // 0009: remember where this viewer was before this visit, for the personal recap and cast stories
      await env.DB.prepare("INSERT INTO line_chain_reads (user_id, chain_id, last_read_at, prev_read_at) VALUES (?1, ?2, ?3, NULL) ON CONFLICT (user_id, chain_id) DO UPDATE SET prev_read_at = last_read_at, last_read_at = excluded.last_read_at").bind(me, x.id, now()).run();
    } catch { await env.DB.prepare("INSERT INTO line_chain_reads (user_id, chain_id, last_read_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id, chain_id) DO UPDATE SET last_read_at = excluded.last_read_at").bind(me, x.id, now()).run(); }
    return json(req, { chain: { ...summary(), chainKind: x.kind || "chain", privacy: x.privacy, showMode: Boolean(x.show_mode) || ((x.kind || "chain") === "chain" && x.privacy !== "public"), season: Number(x.season || 1), posterUrl: x.poster_url || null }, messages: msgs.results, people, peerReadAt: null });
  }
  if (action === "messages" && req.method === "POST") {
    if (!ec.canWrite) return fail(req, 403, ec.canRead ? "This chain is read-only now" : "Accept the invite first");
    const b = (await body(req)) || {};
    const text = cleanChainText(b.body);
    // Photo/video drops (show mode episodes). Same media URL rule as Line photos: our own /media or https.
    // Photos use the same path as Line photos: a small data URL (shrunk on the phone) kept in D1, or https / our /media.
    const mediaUrl = typeof b.mediaUrl === "string" && (/^(https:\/\/|\/media\/)[^\s]{1,600}$/.test(b.mediaUrl) || (b.mediaUrl.length <= 140000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(b.mediaUrl))) ? b.mediaUrl : null;
    if (b.mediaUrl && !mediaUrl) return fail(req, 400, "Photo must be a small JPEG/PNG/WebP or an https link");
    const mediaKind = mediaUrl ? (b.mediaKind === "video" ? "video" : "image") : null;
    if (!text && !mediaUrl) return fail(req, 400, "Say something first");
    if (text.length > CHAIN_MSG_MAX) return fail(req, 400, "Keep it under " + CHAIN_MSG_MAX + " characters");
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM line_chain_msgs WHERE user_id = ?1 AND created_at > ?2").bind(me, new Date(Date.now() - 60000).toISOString()).first();
    if ((recent && recent.n) >= 30) return fail(req, 429, "Slow down a little");
    const message = { id: crypto.randomUUID(), userId: me, body: text, createdAt: now(), mediaUrl, mediaKind, episodeId: null };
    // A ring tagged to an episode: { episodeId } of a chain_episodes row, or { episodeStart } = the first line of an
    // automatic (gap) episode, which gets saved as a chain_episodes row so the tag sticks. Needs migration 0010.
    if (mediaUrl && (b.episodeId || b.episodeStart)) {
      try {
        if (typeof b.episodeId === "string" && /^[A-Za-z0-9:-]{8,90}$/.test(b.episodeId)) {
          const e = await env.DB.prepare("SELECT id FROM chain_episodes WHERE chain_id = ?1 AND id = ?2 AND started_at IS NOT NULL").bind(x.id, b.episodeId).first();
          if (e) message.episodeId = e.id;
        }
        const st = typeof b.episodeStart === "string" && Number.isFinite(Date.parse(b.episodeStart)) ? new Date(b.episodeStart).toISOString() : null;
        if (!message.episodeId && st) {
          const e = await env.DB.prepare("SELECT id FROM chain_episodes WHERE chain_id = ?1 AND started_at = ?2").bind(x.id, st).first();
          if (e) message.episodeId = e.id;
          else if (await env.DB.prepare("SELECT 1 AS ok FROM line_chain_msgs WHERE chain_id = ?1 AND created_at = ?2").bind(x.id, st).first()) {
            message.episodeId = crypto.randomUUID();
            await env.DB.prepare("INSERT INTO chain_episodes (id, chain_id, season, day, title, titled_by, created_at, updated_at, title_source, started_by, started_at, start_reason) VALUES (?1, ?2, ?3, ?4, NULL, NULL, ?5, ?5, 'default', NULL, ?6, 'gap')").bind(message.episodeId, x.id, Number(x.season || 1), episodeDay(st), message.createdAt, st).run();
          }
        }
      } catch { message.episodeId = null; } // before migration 0010: the ring goes by time
    }
    const ins = mediaUrl
      ? env.DB.prepare("INSERT INTO line_chain_msgs (id, chain_id, user_id, body, created_at, media_url, media_kind, episode_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)").bind(message.id, x.id, me, text, message.createdAt, mediaUrl, mediaKind, message.episodeId)
      : env.DB.prepare("INSERT INTO line_chain_msgs (id, chain_id, user_id, body, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(message.id, x.id, me, text, message.createdAt);
    await env.DB.batch([
      ins,
      env.DB.prepare("UPDATE event_chains SET updated_at = ?2 WHERE id = ?1").bind(x.id, message.createdAt),
      env.DB.prepare("INSERT INTO line_chain_reads (user_id, chain_id, last_read_at) VALUES (?1, ?2, ?3) ON CONFLICT (user_id, chain_id) DO UPDATE SET last_read_at = excluded.last_read_at").bind(me, x.id, message.createdAt),
    ]);
    return json(req, { message }, 201);
  }
  if ((action === "accept" || action === "hide") && req.method === "POST") {
    if (!ec.invited) return fail(req, 400, "There's no invite to answer");
    const ok = await ecAnswerInvite(env, x.id, me, action === "accept");
    if (!ok) return fail(req, 409, "This chain is full or closed");
    if (action === "accept" && h.tapIn) { const u = await h.currentUser(req, env); if (u) await h.tapIn(env, u, x.event_id); }
    ec.canRead = action === "accept"; ec.invited = false; ec.canWrite = action === "accept";
    return json(req, { chain: summary() });
  }
  return fail(req, 405, "Method not allowed");
}
