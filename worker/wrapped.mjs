// five Wrapped: "your <year> on five". Aggregates for the signed-in user ONLY (GET /api/wrapped?year=2026&tz=<getTimezoneOffset>).
// Privacy: every number and name comes from the caller's own activity. Anything that touches somebody else's Line (seals given, chains, people)
// goes through the same gate as the invite landing: no followers-only Lines the caller does not follow the author of, no expired Lines,
// and deleted Lines are simply gone (we join on the root row). Only counts and public profile fields (name, @handle, avatar) of other people
// leave this file; never their text. The caller's own followers-only and expired Lines count in totals but are never chosen as the "top line"
// (that slide's text goes into a PNG people share).

export const WRAPPED_MIN_YEAR = 2024;
const MAX_ROWS = 5000;
const NOT_SYSTEM = "scope NOT IN ('tapin-root','tapin-join')";

/** Bounds of the calendar year in the caller's time zone, as ISO strings comparable with created_at. tz = Date#getTimezoneOffset() (minutes, UTC minus local). */
export function yearRange(year, tzOffsetMin = 0) {
  const off = tzOffsetMin * 60000;
  return { start: new Date(Date.UTC(year, 0, 1) + off).toISOString(), end: new Date(Date.UTC(year + 1, 0, 1) + off).toISOString() };
}

/** Validates the query. Year defaults to the current one; tz is clamped to real offsets. Returns { error } for a bad year. */
/**
 * Release gate. /api/wrapped answers 404 (to everyone, signed in or not) before 2026-12-29T00:00Z, which covers every time zone's
 * 30 Dec, and after 2027-02-02T00:00Z (the app itself shows it 30 Dec 2026 to 31 Jan 2027 in the person's local time).
 * Override for testing with the Worker var WRAPPED_OPEN: "always", "never", or an ISO time to open at (still closes at the end date).
 */
export const WRAPPED_OPENS_AT = Date.UTC(2026, 11, 29);
export const WRAPPED_CLOSES_AT = Date.UTC(2027, 1, 2);
export function wrappedOpen(env, now = Date.now()) {
  const o = String((env && env.WRAPPED_OPEN) || "").trim().toLowerCase();
  if (o === "always" || o === "on") return true;
  if (o === "never" || o === "off") return false;
  const at = o ? Date.parse(o) : NaN;
  return now >= (Number.isFinite(at) ? at : WRAPPED_OPENS_AT) && now < WRAPPED_CLOSES_AT;
}

export function parseWrappedQuery(params, now = new Date()) {
  const cur = now.getUTCFullYear();
  const raw = params.get("year");
  const year = raw == null || raw === "" ? cur : Number(raw);
  if (!Number.isInteger(year) || year < WRAPPED_MIN_YEAR || year > cur) return { error: "Pick a year from " + WRAPPED_MIN_YEAR + " to " + cur };
  const t = Number(params.get("tz") ?? 0);
  const tz = Number.isFinite(t) ? Math.max(-840, Math.min(840, Math.round(t))) : 0;
  return { year, tz };
}

/** Local month / weekday / hour / date of a UTC timestamp, shifted by the caller's offset. */
export function localParts(iso, tzOffsetMin = 0) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms - tzOffsetMin * 60000);
  return { month: d.getUTCMonth(), dow: d.getUTCDay(), hour: d.getUTCHours(), date: d.toISOString().slice(0, 10) };
}
const topIndex = (arr) => { let best = -1, n = 0; arr.forEach((v, i) => { if (v > n) { n = v; best = i; } }); return best < 0 ? null : best; };

/** When the caller was on five: everything they did (lines, seals, tap ins, loves) bucketed by month, weekday and hour. */
export function rhythmOf(stamps, tzOffsetMin = 0) {
  const byMonth = Array(12).fill(0), byWeekday = Array(7).fill(0), byHour = Array(24).fill(0), byDate = new Map();
  let total = 0;
  for (const s of stamps) {
    const p = localParts(s, tzOffsetMin); if (!p) continue;
    total++; byMonth[p.month]++; byWeekday[p.dow]++; byHour[p.hour]++; byDate.set(p.date, (byDate.get(p.date) || 0) + 1);
  }
  let busiest = null;
  for (const [date, count] of byDate) if (!busiest || count > busiest.count || (count === busiest.count && date < busiest.date)) busiest = { date, count };
  return { total, byMonth, byWeekday, byHour, topMonth: topIndex(byMonth), topWeekday: topIndex(byWeekday), topHour: topIndex(byHour), busiestDay: busiest };
}

/** Rank people by how much they and the caller sealed back and forth. Ties: more seals given, then handle. */
export function rankPeople(given, received, limit = 5) {
  const m = new Map();
  for (const id of given) { const r = m.get(id) || { id, given: 0, received: 0 }; r.given++; m.set(id, r); }
  for (const id of received) { const r = m.get(id) || { id, given: 0, received: 0 }; r.received++; m.set(id, r); }
  return [...m.values()].map((r) => ({ ...r, total: r.given + r.received })).sort((a, b) => b.total - a.total || b.given - a.given || (a.id < b.id ? -1 : 1)).slice(0, limit);
}

// "can the caller see this root Line": same rules as the invite landing, in SQL. ?1 = caller, ?4 = now.
const GATE = (r) => "(" + r + ".expires_at IS NULL OR " + r + ".expires_at > ?4) AND (" + r + ".world IS NOT 'followers' OR EXISTS (SELECT 1 FROM user_follows gf WHERE gf.follower_id = ?1 AND gf.followee_id = " + r + ".user_id))";

async function rows(env, sql, ...binds) { return (await env.DB.prepare(sql).bind(...binds).all()).results || []; }
async function one(env, sql, ...binds) { return (await env.DB.prepare(sql).bind(...binds).first()) || {}; }
/** Tables that are created lazily in production (chains, members, cart) may not exist yet for a quiet account. */
async function soft(fn, fallback) { try { return await fn(); } catch (e) { if (/no such table|no such column/i.test(String(e && e.message))) return typeof fallback === "function" ? fallback() : fallback; throw e; } }

/**
 * @param env   { DB } (D1)
 * @param user  the signed-in user row (id, name, username, avatar_url, created_at)
 * @param opts  { year, tz, now?, avatar?: (id, raw) => url }
 */
export async function buildWrapped(env, user, opts) {
  const { year, tz = 0 } = opts;
  const now = opts.now ? new Date(opts.now) : new Date();
  const avatar = opts.avatar || ((id, raw) => raw || null);
  const { start, end } = yearRange(year, tz);
  const me = user.id, nowIso = now.toISOString();
  const rng = [me, start, end, nowIso]; // ?1 ?2 ?3 ?4

  // 1) the caller's own posts this year (roots = lines)
  const own = await rows(env, "SELECT id, parent_id, is_addon, body, image_url, created_at FROM line_posts WHERE user_id = ?1 AND created_at >= ?2 AND created_at < ?3 AND " + NOT_SYSTEM + " ORDER BY created_at LIMIT " + MAX_ROWS, ...rng.slice(0, 3));
  const roots = own.filter((p) => !p.parent_id);
  const lovesRow = await one(env, "SELECT COUNT(*) AS n FROM line_likes l JOIN line_posts p ON p.id = l.post_id WHERE p.user_id = ?1 AND l.created_at >= ?2 AND l.created_at < ?3", ...rng.slice(0, 3));
  const lines = { count: roots.length, photos: roots.filter((p) => p.image_url).length, loves: lovesRow.n || 0, perMonth: Array(12).fill(0) };
  for (const p of roots) { const lp = localParts(p.created_at, tz); if (lp) lines.perMonth[lp.month]++; }

  // 2) top line: most seals from other people, then loves. Public + live only (its text ends up in a shared image).
  const top = await one(env,
    "SELECT p.id, p.body, p.image_url, p.created_at, (SELECT COUNT(*) FROM line_posts c WHERE c.root_id = p.id AND c.is_addon = 0 AND c.user_id != p.user_id) AS seals, (SELECT COUNT(*) FROM line_likes l WHERE l.post_id = p.id) AS loves " +
    "FROM line_posts p WHERE p.user_id = ?1 AND p.parent_id IS NULL AND p.created_at >= ?2 AND p.created_at < ?3 AND p." + NOT_SYSTEM + " AND p.world IS NOT 'followers' AND (p.expires_at IS NULL OR p.expires_at > ?4) AND (TRIM(p.body) != '' OR p.image_url IS NOT NULL) " +
    "ORDER BY seals DESC, loves DESC, p.created_at ASC LIMIT 1", ...rng);
  const topLine = top.id && (top.seals > 0 || top.loves > 0) ? { id: top.id, body: top.body || "", imageUrl: top.image_url || null, seals: top.seals, loves: top.loves, createdAt: top.created_at } : null;

  // 3) seals: given (under other people's visible lines) and received (from other people under yours)
  const givenRows = await rows(env, "SELECT p.created_at, r.user_id AS other FROM line_posts p JOIN line_posts r ON r.id = p.root_id WHERE p.user_id = ?1 AND p.created_at >= ?2 AND p.created_at < ?3 AND p.parent_id IS NOT NULL AND p.is_addon = 0 AND p." + NOT_SYSTEM + " AND r.user_id != ?1 AND " + GATE("r") + " LIMIT " + MAX_ROWS, ...rng);
  const receivedRows = await rows(env, "SELECT c.created_at, c.user_id AS other FROM line_posts c JOIN line_posts r ON r.id = c.root_id WHERE r.user_id = ?1 AND c.created_at >= ?2 AND c.created_at < ?3 AND c.user_id != ?1 AND c.is_addon = 0 AND c." + NOT_SYSTEM + " LIMIT " + MAX_ROWS, ...rng.slice(0, 3));
  const people = rankPeople(givenRows.map((r) => r.other), receivedRows.map((r) => r.other));
  let peopleOut = [];
  if (people.length) {
    const ph = people.map((_, i) => "?" + (i + 1)).join(",");
    const us = await rows(env, "SELECT id, name, username, avatar_url FROM users WHERE id IN (" + ph + ")", ...people.map((p) => p.id));
    const byId = new Map(us.map((u) => [u.id, u]));
    peopleOut = people.filter((p) => byId.has(p.id)).map((p) => { const u = byId.get(p.id); return { name: u.name, username: u.username || null, avatarUrl: avatar(u.id, u.avatar_url), given: p.given, received: p.received, total: p.total }; });
  }

  // 4) chains joined: invited-in memberships + chains you sealed into (not yours), plus accepted private chains started this year
  const SEALED_ROOTS = "SELECT p.root_id AS root FROM line_posts p JOIN line_posts r ON r.id = p.root_id WHERE p.user_id = ?1 AND p.parent_id IS NOT NULL AND p.created_at >= ?2 AND p.created_at < ?3 AND p." + NOT_SYSTEM + " AND r.user_id != ?1 AND r." + NOT_SYSTEM + " AND " + GATE("r") + " GROUP BY p.root_id LIMIT 200";
  const joinedRoots = await soft(() => rows(env,
    "SELECT j.root_id AS root FROM (SELECT root_id, joined_at AS at FROM line_chain_members WHERE user_id = ?1 AND joined_at >= ?2 AND joined_at < ?3 UNION ALL " +
    "SELECT root_id, created_at AS at FROM line_posts WHERE user_id = ?1 AND parent_id IS NOT NULL AND created_at >= ?2 AND created_at < ?3 AND " + NOT_SYSTEM + ") j " +
    "JOIN line_posts r ON r.id = j.root_id WHERE r.user_id != ?1 AND r." + NOT_SYSTEM + " AND " + GATE("r") + " GROUP BY j.root_id ORDER BY MIN(j.at) DESC LIMIT 200", ...rng),
  () => rows(env, SEALED_ROOTS, ...rng)); // the members table is created lazily: without it, chains = the ones you sealed into
  let biggest = null;
  for (const r of joinedRoots.slice(0, 30)) {
    const n = await soft(() => one(env, "SELECT COUNT(*) AS n FROM (SELECT user_id FROM line_posts WHERE id = ?1 OR root_id = ?1 UNION SELECT user_id FROM line_chain_members WHERE root_id = ?1)", r.root),
      () => one(env, "SELECT COUNT(DISTINCT user_id) AS n FROM line_posts WHERE id = ?1 OR root_id = ?1", r.root));
    if (!biggest || (n.n || 0) > biggest.people) biggest = { people: n.n || 0 };
  }
  const direct = await soft(() => one(env, "SELECT COUNT(*) AS n FROM line_chains WHERE (a_id = ?1 OR b_id = ?1) AND status = 'accepted' AND created_at >= ?2 AND created_at < ?3", ...rng.slice(0, 3)), { n: 0 });
  const chains = { joined: joinedRoots.length + (direct.n || 0), shared: joinedRoots.length, direct: direct.n || 0, biggestPeople: biggest ? biggest.people : 0 };

  // 5) tap ins (RSVPs created this year; titles from your own events or what the app logged when you tapped in). Client fills the rest from the feed.
  const tapRows = await rows(env,
    "SELECT r.event_id AS id, r.created_at AS at, ue.title AS title, ue.start_iso AS startIso, ue.location_label AS place, " +
    "(SELECT json_extract(a.metadata_json, '$.title') FROM activity_log a WHERE a.user_id = r.user_id AND a.target_id = r.event_id AND a.event_type = 'rsvp_on' ORDER BY a.created_at DESC LIMIT 1) AS logged " +
    "FROM rsvps r LEFT JOIN user_events ue ON ue.id = r.event_id WHERE r.user_id = ?1 AND r.created_at >= ?2 AND r.created_at < ?3 ORDER BY r.created_at DESC LIMIT 300", ...rng.slice(0, 3));
  const tapIns = { count: tapRows.length, events: tapRows.map((t) => ({ id: t.id, title: t.title || t.logged || null, startIso: t.startIso || null, place: t.place || null, at: t.at })) };

  // 6) spots: stores and places you added to your plans (Wine / Dine cart)
  const spotRows = await soft(() => rows(env, "SELECT store_name AS name, MAX(store_kind) AS kind, COUNT(*) AS n FROM cart_items WHERE user_id = ?1 AND created_at >= ?2 AND created_at < ?3 AND store_name IS NOT NULL AND TRIM(store_name) != '' GROUP BY lower(TRIM(store_name)) ORDER BY n DESC, name ASC LIMIT 10", ...rng.slice(0, 3)), []);
  const spots = spotRows.map((s) => ({ name: String(s.name).trim().slice(0, 80), kind: s.kind || null, count: s.n }));

  // 7) followers
  const fg = await one(env, "SELECT COUNT(*) AS n FROM user_follows WHERE followee_id = ?1 AND created_at >= ?2 AND created_at < ?3", ...rng.slice(0, 3));
  const ft = await one(env, "SELECT COUNT(*) AS n FROM user_follows WHERE followee_id = ?1", me);
  const followers = { gained: fg.n || 0, total: ft.n || 0 };

  // 8) rhythm: every dated thing you did on five this year
  const likesGiven = await rows(env, "SELECT created_at FROM line_likes WHERE user_id = ?1 AND created_at >= ?2 AND created_at < ?3 LIMIT " + MAX_ROWS, ...rng.slice(0, 3));
  const rhythm = rhythmOf([...own.map((p) => p.created_at), ...tapRows.map((t) => t.at), ...likesGiven.map((l) => l.created_at)], tz);

  const seals = { given: givenRows.length, received: receivedRows.length };
  const hasData = lines.count + seals.given + seals.received + chains.joined + tapIns.count + spots.length + followers.gained > 0;
  return {
    year, tz, generatedAt: nowIso, hasData,
    user: { name: user.name, username: user.username || null, avatarUrl: avatar(user.id, user.avatar_url), joinedAt: user.created_at || null },
    lines, topLine, seals, people: peopleOut, chains, tapIns, spots, followers, rhythm,
  };
}
