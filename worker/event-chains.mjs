// Event chains: a chain a person starts from an event post, with a privacy setting and a member limit (SPEC: five-line-preview/line-groupchain/SPEC.md).
// Rules (Jesse): EVERY chain is ask to join and only the creator approves. Invite only chains never show on the Ladder.
// Only the creator approves and invites; members can suggest (that makes a request the creator decides). The creator can remove or block;
// anyone can report. Approving taps the person in. Chat and plans are served to joined members only, and go read-only at event end + 3h.
// Tables: worker/migrations/0004_event_chains.sql (event_chains, event_chain_members, event_chain_blocks, event_chain_reports).
// Messages reuse line_chain_msgs / line_chain_reads (chain_id = the event chain id), served by line-chains.mjs after ecChatAccess().
// The Ladder repost is synthesized from event_chains (no line_posts row), so no post counts, profiles or threads change.

export const EC_LIMITS = [4, 8, 12, 24];
export const EC_PRIVACY = ["public", "followers", "invite"];
export const EC_NAME_MAX = 60;
export const EC_READ_ONLY_MS = 3 * 3600e3;
export const EC_FACES_PUBLIC = 5;
const ID = /^[A-Za-z0-9-]{8,64}$/;
const EVENT_ID = /^[A-Za-z0-9_:-]{1,64}$/;

export function cleanChainName(v) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, EC_NAME_MAX);
}
export function cleanReason(v) { return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 280); }

/** Validate the create body the same way the client builds it (line-groupchain.ts createBody). */
export function validateCreate(b) {
  if (!b || typeof b !== "object") return { error: "Invalid JSON body" };
  const eventId = typeof b.eventId === "string" ? b.eventId : "";
  if (!EVENT_ID.test(eventId)) return { error: "Pick an event for the chain" };
  const postId = typeof b.postId === "string" && b.postId ? b.postId.slice(0, 80) : null;
  const limit = Number(b.limit);
  if (!EC_LIMITS.includes(limit)) return { error: "Pick a limit of 4, 8, 12 or 24" };
  const privacy = EC_PRIVACY.includes(b.privacy) ? b.privacy : null;
  if (!privacy) return { error: "Pick who can see the chain" };
  const name = cleanChainName(b.name) || "going together";
  const invite = [...new Set((Array.isArray(b.invite) ? b.invite : []).filter((h) => typeof h === "string").map((h) => h.trim().replace(/^@/, "").toLowerCase()).filter((h) => /^[a-z0-9_.]{1,30}$/.test(h)))].slice(0, limit - 1);
  return { value: { eventId, postId, limit, privacy, name, invite } };
}

/** Read-only once the event is over by 3 hours (the chain closes then). */
export function isReadOnly(chain, now = Date.now()) {
  if (!chain) return true;
  if (chain.status === "closed") return true;
  // Crews (and any chain with closes_at) close at closes_at: event end + 24h for crews (migration 0007).
  const closes = chain.closes_at ? Date.parse(chain.closes_at) : NaN;
  if (Number.isFinite(closes) && now >= closes) return true;
  const end = chain.event_end_at ? Date.parse(chain.event_end_at) : NaN;
  return Number.isFinite(end) && now > end + EC_READ_ONLY_MS;
}

/** Can this viewer see the chain at all? Blocked people never see the creator's chains. Invite only: creator, members, invitees. */
export function canSee({ chain, myStatus, blocked, follows, isCreator }) {
  if (isCreator) return true;
  if (blocked) return false;
  if (myStatus === "joined" || myStatus === "invited") return true;
  if (chain.privacy === "invite") return false;
  if (chain.privacy === "followers") return Boolean(follows) || myStatus === "requested";
  return true;
}

/** What asking to join does for this viewer: "join" (invited: accept), "request", or a refusal with an HTTP status. No auto join anywhere. */
export function requestDecision({ chain, myStatus, blocked, follows, count, isCreator, now = Date.now() }) {
  if (isCreator || myStatus === "joined") return { ok: "member" };
  if (blocked) return { status: 403, error: "This chain isn't open to you" };
  if (myStatus === "declined" || myStatus === "removed") return { status: 403, error: "This chain isn't open to you" };
  if (myStatus === "requested") return { ok: "already" };
  if (isReadOnly(chain, now)) return { status: 409, error: "This chain is closed" };
  if (chain.member_limit != null && count >= chain.member_limit) return { status: 409, error: "This chain is full" };
  if (myStatus === "invited") return { ok: "join" };
  if (chain.privacy === "invite") return { status: 403, error: "This chain is invite only" };
  if (chain.privacy === "followers" && !follows) return { status: 403, error: "Only people who follow the creator can ask" };
  // join_mode 'open' (migration 0007) joins straight away up to the limit; the default 'approve' waits for the creator.
  return { ok: chain.join_mode === "open" ? "join" : "request" };
}

/** Viewer-facing chain. Non-members get name, privacy, count, limit and the first faces only; members get the member list and plans. */
export function shapeEventChain(row, ctx) {
  const { me, faces = [], requests = 0, avatar = (_id, v) => v || null, now = Date.now() } = ctx;
  const isCreator = Boolean(me) && row.creator_id === me;
  const isMember = isCreator || row.myStatus === "joined";
  const face = (f) => ({ id: f.id, name: f.name || f.username || "", username: f.username || null, avatarUrl: avatar(f.id, f.avatar_url) });
  const readOnly = isReadOnly(row, now);
  const out = {
    id: row.id, name: row.name, eventId: row.event_id, postId: row.source_post_id || null, privacy: row.privacy, limit: row.member_limit, count: Number(row.cnt || 0),
    by: face({ id: row.creator_id, name: row.c_name, username: row.c_username, avatar_url: row.c_avatar }),
    faces: (isMember ? faces : faces.slice(0, EC_FACES_PUBLIC)).map(face),
    isMember, isCreator, invited: row.myStatus === "invited", status: readOnly ? "closed" : "open", readOnly,
    myRequest: row.myStatus === "requested" ? "requested" : row.myStatus === "declined" ? "declined" : row.myStatus === "removed" ? "removed" : "none",
    endsAt: row.event_end_at || null, createdAt: row.created_at,
    // Shared chains/crews model (migration 0007). Absent columns fall back to today's event chain.
    kind: row.kind || "chain", joinMode: row.join_mode || "approve", showMode: Boolean(row.show_mode), season: Number(row.season || 1),
    closesAt: row.closes_at || null, posterUrl: row.poster_url || null, originChainId: row.origin_chain_id || null,
  };
  if (isCreator) out.requests = Number(requests || 0);
  if (isMember) out.plans = row.plan_spot || row.plan_note ? { spot: row.plan_spot || "", note: row.plan_note || "" } : null;
  return out;
}

const CHAIN_ROW = "SELECT ec.*, u.name AS c_name, u.username AS c_username, u.avatar_url AS c_avatar, " +
  "(SELECT COUNT(*) FROM event_chain_members m WHERE m.chain_id = ec.id AND m.status = 'joined') AS cnt, " +
  "(SELECT m.status FROM event_chain_members m WHERE m.chain_id = ec.id AND m.user_id = ?1) AS myStatus, " +
  "EXISTS(SELECT 1 FROM user_follows f WHERE f.follower_id = ?1 AND f.followee_id = ec.creator_id) AS follows, " +
  "EXISTS(SELECT 1 FROM event_chain_blocks b WHERE b.creator_id = ec.creator_id AND b.blocked_id = ?1) AS blocked, " +
  "(SELECT COUNT(*) FROM event_chain_members m WHERE m.chain_id = ec.id AND m.status = 'requested' AND ec.creator_id = ?1) AS reqs " +
  "FROM event_chains ec JOIN users u ON u.id = ec.creator_id ";

async function facesFor(env, ids) {
  const out = new Map(ids.map((id) => [id, []]));
  if (!ids.length) return out;
  const ph = ids.map((_, i) => "?" + (i + 1)).join(",");
  const r = await env.DB.prepare("SELECT m.chain_id AS chainId, x.id, x.name, x.username, x.avatar_url FROM event_chain_members m JOIN users x ON x.id = m.user_id WHERE m.chain_id IN (" + ph + ") AND m.status = 'joined' ORDER BY (m.role = 'creator') DESC, COALESCE(m.decided_at, m.created_at) ASC LIMIT 600").bind(...ids).all();
  for (const f of r.results || []) { const a = out.get(f.chainId); if (a && a.length < 24) a.push(f); }
  return out;
}
async function loadRow(env, id, me) { return env.DB.prepare(CHAIN_ROW + "WHERE ec.id = ?2").bind(me || "", id).first(); }
async function shapeOne(env, row, me, avatar) {
  const faces = (await facesFor(env, [row.id])).get(row.id) || [];
  return shapeEventChain(row, { me, faces, requests: row.reqs, avatar });
}
const vis = (row, me) => canSee({ chain: row, myStatus: row.myStatus, blocked: Boolean(row.blocked), follows: Boolean(row.follows), isCreator: Boolean(me) && row.creator_id === me });

/** Close chains whose event is over by 3 hours (lazy expiry: runs on reads and writes, no cron needed). */
async function expire(env, now) {
  try { await env.DB.prepare("UPDATE event_chains SET status = 'closed', updated_at = ?1 WHERE status = 'open' AND closes_at IS NOT NULL AND closes_at <= ?1").bind(new Date(now).toISOString()).run(); } catch {} // before migration 0007 there is no closes_at
  try { await env.DB.prepare("UPDATE event_chains SET status = 'closed', updated_at = ?1 WHERE status = 'open' AND event_end_at IS NOT NULL AND event_end_at < ?2").bind(new Date(now).toISOString(), new Date(now - EC_READ_ONLY_MS).toISOString()).run(); } catch {}
}

/** Event end for the chain: seeded card end/start, the user event's end/start, else the post's expiry minus 3h (posts expire at start + 3h). */
async function eventEnd(env, h, eventId, postId) {
  let source = null, end = null;
  if (postId && h.isSeedId(postId)) {
    const s = h.seedById(postId, { hidden: await h.hiddenSeeds(env) });
    if (!s) return { error: "That post is gone" };
    source = postId; end = (s.card && (s.card.endsAt || s.card.startsAt)) || null;
  } else if (postId) {
    const p = await env.DB.prepare("SELECT id, expires_at FROM line_posts WHERE id = ?1").bind(postId).first();
    if (!p) return { error: "That post is gone" };
    source = p.id;
    if (p.expires_at) end = new Date(Date.parse(p.expires_at) - EC_READ_ONLY_MS).toISOString();
  }
  const ue = await env.DB.prepare("SELECT start_iso, end_iso FROM user_events WHERE id = ?1").bind(eventId).first();
  if (ue) end = ue.end_iso || ue.start_iso || end;
  if (!end && !postId && h.eventEndHint) end = h.eventEndHint(eventId) || null; // Dine items: event id "dine:<item>"
  if (end && !Number.isFinite(Date.parse(end))) end = null;
  return { source, end: end ? new Date(Date.parse(end)).toISOString() : null };
}

async function approveAtomic(env, id, userId, me, t) {
  const r = await env.DB.prepare("UPDATE event_chain_members SET status = 'joined', decided_by = ?3, decided_at = ?4 WHERE chain_id = ?1 AND user_id = ?2 AND status IN ('requested', 'invited') " +
    "AND (SELECT status FROM event_chains WHERE id = ?1) = 'open' " +
    "AND ((SELECT member_limit FROM event_chains WHERE id = ?1) IS NULL OR (SELECT COUNT(*) FROM event_chain_members WHERE chain_id = ?1 AND status = 'joined') < (SELECT member_limit FROM event_chains WHERE id = ?1))").bind(id, userId, me, t).run();
  return Boolean(r && r.meta && r.meta.changes);
}

/**
 * Routes under /api/event-chains. Returns null when the path is not one of them.
 * h: { currentUser, json, fail, body, avatar, now, limited, tapIn(env, user, eventId), isSeedId, seedById, hiddenSeeds }
 */
export async function handleEventChains(req, env, p, url, h) {
  if (p !== "/api/event-chains" && !p.startsWith("/api/event-chains/")) return null;
  const { currentUser, json, fail, body, avatar } = h;
  const u = await currentUser(req, env);
  const me = u ? u.id : "";
  const nowMs = Date.now(), t = new Date(nowMs).toISOString();
  await expire(env, nowMs);

  if (p === "/api/event-chains" && req.method === "GET") {
    const ev = url.searchParams.get("event") || "";
    if (!EVENT_ID.test(ev)) return fail(req, 400, "Bad event id");
    const r = await env.DB.prepare(CHAIN_ROW + "WHERE ec.event_id = ?2 AND ec.status = 'open' ORDER BY ec.created_at DESC LIMIT 50").bind(me, ev).all();
    const rows = (r.results || []).filter((x) => vis(x, me));
    const faces = await facesFor(env, rows.map((x) => x.id));
    return json(req, { chains: rows.map((x) => shapeEventChain(x, { me, faces: faces.get(x.id) || [], requests: x.reqs, avatar })) });
  }
  if (p === "/api/event-chains" && req.method === "POST") {
    if (!u) return fail(req, 401, "Sign in to start a chain");
    const v = validateCreate(await body(req));
    if (v.error) return fail(req, 400, v.error);
    const b = v.value;
    if (h.limited("ec-create:" + me, 6, 3600e3)) return fail(req, 429, "You've started a lot of chains. Try again in a bit");
    const ee = await eventEnd(env, h, b.eventId, b.postId);
    if (ee.error) return fail(req, 404, ee.error);
    if (ee.end && nowMs > Date.parse(ee.end) + EC_READ_ONLY_MS) return fail(req, 400, "This event is over");
    const open = await env.DB.prepare("SELECT id FROM event_chains WHERE creator_id = ?1 AND event_id = ?2 AND status = 'open'").bind(me, b.eventId).first();
    if (open) return fail(req, 409, "You already have an open chain for this event");
    const id = crypto.randomUUID();
    try {
      await env.DB.batch([
        env.DB.prepare("INSERT INTO event_chains (id, creator_id, event_id, source_post_id, feed_post_id, name, privacy, member_limit, status, event_end_at, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7, 'open', ?8, ?9, ?9)").bind(id, me, b.eventId, ee.source, b.name, b.privacy, b.limit, ee.end, t),
        env.DB.prepare("INSERT INTO event_chain_members (chain_id, user_id, status, role, decided_by, decided_at, created_at) VALUES (?1, ?2, 'joined', 'creator', ?2, ?3, ?3)").bind(id, me, t),
      ]);
    } catch { return fail(req, 409, "You already have an open chain for this event"); }
    await h.tapIn(env, u, b.eventId);
    if (b.invite.length) {
      const ph = b.invite.map((_, i) => "?" + (i + 2)).join(",");
      const people = await env.DB.prepare("SELECT id FROM users WHERE lower(username) IN (" + ph + ") AND id != ?1 AND id NOT IN (SELECT blocked_id FROM event_chain_blocks WHERE creator_id = ?1)").bind(me, ...b.invite).all();
      const st = (people.results || []).slice(0, b.limit - 1).map((x) => env.DB.prepare("INSERT OR IGNORE INTO event_chain_members (chain_id, user_id, status, role, invited_by, created_at) VALUES (?1, ?2, 'invited', 'member', ?3, ?4)").bind(id, x.id, me, t));
      if (st.length) await env.DB.batch(st);
    }
    return json(req, { chain: await shapeOne(env, await loadRow(env, id, me), me, avatar) }, 201);
  }

  const m = /^\/api\/event-chains\/([A-Za-z0-9-]{8,64})(?:\/(request|cancel|requests|approve|decline|suggest|remove|block|leave|close|report))?$/.exec(p);
  if (!m || !ID.test(m[1])) return fail(req, 404, "Not found");
  const row = await loadRow(env, m[1], me);
  if (!row || !vis(row, me)) return fail(req, 404, "Chain not found");
  const action = m[2] || "";
  const isCreator = Boolean(me) && row.creator_id === me;
  const reply = async (status = 200) => json(req, { chain: await shapeOne(env, await loadRow(env, row.id, me), me, avatar) }, status);

  if (!action && req.method === "GET") return reply();
  if (action === "requests" && req.method === "GET") {
    if (!isCreator) return fail(req, 403, "Only the creator sees requests");
    const r = await env.DB.prepare("SELECT x.id, x.name, x.username, x.avatar_url, x.school, x.edu_confirmed, x.show_school, sb.name AS sbName, sb.username AS sbHandle, m.created_at AS at FROM event_chain_members m JOIN users x ON x.id = m.user_id LEFT JOIN users sb ON sb.id = m.suggested_by WHERE m.chain_id = ?1 AND m.status = 'requested' ORDER BY m.created_at ASC LIMIT 100").bind(row.id).all();
    const people = r.results || [];
    // Mutuals = people you both follow. Computed here and only sent to the creator.
    const mut = people.length ? await env.DB.batch(people.map((x) => env.DB.prepare("SELECT y.name, y.username FROM user_follows a JOIN user_follows b ON b.followee_id = a.followee_id JOIN users y ON y.id = a.followee_id WHERE a.follower_id = ?1 AND b.follower_id = ?2 ORDER BY a.created_at DESC LIMIT 5").bind(me, x.id))) : [];
    return json(req, { requests: people.map((x, i) => ({ id: x.id, name: x.name || x.username || "", username: x.username || null, avatarUrl: avatar(x.id, x.avatar_url),
      school: x.edu_confirmed && x.show_school ? x.school : null, mutuals: ((mut[i] && mut[i].results) || []).map((y) => String(y.name || y.username || "").toLowerCase()), suggestedBy: x.sbName ? String(x.sbName).toLowerCase() : x.sbHandle || null, at: x.at })) });
  }
  if (req.method !== "POST") return fail(req, 405, "Method not allowed");
  if (!u) return fail(req, 401, "Sign in first");
  const b = (await body(req)) || {};
  const target = typeof b.userId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(b.userId) ? b.userId : "";

  if (action === "request") {
    if (h.limited("ec-req:" + me, 30)) return fail(req, 429, "Slow down a little");
    const d = requestDecision({ chain: row, myStatus: row.myStatus, blocked: Boolean(row.blocked), follows: Boolean(row.follows), count: Number(row.cnt || 0), isCreator, now: nowMs });
    if (d.error) return fail(req, d.status, d.error);
    if (d.ok === "join") {
      const fresh = row.myStatus !== "invited"; // join_mode 'open': no invite row yet, so add one to flip atomically
      if (fresh) await env.DB.prepare("INSERT INTO event_chain_members (chain_id, user_id, status, role, created_at) VALUES (?1, ?2, 'requested', 'member', ?3) ON CONFLICT (chain_id, user_id) DO UPDATE SET status = 'requested'").bind(row.id, me, t).run();
      if (!(await approveAtomic(env, row.id, me, row.creator_id, t))) {
        if (fresh) await env.DB.prepare("DELETE FROM event_chain_members WHERE chain_id = ?1 AND user_id = ?2 AND status = 'requested'").bind(row.id, me).run();
        return fail(req, 409, "This chain is full");
      }
      if (row.event_id && !String(row.event_id).startsWith("none:")) await h.tapIn(env, u, row.event_id); // chains without an event have nothing to tap in to
    } else if (d.ok === "request") {
      await env.DB.prepare("INSERT INTO event_chain_members (chain_id, user_id, status, role, created_at) VALUES (?1, ?2, 'requested', 'member', ?3) ON CONFLICT (chain_id, user_id) DO UPDATE SET status = 'requested', suggested_by = NULL, decided_by = NULL, decided_at = NULL, created_at = excluded.created_at WHERE event_chain_members.status = 'left'").bind(row.id, me, t).run();
    }
    return reply();
  }
  if (action === "cancel") {
    await env.DB.prepare("DELETE FROM event_chain_members WHERE chain_id = ?1 AND user_id = ?2 AND status = 'requested'").bind(row.id, me).run();
    return reply();
  }
  if (action === "leave") {
    if (isCreator) { await env.DB.prepare("UPDATE event_chains SET status = 'closed', updated_at = ?2 WHERE id = ?1").bind(row.id, t).run(); return reply(); }
    await env.DB.prepare("UPDATE event_chain_members SET status = 'left', decided_at = ?3 WHERE chain_id = ?1 AND user_id = ?2 AND status IN ('joined', 'invited', 'requested')").bind(row.id, me, t).run();
    return reply();
  }
  if (action === "report") {
    if (h.limited("ec-report:" + me, 10)) return fail(req, 429, "Slow down a little");
    await env.DB.prepare("INSERT OR IGNORE INTO event_chain_reports (id, chain_id, reporter_id, target_user_id, reason, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 'open', ?6)").bind(crypto.randomUUID(), row.id, me, target || null, cleanReason(b.reason) || null, t).run();
    return json(req, { ok: true });
  }
  if (action === "suggest") {
    if (row.myStatus !== "joined" && !isCreator) return fail(req, 403, "Only members can suggest someone");
    if (isReadOnly(row, nowMs)) return fail(req, 409, "This chain is closed");
    const handle = String(b.handle || "").trim().replace(/^@/, "").toLowerCase();
    const who = handle ? await env.DB.prepare("SELECT id FROM users WHERE lower(username) = ?1").bind(handle).first() : null;
    if (!who) return fail(req, 404, "No one on five goes by @" + handle);
    const st = await env.DB.prepare("SELECT (SELECT status FROM event_chain_members WHERE chain_id = ?1 AND user_id = ?2) AS s, EXISTS(SELECT 1 FROM event_chain_blocks WHERE creator_id = ?3 AND blocked_id = ?2) AS blocked, EXISTS(SELECT 1 FROM user_follows WHERE follower_id = ?2 AND followee_id = ?3) AS follows").bind(row.id, who.id, row.creator_id).first();
    if (who.id === row.creator_id || st.s === "joined" || st.s === "requested" || st.s === "invited") return fail(req, 409, "They're already in or waiting");
    if (isCreator) {
      // The creator's suggestion is an invite (they still accept).
      if (st.blocked) return fail(req, 403, "You blocked them");
      if (Number(row.cnt || 0) >= row.member_limit) return fail(req, 409, "This chain is full");
      await env.DB.prepare("INSERT INTO event_chain_members (chain_id, user_id, status, role, invited_by, created_at) VALUES (?1, ?2, 'invited', 'member', ?3, ?4) ON CONFLICT (chain_id, user_id) DO UPDATE SET status = 'invited', invited_by = excluded.invited_by, created_at = excluded.created_at").bind(row.id, who.id, me, t).run();
      return reply();
    }
    const d = requestDecision({ chain: row, myStatus: st.s, blocked: Boolean(st.blocked), follows: Boolean(st.follows), count: Number(row.cnt || 0), isCreator: false, now: nowMs });
    if (d.error) return fail(req, d.status, d.status === 403 ? "They can't be suggested for this chain" : d.error);
    await env.DB.prepare("INSERT INTO event_chain_members (chain_id, user_id, status, role, suggested_by, created_at) VALUES (?1, ?2, 'requested', 'member', ?3, ?4) ON CONFLICT (chain_id, user_id) DO UPDATE SET status = 'requested', suggested_by = excluded.suggested_by, created_at = excluded.created_at WHERE event_chain_members.status = 'left'").bind(row.id, who.id, me, t).run();
    return json(req, { ok: true });
  }
  // Creator only from here.
  if (!isCreator) return fail(req, 403, "Only the creator can do that");
  if (action === "close") { await env.DB.prepare("UPDATE event_chains SET status = 'closed', updated_at = ?2 WHERE id = ?1").bind(row.id, t).run(); return reply(); }
  if (!target || target === me) return fail(req, 400, "Pick someone");
  if (action === "approve") {
    if (!(await approveAtomic(env, row.id, target, me, t))) {
      const why = await env.DB.prepare("SELECT status FROM event_chain_members WHERE chain_id = ?1 AND user_id = ?2").bind(row.id, target).first();
      return fail(req, 409, row.status !== "open" || isReadOnly(row, nowMs) ? "This chain is closed" : why && why.status === "joined" ? "They're already in" : !why || (why.status !== "requested" && why.status !== "invited") ? "They're not waiting to join" : "This chain is full");
    }
    const who = await env.DB.prepare("SELECT id, name, school, username FROM users WHERE id = ?1").bind(target).first();
    if (who && row.event_id && !String(row.event_id).startsWith("none:")) await h.tapIn(env, who, row.event_id);
    return reply();
  }
  if (action === "decline") {
    await env.DB.prepare("UPDATE event_chain_members SET status = 'declined', decided_by = ?3, decided_at = ?4 WHERE chain_id = ?1 AND user_id = ?2 AND status IN ('requested', 'invited')").bind(row.id, target, me, t).run();
    return reply();
  }
  if (action === "remove") {
    await env.DB.prepare("UPDATE event_chain_members SET status = 'removed', decided_by = ?3, decided_at = ?4 WHERE chain_id = ?1 AND user_id = ?2 AND role != 'creator' AND status IN ('joined', 'requested', 'invited', 'left')").bind(row.id, target, me, t).run();
    return reply();
  }
  if (action === "block") {
    await env.DB.batch([
      env.DB.prepare("INSERT OR IGNORE INTO event_chain_blocks (creator_id, blocked_id, created_at) VALUES (?1, ?2, ?3)").bind(me, target, t),
      env.DB.prepare("UPDATE event_chain_members SET status = 'removed', decided_by = ?1, decided_at = ?3 WHERE user_id = ?2 AND role != 'creator' AND chain_id IN (SELECT id FROM event_chains WHERE creator_id = ?1)").bind(me, target, t),
    ]);
    return reply();
  }
  return fail(req, 405, "Method not allowed");
}

/** Creator taps out of the event: their open chain for it closes (Jesse was told this and agreed). */
export async function onTapOut(env, userId, eventId) {
  try { await env.DB.prepare("UPDATE event_chains SET status = 'closed', updated_at = ?3 WHERE creator_id = ?1 AND event_id = ?2 AND status = 'open'").bind(userId, eventId, new Date().toISOString()).run(); } catch {}
}

/* ---------------------------------------------------------------- Chains inbox (messages reuse line_chain_msgs) */

/** Event chains in the viewer's Chains inbox, in the DirectChain shape the Chains screen reads. Joined: Primary. Invited: Hidden (requests). */
export async function ecInbox(env, me, avatar) {
  try {
    const r = await env.DB.prepare("SELECT ec.*, ec.status AS ecStatus, m.status AS my, (SELECT COUNT(*) FROM event_chain_members k WHERE k.chain_id = ec.id AND k.status = 'joined') AS cnt, u.name AS c_name, u.username AS c_username, u.avatar_url AS c_avatar, " +
      "(SELECT x.body FROM line_chain_msgs x WHERE x.chain_id = ec.id ORDER BY x.created_at DESC LIMIT 1) AS lastBody, (SELECT x.created_at FROM line_chain_msgs x WHERE x.chain_id = ec.id ORDER BY x.created_at DESC LIMIT 1) AS lastAt, (SELECT x.user_id FROM line_chain_msgs x WHERE x.chain_id = ec.id ORDER BY x.created_at DESC LIMIT 1) AS lastSenderId, (SELECT rr.last_read_at FROM line_chain_reads rr WHERE rr.chain_id = ec.id AND rr.user_id = ?1) AS readAt " +
      "FROM event_chain_members m JOIN event_chains ec ON ec.id = m.chain_id JOIN users u ON u.id = ec.creator_id WHERE m.user_id = ?1 AND m.status IN ('joined', 'invited') ORDER BY COALESCE(lastAt, ec.updated_at) DESC LIMIT 100").bind(me).all();
    const rows = r.results || [];
    const faces = await facesFor(env, rows.map((x) => x.id)).catch(() => new Map());
    return rows.map((x) => ({ ...shapeInbox(x, me, avatar), faces: (faces.get(x.id) || []).slice(0, 3).map((f) => ({ id: f.id, name: f.name || f.username || "", username: f.username || null, avatarUrl: avatar(f.id, f.avatar_url) })) }));
  } catch { return []; }
}
export function shapeInbox(x, me, avatar) {
  const invited = x.my === "invited";
  return {
    id: x.id, kind: "direct", group: true, folder: invited ? "requests" : "primary", memberStatus: invited ? "pending" : "accepted", isCreator: x.creator_id === me,
    peerUserId: x.creator_id, peerHandle: x.c_username || "", peerDisplayName: x.name, peerAvatarUrl: avatar(x.creator_id, x.c_avatar),
    updatedAt: x.updated_at, lastBody: x.lastBody || (invited ? "invited you to " + x.name : ""), lastAt: x.lastAt || x.updated_at, lastSenderId: x.lastSenderId || null,
    readOnly: isReadOnly({ status: x.ecStatus, event_end_at: x.event_end_at, closes_at: x.closes_at }),
    chainKind: x.kind || "chain", count: Number(x.cnt || 0), limit: x.member_limit ?? null, privacy: x.privacy, showMode: Boolean(x.show_mode) || ((x.kind || "chain") === "chain" && x.privacy !== "public"), posterUrl: x.poster_url || null, season: Number(x.season || 1),
    unread: Boolean(x.lastAt && x.lastSenderId && x.lastSenderId !== me && (!x.readAt || x.readAt < x.lastAt)),
  };
}
/** Chat access for an event chain id: null when it is not an event chain; otherwise the viewer's rights. Only joined members read and write. */
export async function ecChatAccess(env, id, me) {
  let row = null;
  try { row = await env.DB.prepare("SELECT ec.*, ec.status AS ecStatus, m.status AS my, u.name AS c_name, u.username AS c_username, u.avatar_url AS c_avatar FROM event_chains ec JOIN users u ON u.id = ec.creator_id LEFT JOIN event_chain_members m ON m.chain_id = ec.id AND m.user_id = ?2 WHERE ec.id = ?1").bind(id, me).first(); } catch { return null; }
  if (!row) return null;
  return { row, canRead: row.my === "joined", canWrite: row.my === "joined" && !isReadOnly({ status: row.ecStatus, event_end_at: row.event_end_at, closes_at: row.closes_at }), invited: row.my === "invited" };
}
/** Accept (invited -> joined, within the limit) or hide (invited -> left) an invite from the Chains inbox. */
export async function ecAnswerInvite(env, id, me, accept) {
  const t = new Date().toISOString();
  if (!accept) { await env.DB.prepare("UPDATE event_chain_members SET status = 'left', decided_at = ?3 WHERE chain_id = ?1 AND user_id = ?2 AND status = 'invited'").bind(id, me, t).run(); return true; }
  const c = await env.DB.prepare("SELECT creator_id FROM event_chains WHERE id = ?1").bind(id).first();
  return c ? approveAtomic(env, id, me, c.creator_id, t) : false;
}

/* ---------------------------------------------------------------- The Ladder */

/**
 * Chains as reposts on the Ladder. Public and followers chains the viewer may see (never invite only, never from a creator who blocked
 * the viewer, never closed or over). One chain per source post (newest). If the source post is already on the page the chain rides on it;
 * otherwise the source is resolved (resolve(ids) -> rows) and placed at positions 1, 4, 7 ...
 */
export async function attachEventChains(env, rows, user, { avatar, resolve, max = 6, inject = true }) {
  const me = user ? user.id : "";
  let list;
  try {
    const r = await env.DB.prepare(CHAIN_ROW + "WHERE ec.status = 'open' AND ec.privacy != 'invite' AND ec.source_post_id IS NOT NULL AND (ec.event_end_at IS NULL OR ec.event_end_at > ?2) ORDER BY ec.created_at DESC LIMIT 40").bind(me, new Date(Date.now() - EC_READ_ONLY_MS).toISOString()).all();
    list = (r.results || []).filter((x) => vis(x, me));
  } catch { return rows; } // tables not migrated: the feed is unchanged
  if (!list.length) return rows;
  const bySource = new Map();
  for (const c of list) if (!bySource.has(c.source_post_id)) bySource.set(c.source_post_id, c);
  const picked = [...bySource.values()].slice(0, max);
  const faces = await facesFor(env, picked.map((c) => c.id));
  const shaped = new Map(picked.map((c) => [c.source_post_id, shapeEventChain(c, { me, faces: faces.get(c.id) || [], requests: c.reqs, avatar })]));
  const out = rows.map((row) => (shaped.has(row.id) ? { ...row, chain: shaped.get(row.id) } : row));
  const onPage = new Set(rows.map((row) => row.id));
  const missing = [...shaped.keys()].filter((id) => !onPage.has(id));
  if (!missing.length || !inject) return out; // reposts ride in on the first Ladder page only, so later pages never repeat them
  const found = (await resolve(missing).catch(() => [])).filter(Boolean);
  let at = 1;
  for (const src of found) {
    const ch = shaped.get(src.id);
    if (!ch) continue;
    out.splice(Math.min(at, out.length), 0, { ...src, chain: ch, chainRepost: true });
    at += 3;
  }
  return out;
}
