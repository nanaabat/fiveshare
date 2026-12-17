// Shared chains / crews / community pines + show mode (episodes, reactions, recap).
// One model with Five Pine: event_chains.kind = chain | crew | community, join_mode approve (default) | open.
// Tables: migrations 0004 (event chains) + 0007 (shared columns, chain_episodes, chain_msg_reactions) + 0008 (nullable limit/event).
// Messages stay in line_chain_msgs (chain_id = event_chains.id). Only joined members read episodes, react or see the recap.
// Routes (handleSharedChains returns null when the path is not one of them):
//   POST /api/chains/groups                 create a chain (no event needed) or a community pine
//   GET  /api/chains/discover               open chains/crews/communities you can ask to join
//   GET  /api/users/:handle/chains          public chains on a profile
//   GET  /api/chains/:id/episodes           episodes (one per America/New_York day) with their lines
//   POST /api/chains/:id/episodes           title an episode { day, title }
//   POST /api/chains/:id/messages/:mid/react  toggle an audience reaction { emoji }
//   GET  /api/chains/:id/recap              "previously on…" since your last read
//   POST /api/events/:id/crews              start a crew for a five event
//   POST /api/event-chains/:id/keep         "Same people again?": the lasting chain, joined by whoever taps

import { EC_LIMITS, EC_PRIVACY, cleanChainName, isReadOnly } from "./event-chains.mjs";

export const KINDS = ["chain", "crew", "community"];
export const JOIN_MODES = ["approve", "open"];
export const REACTIONS = ["❤️", "😂", "🔥", "😍", "🪩", "😭", "👀"];
export const EPISODE_TZ = "America/New_York";
export const CREW_CLOSE_MS = 24 * 3600e3;
export const COMMUNITY_MAX = 100000;
export const EPISODE_TITLE_MAX = 40;
const ID = /^[A-Za-z0-9-]{8,64}$/;
const EVENT_ID = /^[A-Za-z0-9_:-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const noEventId = (id) => "none:" + id;
export const hasEvent = (eventId) => Boolean(eventId) && !String(eventId).startsWith("none:");

/** Member limit rules: chain and crew take 4/8/12/24; community takes no limit (null) or a number above 24. */
export function validLimit(kind, limit) {
  if (kind === "community") {
    if (limit == null || limit === "" || limit === "none") return { ok: true, value: null };
    const n = Number(limit);
    return Number.isInteger(n) && n > 24 && n <= COMMUNITY_MAX ? { ok: true, value: n } : { ok: false };
  }
  const n = Number(limit);
  return EC_LIMITS.includes(n) ? { ok: true, value: n } : { ok: false };
}

/** Validate a create body for any kind. eventId is required for crews only. */
export function validateShared(b, { kind: forced } = {}) {
  if (!b || typeof b !== "object") return { error: "Invalid JSON body" };
  const kind = forced || (KINDS.includes(b.kind) ? b.kind : "chain");
  if (!KINDS.includes(kind)) return { error: "Unknown kind" };
  const lim = validLimit(kind, b.limit);
  if (!lim.ok) return { error: kind === "community" ? "Pick no limit or a number above 24" : "Pick a limit of 4, 8, 12 or 24" };
  const privacy = EC_PRIVACY.includes(b.privacy) ? b.privacy : null;
  if (!privacy) return { error: "Pick who can see it" };
  const joinMode = b.joinMode == null ? "approve" : JOIN_MODES.includes(b.joinMode) ? b.joinMode : null;
  if (!joinMode) return { error: "Pick approve or open" };
  const eventId = typeof b.eventId === "string" && b.eventId ? b.eventId : null;
  if (eventId && !EVENT_ID.test(eventId)) return { error: "Bad event id" };
  if (kind === "crew" && !eventId) return { error: "A crew needs a five event" };
  const name = cleanChainName(b.name) || (kind === "crew" ? "the crew" : kind === "community" ? "" : "my chain");
  if (!name) return { error: "Name your pine" };
  const showMode = b.showMode == null ? kind === "chain" && privacy !== "public" : Boolean(b.showMode); // private chains open in show mode
  const posterUrl = typeof b.posterUrl === "string" && /^(https:\/\/|\/)[^\s]{1,400}$/.test(b.posterUrl) ? b.posterUrl : null;
  return { value: { kind, limit: lim.value, privacy, joinMode, eventId, name, showMode, posterUrl } };
}

/** YYYY-MM-DD for an ISO time in America/New_York: the episode a line belongs to. */
export function episodeDay(iso, tz = EPISODE_TZ) {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t) => (parts.find((p) => p.type === t) || {}).value;
  return get("year") + "-" + get("month") + "-" + get("day");
}

/** Group lines (oldest first) into episodes, one per calendar day. Titles/covers come from chain_episodes rows when set. */
export function groupEpisodes(msgs, meta = [], tz = EPISODE_TZ) {
  const byDay = new Map(meta.map((m) => [m.day, m]));
  const eps = [];
  for (const m of [...msgs].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))) {
    const day = episodeDay(m.createdAt, tz);
    let ep = eps[eps.length - 1];
    if (!ep || ep.day !== day) { ep = { number: eps.length + 1, day, title: null, coverUrl: null, drops: 0, lines: [] }; eps.push(ep); }
    ep.lines.push(m);
    if (m.mediaUrl) { ep.drops += 1; if (!ep.coverUrl) ep.coverUrl = m.mediaUrl; }
  }
  for (const ep of eps) { const x = byDay.get(ep.day); if (x) { ep.title = x.title || null; ep.coverUrl = x.cover_url || ep.coverUrl; } }
  return eps;
}

/** "Previously on…": what happened since the viewer last read. */
export function buildRecap(msgs, lastReadAt, me, tz = EPISODE_TZ) {
  const since = msgs.filter((m) => (!lastReadAt || m.createdAt > lastReadAt) && m.userId !== me);
  if (!since.length) return null;
  const eps = groupEpisodes(msgs, [], tz);
  const firstNewDay = episodeDay(since[0].createdAt, tz);
  const prev = eps.filter((e) => e.day < firstNewDay).pop() || null;
  return {
    newLines: since.length,
    newDrops: since.filter((m) => m.mediaUrl).length,
    photos: since.filter((m) => m.mediaUrl).slice(-3).map((m) => m.mediaUrl),
    people: [...new Set(since.map((m) => m.userId))],
    previous: prev ? { number: prev.number, day: prev.day, title: prev.title, drops: prev.drops } : null,
  };
}

/** Lasting chain from a crew ("Same people again?"): anyone who was in the crew can tap; whoever taps joins. */
export function keepDecision({ crew, myStatus, kept, keptCount }) {
  if (!crew || crew.kind !== "crew") return { status: 400, error: "Only crews can become a lasting chain" };
  if (myStatus !== "joined") return { status: 403, error: "Only people in the crew can keep it" };
  if (kept && kept.member_limit != null && keptCount >= kept.member_limit) return { status: 409, error: "The lasting chain is full" };
  return { ok: kept ? "join" : "create" };
}

export function cleanEpisodeTitle(v) { return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, EPISODE_TITLE_MAX); }

const ROW = "SELECT ec.*, u.name AS c_name, u.username AS c_username, u.avatar_url AS c_avatar, " +
  "(SELECT COUNT(*) FROM event_chain_members m WHERE m.chain_id = ec.id AND m.status = 'joined') AS cnt, " +
  "(SELECT m.status FROM event_chain_members m WHERE m.chain_id = ec.id AND m.user_id = ?1) AS myStatus, " +
  "EXISTS(SELECT 1 FROM user_follows f WHERE f.follower_id = ?1 AND f.followee_id = ec.creator_id) AS follows, " +
  "EXISTS(SELECT 1 FROM event_chain_blocks b WHERE b.creator_id = ec.creator_id AND b.blocked_id = ?1) AS blocked " +
  "FROM event_chains ec JOIN users u ON u.id = ec.creator_id ";

function card(row, me, avatar) {
  const isCreator = Boolean(me) && row.creator_id === me;
  return {
    id: row.id, kind: row.kind || "chain", name: row.name, privacy: row.privacy, joinMode: row.join_mode || "approve", limit: row.member_limit ?? null, count: Number(row.cnt || 0),
    eventId: hasEvent(row.event_id) ? row.event_id : null, showMode: Boolean(row.show_mode), season: Number(row.season || 1), posterUrl: row.poster_url || null,
    closesAt: row.closes_at || null, originChainId: row.origin_chain_id || null, status: isReadOnly(row) ? "closed" : "open",
    by: { id: row.creator_id, name: row.c_name || row.c_username || "", username: row.c_username || null, avatarUrl: avatar(row.creator_id, row.c_avatar) },
    isCreator, isMember: isCreator || row.myStatus === "joined", myRequest: row.myStatus === "requested" ? "requested" : "none", createdAt: row.created_at,
  };
}
const visible = (row, me) => {
  if (me && row.creator_id === me) return true;
  if (row.blocked) return false;
  if (row.myStatus === "joined" || row.myStatus === "invited") return true;
  if (row.privacy === "invite") return false;
  if (row.privacy === "followers") return Boolean(row.follows) || row.myStatus === "requested";
  return true;
};

async function insertChain(env, v, me, t, extra = {}) {
  const id = crypto.randomUUID();
  const eventId = v.eventId || noEventId(id);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO event_chains (id, creator_id, event_id, source_post_id, name, privacy, member_limit, status, event_end_at, created_at, updated_at, kind, join_mode, origin_chain_id, show_mode, season, closes_at, poster_url) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'open', NULL, ?8, ?8, ?9, ?10, ?11, ?12, 1, ?13, ?14)")
      .bind(id, me, eventId, extra.postId || null, v.name, v.privacy, v.limit, t, v.kind, v.joinMode, extra.originChainId || null, v.showMode ? 1 : 0, extra.closesAt || null, v.posterUrl || null),
    env.DB.prepare("INSERT INTO event_chain_members (chain_id, user_id, status, role, decided_by, decided_at, created_at) VALUES (?1, ?2, 'joined', 'creator', ?2, ?3, ?3)").bind(id, me, t),
  ]);
  return id;
}

async function eventEndFor(env, eventId) {
  try {
    const ue = await env.DB.prepare("SELECT start_iso, end_iso FROM user_events WHERE id = ?1").bind(eventId).first();
    const end = ue ? ue.end_iso || ue.start_iso : null;
    return end && Number.isFinite(Date.parse(end)) ? new Date(Date.parse(end)).toISOString() : null;
  } catch { return null; }
}

async function memberRow(env, id, me) { return env.DB.prepare(ROW + "WHERE ec.id = ?2").bind(me || "", id).first(); }

async function loadLines(env, chainId) {
  let r;
  try {
    r = await env.DB.prepare("SELECT m.id, m.user_id AS userId, m.body, m.created_at AS createdAt, m.media_url AS mediaUrl, m.media_kind AS mediaKind FROM line_chain_msgs m WHERE m.chain_id = ?1 ORDER BY m.created_at ASC LIMIT 1000").bind(chainId).all();
  } catch {
    r = await env.DB.prepare("SELECT m.id, m.user_id AS userId, m.body, m.created_at AS createdAt FROM line_chain_msgs m WHERE m.chain_id = ?1 ORDER BY m.created_at ASC LIMIT 1000").bind(chainId).all();
  }
  const lines = r.results || [];
  if (!lines.length) return lines;
  try {
    const rx = await env.DB.prepare("SELECT x.msg_id AS msgId, x.emoji, x.user_id AS userId FROM chain_msg_reactions x JOIN line_chain_msgs m ON m.id = x.msg_id WHERE m.chain_id = ?1").bind(chainId).all();
    const by = new Map();
    for (const x of rx.results || []) { const a = by.get(x.msgId) || []; a.push(x); by.set(x.msgId, a); }
    for (const l of lines) { const a = by.get(l.id) || []; const counts = {}; for (const x of a) counts[x.emoji] = (counts[x.emoji] || 0) + 1; l.reactions = counts; l.reactedBy = a; }
  } catch {}
  return lines;
}

/**
 * h: { currentUser, json, fail, body, avatar, now, limited, tapIn }
 */
export async function handleSharedChains(req, env, p, url, h) {
  const { currentUser, json, fail, body, avatar } = h;
  const isRoute = p === "/api/chains/groups" || p === "/api/chains/discover" || /^\/api\/users\/[^/]+\/chains$/.test(p) || /^\/api\/chains\/[A-Za-z0-9-]{8,64}\/(episodes|recap|messages\/[A-Za-z0-9-]{8,64}\/react)$/.test(p) || /^\/api\/events\/[^/]+\/crews$/.test(p) || /^\/api\/event-chains\/[A-Za-z0-9-]{8,64}\/keep$/.test(p);
  if (!isRoute) return null;
  const u = await currentUser(req, env);
  const me = u ? u.id : "";
  const t = h.now ? h.now() : new Date().toISOString();

  if (p === "/api/chains/discover" && req.method === "GET") {
    const kind = KINDS.includes(url.searchParams.get("kind")) ? url.searchParams.get("kind") : null;
    const r = await env.DB.prepare(ROW + "WHERE ec.status = 'open' AND ec.privacy != 'invite' " + (kind ? "AND ec.kind = ?2 " : "") + "ORDER BY ec.created_at DESC LIMIT 60").bind(me, ...(kind ? [kind] : [])).all();
    const rows = (r.results || []).filter((x) => visible(x, me) && !isReadOnly(x) && x.myStatus !== "joined" && x.creator_id !== me && x.myStatus !== "declined" && x.myStatus !== "removed");
    return json(req, { chains: rows.slice(0, 30).map((x) => card(x, me, avatar)) });
  }
  const prof = /^\/api\/users\/([^/]+)\/chains$/.exec(p);
  if (prof && req.method === "GET") {
    const handle = decodeURIComponent(prof[1]).replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9_.]{1,30}$/.test(handle)) return fail(req, 400, "Bad handle");
    const who = await env.DB.prepare("SELECT id FROM users WHERE lower(username) = ?1").bind(handle).first();
    if (!who) return fail(req, 404, "No one on five goes by @" + handle);
    const r = await env.DB.prepare(ROW + "WHERE ec.creator_id = ?2 AND ec.status = 'open' ORDER BY ec.created_at DESC LIMIT 40").bind(me, who.id).all();
    const rows = (r.results || []).filter((x) => visible(x, me) && (x.privacy === "public" || me === who.id || x.myStatus === "joined"));
    return json(req, { chains: rows.map((x) => card(x, me, avatar)) });
  }
  if (!u) return fail(req, 401, "Sign in first");

  if (p === "/api/chains/groups" && req.method === "POST") {
    if (h.limited && h.limited("chain-create:" + me, 10)) return fail(req, 429, "Slow down a little");
    const v = validateShared((await body(req)) || {});
    if (v.error) return fail(req, 400, v.error);
    if (v.value.kind === "crew") return fail(req, 400, "Start crews from the event");
    let id;
    try { id = await insertChain(env, v.value, me, t); }
    catch { return fail(req, 409, v.value.kind === "community" ? "Community pines need migration 0008 first" : "You already have an open chain for this event"); }
    if (v.value.eventId && h.tapIn) await h.tapIn(env, u, v.value.eventId);
    return json(req, { chain: card(await memberRow(env, id, me), me, avatar) }, 201);
  }
  const crew = /^\/api\/events\/([^/]+)\/crews$/.exec(p);
  if (crew && req.method === "POST") {
    const eventId = decodeURIComponent(crew[1]);
    if (!EVENT_ID.test(eventId)) return fail(req, 400, "Bad event id");
    const v = validateShared({ ...((await body(req)) || {}), eventId }, { kind: "crew" });
    if (v.error) return fail(req, 400, v.error);
    const end = await eventEndFor(env, eventId);
    let id;
    try { id = await insertChain(env, v.value, me, t, { closesAt: end ? new Date(Date.parse(end) + CREW_CLOSE_MS).toISOString() : null }); }
    catch { return fail(req, 409, "You already started something for this event"); }
    if (h.tapIn) await h.tapIn(env, u, eventId);
    return json(req, { chain: card(await memberRow(env, id, me), me, avatar) }, 201);
  }
  if (crew && req.method === "GET") return null;

  const keep = /^\/api\/event-chains\/([A-Za-z0-9-]{8,64})\/keep$/.exec(p);
  if (keep && req.method === "POST") {
    const row = await memberRow(env, keep[1], me);
    if (!row) return fail(req, 404, "Chain not found");
    const kept = await env.DB.prepare("SELECT ec.*, (SELECT COUNT(*) FROM event_chain_members m WHERE m.chain_id = ec.id AND m.status = 'joined') AS cnt FROM event_chains ec WHERE ec.origin_chain_id = ?1 AND ec.status = 'open' ORDER BY ec.created_at ASC LIMIT 1").bind(row.id).first();
    const d = keepDecision({ crew: { kind: row.kind || "chain" }, myStatus: row.creator_id === me ? "joined" : row.myStatus, kept, keptCount: kept ? Number(kept.cnt || 0) : 0 });
    if (d.error) return fail(req, d.status, d.error);
    let id;
    if (d.ok === "create") {
      id = await insertChain(env, { kind: "chain", limit: row.member_limit, privacy: "invite", joinMode: "approve", eventId: null, name: row.name, showMode: true, posterUrl: row.poster_url || null }, me, t, { originChainId: row.id });
    } else {
      id = kept.id;
      await env.DB.prepare("INSERT INTO event_chain_members (chain_id, user_id, status, role, decided_by, decided_at, created_at) VALUES (?1, ?2, 'joined', 'member', ?2, ?3, ?3) ON CONFLICT (chain_id, user_id) DO UPDATE SET status = 'joined', decided_at = excluded.decided_at WHERE event_chain_members.status NOT IN ('removed', 'declined')").bind(id, me, t).run();
    }
    return json(req, { chain: card(await memberRow(env, id, me), me, avatar) }, d.ok === "create" ? 201 : 200);
  }

  const m = /^\/api\/chains\/([A-Za-z0-9-]{8,64})\/(episodes|recap|messages\/([A-Za-z0-9-]{8,64})\/react)$/.exec(p);
  if (!m || !ID.test(m[1])) return fail(req, 404, "Not found");
  const row = await memberRow(env, m[1], me);
  const isMember = row && (row.creator_id === me || row.myStatus === "joined");
  if (!isMember) return fail(req, 404, "Chain not found");

  if (m[2] === "episodes" && req.method === "GET") {
    const lines = await loadLines(env, row.id);
    let meta = [];
    try { meta = (await env.DB.prepare("SELECT day, title, cover_url FROM chain_episodes WHERE chain_id = ?1").bind(row.id).all()).results || []; } catch {}
    return json(req, { chain: card(row, me, avatar), season: Number(row.season || 1), episodes: groupEpisodes(lines, meta) });
  }
  if (m[2] === "episodes" && req.method === "POST") {
    const b = (await body(req)) || {};
    const day = typeof b.day === "string" && DAY.test(b.day) ? b.day : "";
    const title = cleanEpisodeTitle(b.title);
    if (!day || !title) return fail(req, 400, "Pick a day and a title");
    await env.DB.prepare("INSERT INTO chain_episodes (id, chain_id, season, day, title, titled_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7) ON CONFLICT (chain_id, day) DO UPDATE SET title = excluded.title, titled_by = excluded.titled_by, updated_at = excluded.updated_at")
      .bind(row.id + ":" + day, row.id, Number(row.season || 1), day, title, me, t).run();
    return json(req, { ok: true, day, title });
  }
  if (m[2] === "recap" && req.method === "GET") {
    const lines = await loadLines(env, row.id);
    const read = await env.DB.prepare("SELECT last_read_at AS at FROM line_chain_reads WHERE chain_id = ?1 AND user_id = ?2").bind(row.id, me).first();
    return json(req, { recap: buildRecap(lines, read ? read.at : null, me) });
  }
  if (m[3] && req.method === "POST") {
    const b = (await body(req)) || {};
    if (!REACTIONS.includes(b.emoji)) return fail(req, 400, "Pick a reaction");
    const msg = await env.DB.prepare("SELECT id FROM line_chain_msgs WHERE id = ?1 AND chain_id = ?2").bind(m[3], row.id).first();
    if (!msg) return fail(req, 404, "Line not found");
    const had = await env.DB.prepare("SELECT 1 AS yes FROM chain_msg_reactions WHERE msg_id = ?1 AND user_id = ?2 AND emoji = ?3").bind(msg.id, me, b.emoji).first();
    if (had) await env.DB.prepare("DELETE FROM chain_msg_reactions WHERE msg_id = ?1 AND user_id = ?2 AND emoji = ?3").bind(msg.id, me, b.emoji).run();
    else await env.DB.prepare("INSERT INTO chain_msg_reactions (msg_id, user_id, emoji, created_at) VALUES (?1, ?2, ?3, ?4)").bind(msg.id, me, b.emoji, t).run();
    const c = await env.DB.prepare("SELECT COUNT(*) AS n FROM chain_msg_reactions WHERE msg_id = ?1 AND emoji = ?2").bind(msg.id, b.emoji).first();
    return json(req, { emoji: b.emoji, mine: !had, count: Number((c && c.n) || 0) });
  }
  return fail(req, 405, "Method not allowed");
}
