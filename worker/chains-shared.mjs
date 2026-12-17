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


/**
 * Show mode episodes = life events (private show-mode chains only). Pure, oldest first.
 * lines:   [{ id, userId, body, createdAt, mediaUrl }]
 * markers: chain_episodes rows [{ id, started_at, title, title_source, started_by, event_id, cover_url, ended_at, start_reason }] (0009)
 * linked:  the chain's linked five event { id, title, start, end, place } or null
 * A new episode starts:
 *   - at a marker (a member tapped "new episode", or one made for a linked event),
 *   - on the first line after a gap of EPISODE_GAP_MS (6h) with no lines, unless both sides sit inside the linked event's window,
 *   - when the linked event's window opens (first line at/after its start, if the chain was already going).
 */
export const EPISODE_GAP_MS = 6 * 3600e3;
const ms = (iso) => Date.parse(iso);
const parts = (iso, tz, opts) => Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, ...opts }).formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
const weekday = (iso, tz) => parts(iso, tz, { weekday: "short" }).weekday.toLowerCase();
const hourNY = (iso, tz) => Number(parts(iso, tz, { hour: "numeric", hourCycle: "h23" }).hour);
const md = (iso, tz) => { const p = parts(iso, tz, { month: "short", day: "numeric" }); return p.month.toLowerCase() + " " + p.day; };

/** Smart default title: "fri night", "sat morning", "boston trip" (multi-day with a place), "fri – sun" (multi-day). */
export function defaultEpisodeTitle(startIso, endIso, place, tz = EPISODE_TZ) {
  // A night that runs past midnight is still one night: it only counts as multi-day once it ends after 6am the next day.
  const end = endIso || startIso;
  const multi = episodeDay(startIso, tz) !== episodeDay(end, tz) && !(episodeDay(new Date(ms(startIso) + 864e5).toISOString(), tz) === episodeDay(end, tz) && hourNY(end, tz) < 6);
  if (multi) return place ? String(place).toLowerCase() + " trip" : weekday(startIso, tz) + " – " + weekday(endIso, tz);
  const h = hourNY(startIso, tz);
  const when = h >= 17 || h < 4 ? "night" : h < 12 ? "morning" : "afternoon";
  return weekday(startIso, tz) + " " + when;
}
/** "fri dec 11" or "fri dec 11 – sun dec 13". */
export function dateRangeLabel(startIso, endIso, tz = EPISODE_TZ) {
  const a = weekday(startIso, tz) + " " + md(startIso, tz);
  if (!endIso || episodeDay(startIso, tz) === episodeDay(endIso, tz)) return a;
  return a + " – " + weekday(endIso, tz) + " " + md(endIso, tz);
}

export function buildEventEpisodes(lines, markers = [], linked = null, tz = EPISODE_TZ) {
  // A ring tagged to an episode (line_chain_msgs.episode_id = a chain_episodes id) joins that episode whatever its time,
  // and stays out of the gap walk so a late ring doesn't start a new episode.
  const markIds = new Set(markers.map((m) => m.id).filter(Boolean));
  const isTagged = (l) => Boolean(l.episodeId) && markIds.has(l.episodeId);
  const tagged = lines.filter(isTagged);
  const sorted = lines.filter((l) => !isTagged(l)).sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  const marks = markers.filter((m) => m.started_at).map((m) => ({ ...m, t: ms(m.started_at) })).sort((a, b) => a.t - b.t);
  const win = linked && linked.start ? { a: ms(linked.start) - EPISODE_GAP_MS, b: ms(linked.end || linked.start) + EPISODE_GAP_MS } : null;
  const inWin = (t) => Boolean(win) && t >= win.a && t <= win.b;
  const eps = [];
  let mi = 0, prev = null;
  const open = (at, marker, reason) => { const ep = { id: marker ? marker.id : null, startedAt: at, marker: marker || null, reason, lines: [] }; eps.push(ep); return ep; };
  for (const l of sorted) {
    const t = ms(l.createdAt);
    let ep = eps[eps.length - 1] || null;
    while (mi < marks.length && marks[mi].t <= t) {
      const mk = marks[mi++];
      if (!ep || mk.t > ms(ep.startedAt)) ep = open(mk.started_at, mk, mk.start_reason || "member");
      else if (!ep.marker) ep.marker = mk;
    }
    if (!ep) ep = open(l.createdAt, null, "first");
    else if (prev) {
      // a "new episode" marker (or linked-event start) after the previous line already began this episode, so the gap doesn't split again
      const beganHere = ms(ep.startedAt) > ms(prev.createdAt) && (Boolean(ep.marker) || ep.reason === "event");
      const gap = !beganHere && t - ms(prev.createdAt) >= EPISODE_GAP_MS;
      const sameEvent = inWin(t) && inWin(ms(prev.createdAt));
      const enteredEvent = Boolean(win) && t >= ms(linked.start) && ms(prev.createdAt) < ms(linked.start) && !(ep.marker && ep.marker.event_id === linked.id);
      if ((gap && !sameEvent) || enteredEvent) ep = open(l.createdAt, null, enteredEvent ? "event" : "gap");
    }
    ep.lines.push(l);
    prev = l;
  }
  while (mi < marks.length) { const mk = marks[mi++]; if (!eps.length || mk.t > ms(eps[eps.length - 1].startedAt)) open(mk.started_at, mk, mk.start_reason || "member"); }
  for (const l of tagged) {
    let ep = eps.find((e) => e.id === l.episodeId || (e.marker && e.marker.id === l.episodeId));
    if (!ep) { const t = ms(l.createdAt); ep = [...eps].reverse().find((e) => ms(e.startedAt) <= t) || eps[0]; }
    if (!ep) ep = open(l.createdAt, null, "first");
    ep.lines.push(l);
  }
  if (tagged.length) for (const ep of eps) ep.lines.sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  return eps.map((ep, i) => {
    const first = ep.lines[0], last = ep.lines[ep.lines.length - 1];
    const startAt = ep.startedAt || (first && first.createdAt);
    const endAt = (last && last.createdAt) || startAt;
    const mk = ep.marker;
    const isLinked = Boolean(linked) && (ep.reason === "event" || Boolean(mk && mk.event_id === linked.id) || (!mk && i === 0 && Boolean(first) && inWin(ms(first.createdAt))));
    let title = mk && mk.title ? mk.title : null;
    let source = title ? (mk.title_source || "member") : null;
    if (!title && isLinked && linked.title) { title = linked.title; source = "event"; }
    if (!title) { title = defaultEpisodeTitle(isLinked ? linked.start : startAt, isLinked ? linked.end || endAt : endAt, isLinked ? linked.place : null, tz); source = "default"; }
    const drops = ep.lines.filter((l) => l.mediaUrl);
    const next = eps[i + 1];
    const ds = isLinked && linked.start ? linked.start : startAt;
    const de = isLinked && linked.end && ms(linked.end) > ms(endAt) ? linked.end : endAt;
    return {
      id: ep.id || (mk && mk.id) || null, number: i + 1, title, titleSource: source, reason: ep.reason,
      eventId: (mk && mk.event_id) || (isLinked ? linked.id : null), startedBy: (mk && mk.started_by) || null,
      startAt, endAt, endedAt: (mk && mk.ended_at) || (next ? next.startedAt : null),
      dateLabel: dateRangeLabel(ds, de, tz),
      day: episodeDay(startAt, tz), coverUrl: (mk && mk.cover_url) || (drops[0] && drops[0].mediaUrl) || null,
      drops: drops.length, lines: ep.lines,
    };
  });
}

/** Personal "previously on…": only what THIS viewer missed since they last opened (line_chain_reads), never their own lines. Null if nothing missed. */
export function buildPersonalRecap(msgs, lastReadAt, me, opts = {}) {
  const tz = opts.tz || EPISODE_TZ;
  const since = msgs.filter((m) => (!lastReadAt || m.createdAt > lastReadAt) && m.userId !== me);
  if (!since.length) return null;
  const eps = opts.episodes || buildEventEpisodes(msgs, opts.markers || [], opts.linked || null, tz);
  const ids = new Set(since.map((m) => m.id));
  const missed = eps.filter((e) => e.lines.some((l) => ids.has(l.id)));
  const drops = since.filter((m) => m.mediaUrl);
  const sinceDay = lastReadAt ? weekday(lastReadAt, tz) : null;
  const epText = missed.map((e) => "ep " + e.number + " · " + e.title).join(", ");
  return {
    since: lastReadAt || null, sinceDay,
    newLines: since.length, newDrops: drops.length,
    photos: drops.slice(-3).map((m) => m.mediaUrl),
    people: [...new Set(since.map((m) => m.userId))],
    episodes: missed.map((e) => ({ number: e.number, title: e.title, drops: e.lines.filter((l) => ids.has(l.id) && l.mediaUrl).length })),
    text: (sinceDay ? "since you left " + sinceDay + ": " : "while you were away: ") + epText + ". " + drops.length + (drops.length === 1 ? " new drop" : " new drops") + ", " + since.length + (since.length === 1 ? " new line." : " new lines."),
  };
}

/** Cast stories: each member's drops, unseen = dropped after this viewer last opened (their own are never unseen). */
export function castStories(lines, people, sinceAt, me) {
  return people.map((p) => {
    const drops = lines.filter((l) => l.mediaUrl && l.userId === p.id).map((l) => ({ id: l.id, mediaUrl: l.mediaUrl, mediaKind: l.mediaKind || "image", body: l.body || "", createdAt: l.createdAt, episodeId: l.episodeId || null, unseen: p.id !== me && (!sinceAt || l.createdAt > sinceAt) }));
    return { ...p, drops, unseen: drops.filter((d) => d.unseen).length };
  });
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
    r = await env.DB.prepare("SELECT m.id, m.user_id AS userId, m.body, m.created_at AS createdAt, m.media_url AS mediaUrl, m.media_kind AS mediaKind, m.episode_id AS episodeId FROM line_chain_msgs m WHERE m.chain_id = ?1 ORDER BY m.created_at ASC LIMIT 1000").bind(chainId).all();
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

const ms0 = (iso) => Date.parse(iso);

/** chain_episodes rows; v3 = migration 0009 applied (started_at column exists). */
async function loadMarkers(env, chainId) {
  try { return { markers: (await env.DB.prepare("SELECT id, day, title, cover_url, event_id, title_source, started_by, started_at, ended_at, start_reason FROM chain_episodes WHERE chain_id = ?1").bind(chainId).all()).results || [], v3: true }; }
  catch { try { return { markers: (await env.DB.prepare("SELECT id, day, title, cover_url FROM chain_episodes WHERE chain_id = ?1").bind(chainId).all()).results || [], v3: false }; } catch { return { markers: [], v3: false }; } }
}

/** Title, dates and place of a linked five event: user events from D1, seeded events from the seed list. */
async function linkedEvent(env, eventId) {
  if (!hasEvent(eventId)) return null;
  try {
    const ue = await env.DB.prepare("SELECT id, title, start_iso, end_iso, location_label, venue FROM user_events WHERE id = ?1").bind(eventId).first();
    if (ue) return { id: ue.id, title: ue.title, start: ue.start_iso, end: ue.end_iso || null, place: ue.location_label || ue.venue || null };
  } catch {}
  return null;
}

/**
 * When this viewer last opened the chain, before this visit. The chat GET moves last_read_at forward, so after 0009
 * it first copies the old value into prev_read_at; the recap and stories use prev_read_at for this visit.
 */
async function viewerSince(env, chainId, me) {
  try {
    const r = await env.DB.prepare("SELECT last_read_at AS at, prev_read_at AS prev FROM line_chain_reads WHERE chain_id = ?1 AND user_id = ?2").bind(chainId, me).first();
    if (!r) return null;
    return r.prev !== undefined && r.prev !== null ? r.prev : r.at;
  } catch {
    const r = await env.DB.prepare("SELECT last_read_at AS at FROM line_chain_reads WHERE chain_id = ?1 AND user_id = ?2").bind(chainId, me).first();
    return r ? r.at : null;
  }
}

/**
 * h: { currentUser, json, fail, body, avatar, now, limited, tapIn }
 */
export async function handleSharedChains(req, env, p, url, h) {
  const { currentUser, json, fail, body, avatar } = h;
  const isRoute = p === "/api/chains/groups" || p === "/api/chains/discover" || /^\/api\/users\/[^/]+\/chains$/.test(p) || /^\/api\/chains\/[A-Za-z0-9-]{8,64}\/(episodes|recap|messages\/[A-Za-z0-9-]{8,64}\/react|stories)$/.test(p) || /^\/api\/events\/[^/]+\/crews$/.test(p) || /^\/api\/event-chains\/[A-Za-z0-9-]{8,64}\/keep$/.test(p);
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

  const m = /^\/api\/chains\/([A-Za-z0-9-]{8,64})\/(episodes|recap|messages\/([A-Za-z0-9-]{8,64})\/react|stories)$/.exec(p);
  if (!m || !ID.test(m[1])) return fail(req, 404, "Not found");
  let row = await memberRow(env, m[1], me);
  let isMember = row && (row.creator_id === me || row.myStatus === "joined");
  let direct = null;
  if (!row) {
    // 1:1 line chains are private (just you two): show mode is always available there.
    direct = await env.DB.prepare("SELECT c.id, c.a_id, c.b_id FROM line_chains c WHERE c.id = ?1 AND (c.a_id = ?2 OR c.b_id = ?2)").bind(m[1], me).first();
    if (direct) { row = { id: direct.id, event_id: null, season: 1, show_mode: 1, kind: "chain", privacy: "invite" }; isMember = true; }
  }
  if (!isMember) return fail(req, 404, "Chain not found");

  // Show mode (episodes, recap, cast stories) is for every private chain: 1:1, and group chains that aren't public.
  // Public chains, crews and communities stay chat-first.
  const showOn = Boolean(direct) || ((row.kind || "chain") === "chain" && row.privacy !== "public") || Boolean(row.show_mode);

  if (m[2] === "episodes" && req.method === "GET") {
    const lines = await loadLines(env, row.id);
    if (!showOn) {
      let meta = [];
      try { meta = (await env.DB.prepare("SELECT day, title, cover_url FROM chain_episodes WHERE chain_id = ?1").bind(row.id).all()).results || []; } catch {}
      return json(req, { chain: card(row, me, avatar), season: Number(row.season || 1), showMode: false, episodes: groupEpisodes(lines, meta) });
    }
    const { markers, v3 } = await loadMarkers(env, row.id);
    const linked = await linkedEvent(env, row.event_id);
    const episodes = v3 ? buildEventEpisodes(lines, markers, linked) : groupEpisodes(lines, markers);
    return json(req, { chain: card(row, me, avatar), season: Number(row.season || 1), showMode: true, eventBased: v3, gapHours: EPISODE_GAP_MS / 3600e3, linkedEvent: linked, episodes });
  }
  if (m[2] === "episodes" && req.method === "POST") {
    const b = (await body(req)) || {};
    const title = cleanEpisodeTitle(b.title);
    if (showOn && !(typeof b.day === "string" && b.day)) { // a { day, title } body keeps the older per-day titling
      // "new episode": a member starts one now, optionally named or linked to a five event. Or rename one: { episodeId, title }.
      const { v3 } = await loadMarkers(env, row.id);
      if (!v3) return fail(req, 409, "Event episodes need migration 0009 first");
      if (typeof b.episodeId === "string" && b.episodeId) {
        if (!title) return fail(req, 400, "Name the episode");
        const r = await env.DB.prepare("UPDATE chain_episodes SET title = ?3, title_source = 'member', titled_by = ?4, updated_at = ?5 WHERE chain_id = ?1 AND id = ?2").bind(row.id, b.episodeId, title, me, t).run();
        if (!(r && r.meta && r.meta.changes)) return fail(req, 404, "Episode not found");
        return json(req, { ok: true, id: b.episodeId, title });
      }
      const eventId = typeof b.eventId === "string" && EVENT_ID.test(b.eventId) ? b.eventId : null;
      const ev = eventId ? await linkedEvent(env, eventId) : null;
      if (eventId && !ev) return fail(req, 404, "Event not found");
      const id = crypto.randomUUID();
      const startedAt = ev && ev.start && ms0(ev.start) < ms0(t) ? ev.start : t;
      await env.DB.batch([
        env.DB.prepare("UPDATE chain_episodes SET ended_at = ?2 WHERE chain_id = ?1 AND ended_at IS NULL").bind(row.id, startedAt),
        env.DB.prepare("INSERT INTO chain_episodes (id, chain_id, season, day, title, titled_by, created_at, updated_at, event_id, title_source, started_by, started_at, start_reason) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?8, ?9, ?6, ?10, 'member')")
          .bind(id, row.id, Number(row.season || 1), episodeDay(startedAt), title || (ev ? ev.title : null), me, t, eventId, title ? "member" : ev ? "event" : "default", startedAt),
      ]);
      return json(req, { ok: true, id, title: title || (ev ? ev.title : null), startedAt }, 201);
    }
    const day = typeof b.day === "string" && DAY.test(b.day) ? b.day : "";
    if (!day || !title) return fail(req, 400, "Pick a day and a title");
    await env.DB.prepare("INSERT INTO chain_episodes (id, chain_id, season, day, title, titled_by, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7) ON CONFLICT (chain_id, day) DO UPDATE SET title = excluded.title, titled_by = excluded.titled_by, updated_at = excluded.updated_at")
      .bind(row.id + ":" + day, row.id, Number(row.season || 1), day, title, me, t).run();
    return json(req, { ok: true, day, title });
  }
  if (m[2] === "recap" && req.method === "GET") {
    if (!showOn) return json(req, { recap: null, showMode: false });
    const lines = await loadLines(env, row.id);
    const since = await viewerSince(env, row.id, me);
    const { markers, v3 } = await loadMarkers(env, row.id);
    const recap = v3 ? buildPersonalRecap(lines, since, me, { markers, linked: await linkedEvent(env, row.event_id) }) : buildRecap(lines, since, me);
    return json(req, { recap, viewer: me });
  }
  if (m[2] === "stories" && req.method === "GET") {
    if (!showOn) return json(req, { cast: [], showMode: false });
    const lines = await loadLines(env, row.id);
    const since = await viewerSince(env, row.id, me);
    let ppl;
    if (direct) ppl = await env.DB.prepare("SELECT id, name, username, avatar_url FROM users WHERE id IN (?1, ?2) ORDER BY (id = ?3) DESC").bind(direct.a_id, direct.b_id, me).all();
    else ppl = await env.DB.prepare("SELECT u.id, u.name, u.username, u.avatar_url FROM event_chain_members mm JOIN users u ON u.id = mm.user_id WHERE mm.chain_id = ?1 AND mm.status = 'joined' ORDER BY (mm.role = 'creator') DESC, mm.created_at ASC LIMIT 100").bind(row.id).all();
    const people = (ppl.results || []).map((q) => ({ id: q.id, name: q.name || q.username || "", username: q.username || null, avatarUrl: avatar(q.id, q.avatar_url) }));
    return json(req, { since, cast: castStories(lines, people, since, me) });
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
