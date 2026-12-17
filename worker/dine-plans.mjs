// Dine plans, the who's-going row, Web Push subscriptions, Dine reminders and the cron that sends them.
// Tables: worker/migrations/0007_dine_plans_push.sql. Chains for a Dine item are ordinary event chains (0004) with event id "dine:<item>".
// Routes (all JSON, auth = the existing Bearer session):
//   GET    /api/dine/plans                 my plans (401 signed out)
//   POST   /api/dine/plans/:item           save my plan {slot, slotAt, venue, party, partyPlace, chainId}
//   DELETE /api/dine/plans/:item           leave the plan
//   GET    /api/dine/going?items=a,b       per item: real count of saved plans + faces (people I follow / who follow me first). Faces only when signed in.
//   GET    /api/dine/reminders             my reminders (the in-app inbox), unseen count
//   POST   /api/dine/reminders/:item       set a reminder (fire time computed here from the item and my plan)
//   DELETE /api/dine/reminders/:item       remove it
//   POST   /api/dine/reminders/seen        mark the inbox read
//   GET    /api/push/key                   VAPID public key (503 when push isn't configured)
//   POST   /api/push/subscribe             save this device's PushSubscription {endpoint, keys:{p256dh, auth}}
//   DELETE /api/push/subscribe             remove it {endpoint}
// Cron: sendDueReminders(env) from the Worker's scheduled() handler.
import { DINE_ITEMS } from "./dine-items.mjs";
import { pushConfigured, pushEndpointOk, sendPush } from "./webpush.mjs";

export const DINE_CHAIN_PREFIX = "dine:";
const BY_ID = new Map(DINE_ITEMS.map((x) => [x.id, x]));
export const dineItem = (id) => BY_ID.get(String(id || "")) || null;
const ITEM_RE = /^[A-Za-z0-9_-]{1,56}$/;
const clean = (v, n) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const ms = (iso) => { const t = Date.parse(iso || ""); return Number.isFinite(t) ? t : null; };
const iso = (t) => new Date(t).toISOString();
const TZ = "America/New_York";
const etHour = (t) => Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hourCycle: "h23" }).format(new Date(t)));
const etYmd = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
const fmtDay = (t) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }).format(new Date(t));
const fmtTime = (t) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(t)).replace(":00", "");
/** 11 AM ET on the ET calendar day of t (DST-safe: 11 AM ET is 15:00Z or 16:00Z). */
function elevenEt(t) {
  const [y, m, d] = etYmd(t).split("-").map(Number);
  for (const h of [15, 16]) { const c = Date.UTC(y, m - 1, d, h); if (etHour(c) === 11) return c; }
  return Date.UTC(y, m - 1, d, 16);
}
/** Dine items' event window, for event chains on "dine:<item>" (chains go read-only 3h after this). */
export function dineEventEnd(eventId) {
  if (!String(eventId).startsWith(DINE_CHAIN_PREFIX)) return null;
  const it = dineItem(String(eventId).slice(DINE_CHAIN_PREFIX.length));
  const t = it && ms(it.start);
  if (!t) return null;
  return iso(it.dateonly ? t + 4 * 864e5 : t + 3 * 3600e3);
}
/** Valid days for a plan: the item's own date, plus the next days of a date-only run (same as the client's slotsFor). */
function slotOk(it, slotAt) {
  if (slotAt == null) return true;
  const t = ms(slotAt), s = ms(it.start);
  if (t == null || s == null) return false;
  if (!it.dateonly) return Math.abs(t - s) < 6e4;
  return t >= s - 6e4 && t <= s + 4 * 864e5;
}

/** When to ping, and what it says. Never claims anything we don't know (no seats, no showtimes). */
export function reminderPlan(it, plan, now) {
  const start = ms(plan && plan.slot_at) ?? ms(it.start);
  if (start == null) return { error: "This one doesn't have a date yet, so there's nothing to remind you about" };
  const dateonly = Boolean(it.dateonly);
  const lead = it.drop ? 15 * 60e3 : 3600e3;
  let fire = dateonly ? elevenEt(start) : start - lead;
  if (fire < now + 6e4) {
    if ((dateonly ? start + 864e5 : start) <= now) return { error: "This already started" };
    fire = now + 6e4;
  }
  const go = it.mode === "go";
  const when = dateonly ? fmtDay(start) : fmtDay(start) + " · " + fmtTime(start) + " ET";
  const where = go ? (plan && plan.venue) || it.place || "" : it.airs || it.place || "";
  const body = go
    ? (dateonly ? "It's today" : it.drop ? "Drops in 15 min" : "Starts in 1 hour") + (plan ? ": you're pulling up" : "") + (where ? " · " + where : "") + ". Tap for your plan and tickets."
    : (dateonly ? "It's on today" : it.drop ? "Drops in 15 min" : "Starts in 1 hour") + (where ? " on " + where : "") + ". Tap to join the watch party.";
  return { fire, start, when, body, cta: go ? "Pull up" : "Join the watch party", text: (dateonly ? "We'll ping you that morning (11 AM ET)" : it.drop ? "We'll ping you 15 min before it drops" : "We'll ping you 1 hour before") + (go ? " with your plan and the tickets link" : " with the watch party") };
}

const shapePlan = (r) => ({ itemId: r.item_id, mode: r.mode, slot: r.slot || null, slotAt: r.slot_at || null, venue: r.venue || null, party: r.party || null, partyPlace: r.party_place || null, chainId: r.chain_id || null, createdAt: r.created_at, updatedAt: r.updated_at });
const shapeRem = (r) => ({ id: r.id, itemId: r.item_id, mode: r.mode, title: r.title, body: r.body, cta: r.cta, url: r.url, eventAt: r.event_at || null, fireAt: r.fire_at, status: r.status, delivered: r.delivered || null, sentAt: r.sent_at || null, seen: Boolean(r.seen_at) });
const planUrl = (id) => "/?dine=d&plan=" + encodeURIComponent(id);

async function upsertReminder(env, u, it, now, override) {
  const plan = await env.DB.prepare("SELECT * FROM dine_plans WHERE user_id = ?1 AND item_id = ?2").bind(u.id, it.id).first();
  const rp = reminderPlan(it, plan, now);
  if (rp.error) return rp;
  const fire = override != null ? override : rp.fire;
  const t = iso(now);
  await env.DB.prepare("INSERT INTO dine_reminders (id, user_id, item_id, mode, title, body, cta, url, event_at, fire_at, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'pending', ?11) ON CONFLICT (user_id, item_id) DO UPDATE SET mode = excluded.mode, title = excluded.title, body = excluded.body, cta = excluded.cta, url = excluded.url, event_at = excluded.event_at, fire_at = excluded.fire_at, status = 'pending', delivered = NULL, sent_at = NULL, seen_at = NULL")
    .bind(crypto.randomUUID(), u.id, it.id, it.mode, it.title, rp.body, rp.cta, planUrl(it.id), iso(rp.start), iso(fire), t).run();
  const row = await env.DB.prepare("SELECT * FROM dine_reminders WHERE user_id = ?1 AND item_id = ?2").bind(u.id, it.id).first();
  return { reminder: { ...shapeRem(row), text: rp.text } };
}

export async function handleDine(req, env, p, url, h) {
  const { json, fail, body } = h;
  if (!(p.startsWith("/api/dine/") || p.startsWith("/api/push/"))) return null;
  const now = Date.now();

  if (p === "/api/push/key" && req.method === "GET") return pushConfigured(env) ? json(req, { key: env.VAPID_PUBLIC_KEY }) : fail(req, 503, "Push isn't set up yet");

  if (p === "/api/dine/going" && req.method === "GET") {
    const ids = [...new Set((url.searchParams.get("items") || "").split(",").map((s) => s.trim()).filter((s) => ITEM_RE.test(s) && BY_ID.has(s)))].slice(0, 40);
    if (!ids.length) return json(req, { going: {} });
    const u = await h.currentUser(req, env);
    const me = u ? u.id : "";
    const ph = ids.map((_, i) => "?" + (i + 2)).join(",");
    const counts = await env.DB.prepare("SELECT item_id, COUNT(*) AS n, MAX(CASE WHEN user_id = ?1 THEN 1 ELSE 0 END) AS mine FROM dine_plans WHERE item_id IN (" + ph + ") GROUP BY item_id").bind(me, ...ids).all();
    const going = {};
    // me: the signed-in user's own face, so "You" shows their profile photo (five's default avatar when they have none).
    const meFace = u ? { id: u.id, name: u.name || u.username || "", username: u.username || null, avatarUrl: h.avatar(u.id, u.avatar_url) } : null;
    for (const id of ids) going[id] = { count: 0, mine: false, faces: [], friends: 0, me: meFace };
    for (const r of counts.results || []) going[r.item_id] = { ...going[r.item_id], count: Number(r.n), mine: Boolean(r.mine) };
    if (u) {
      // Faces are real people with saved plans. People I follow first, then people who follow me, then everyone else; newest first. Never me (the client shows "You").
      const f = await env.DB.prepare("SELECT * FROM (SELECT p.item_id, x.id, x.name, x.username, x.avatar_url, EXISTS(SELECT 1 FROM user_follows a WHERE a.follower_id = ?1 AND a.followee_id = x.id) AS iFollow, EXISTS(SELECT 1 FROM user_follows b WHERE b.follower_id = x.id AND b.followee_id = ?1) AS followsMe, ROW_NUMBER() OVER (PARTITION BY p.item_id ORDER BY EXISTS(SELECT 1 FROM user_follows a WHERE a.follower_id = ?1 AND a.followee_id = x.id) DESC, EXISTS(SELECT 1 FROM user_follows b WHERE b.follower_id = x.id AND b.followee_id = ?1) DESC, p.updated_at DESC) AS rn FROM dine_plans p JOIN users x ON x.id = p.user_id WHERE p.item_id IN (" + ph + ") AND p.user_id != ?1) WHERE rn <= 5").bind(me, ...ids).all();
      const fr = await env.DB.prepare("SELECT p.item_id, COUNT(*) AS n FROM dine_plans p WHERE p.item_id IN (" + ph + ") AND p.user_id != ?1 AND (EXISTS(SELECT 1 FROM user_follows a WHERE a.follower_id = ?1 AND a.followee_id = p.user_id) OR EXISTS(SELECT 1 FROM user_follows b WHERE b.follower_id = p.user_id AND b.followee_id = ?1)) GROUP BY p.item_id").bind(me, ...ids).all();
      for (const r of f.results || []) going[r.item_id].faces.push({ id: r.id, name: r.name || r.username || "", username: r.username || null, avatarUrl: h.avatar(r.id, r.avatar_url), known: Boolean(r.iFollow || r.followsMe) });
      for (const r of fr.results || []) going[r.item_id].friends = Number(r.n);
    }
    return json(req, { going });
  }

  const u = await h.currentUser(req, env);

  if (p === "/api/push/subscribe") {
    if (!u) return fail(req, 401, "Sign in to get pings");
    const b = (await body(req, 4096)) || {};
    const endpoint = typeof b.endpoint === "string" ? b.endpoint : "";
    if (req.method === "DELETE") { if (endpoint) await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?1 AND user_id = ?2").bind(endpoint, u.id).run(); return json(req, { ok: true }); }
    if (req.method !== "POST") return fail(req, 405, "Method not allowed");
    const keys = b.keys && typeof b.keys === "object" ? b.keys : {};
    const p256dh = typeof keys.p256dh === "string" && /^[A-Za-z0-9_-]{80,100}$/.test(keys.p256dh) ? keys.p256dh : "";
    const auth = typeof keys.auth === "string" && /^[A-Za-z0-9_-]{16,32}$/.test(keys.auth) ? keys.auth : "";
    if (!pushEndpointOk(endpoint, env) || !p256dh || !auth) return fail(req, 400, "That push subscription doesn't look right");
    if (h.limited("push-sub:" + u.id, 20)) return fail(req, 429, "Slow down a little");
    await env.DB.prepare("INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, ua, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, ua = excluded.ua, fail_count = 0")
      .bind(endpoint, u.id, p256dh, auth, clean(req.headers.get("User-Agent"), 200), iso(now)).run();
    // Cap devices per person.
    await env.DB.prepare("DELETE FROM push_subscriptions WHERE user_id = ?1 AND endpoint NOT IN (SELECT endpoint FROM push_subscriptions WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 10)").bind(u.id).run();
    return json(req, { ok: true }, 201);
  }

  if (p === "/api/dine/plans" && req.method === "GET") {
    if (!u) return fail(req, 401, "Sign in to see your plans");
    const r = await env.DB.prepare("SELECT * FROM dine_plans WHERE user_id = ?1 ORDER BY updated_at DESC LIMIT 200").bind(u.id).all();
    return json(req, { plans: (r.results || []).map(shapePlan) });
  }
  if (p === "/api/dine/reminders" && req.method === "GET") {
    if (!u) return fail(req, 401, "Sign in to see your reminders");
    const r = await env.DB.prepare("SELECT * FROM dine_reminders WHERE user_id = ?1 ORDER BY CASE WHEN status = 'sent' THEN 0 ELSE 1 END, CASE WHEN status = 'sent' THEN sent_at END DESC, fire_at ASC LIMIT 100").bind(u.id).all();
    const subs = await env.DB.prepare("SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?1").bind(u.id).first();
    const list = (r.results || []).map(shapeRem);
    return json(req, { reminders: list, unseen: list.filter((x) => x.status === "sent" && !x.seen).length, pushDevices: Number((subs && subs.n) || 0) });
  }
  if (p === "/api/dine/reminders/seen" && req.method === "POST") {
    if (!u) return fail(req, 401, "Sign in first");
    await env.DB.prepare("UPDATE dine_reminders SET seen_at = ?2 WHERE user_id = ?1 AND status = 'sent' AND seen_at IS NULL").bind(u.id, iso(now)).run();
    return json(req, { ok: true });
  }

  const m = /^\/api\/dine\/(plans|reminders)\/([A-Za-z0-9_-]{1,56})$/.exec(p);
  if (!m) return fail(req, 404, "Not found");
  const it = dineItem(m[2]);
  if (!it) return fail(req, 404, "That one isn't on Dine");
  if (!u) return fail(req, 401, m[1] === "plans" ? (it.mode === "go" ? "Sign up to pull up" : "Sign up to tap in") : "Sign up to get reminders");

  if (m[1] === "plans") {
    if (req.method === "DELETE") {
      await env.DB.prepare("DELETE FROM dine_plans WHERE user_id = ?1 AND item_id = ?2").bind(u.id, it.id).run();
      return json(req, { ok: true });
    }
    if (req.method !== "POST") return fail(req, 405, "Method not allowed");
    if (h.limited("dine-plan:" + u.id, 40)) return fail(req, 429, "Slow down a little");
    const b = (await body(req, 4096)) || {};
    const slotAt = typeof b.slotAt === "string" && b.slotAt ? b.slotAt : null;
    if (!slotOk(it, slotAt)) return fail(req, 400, "Pick one of the days it's on");
    const party = it.mode === "watch" ? (b.party === "online" ? "online" : "place") : null;
    let chainId = typeof b.chainId === "string" && /^[A-Za-z0-9-]{8,64}$/.test(b.chainId) ? b.chainId : null;
    if (chainId) {
      const c = await env.DB.prepare("SELECT c.id FROM event_chains c JOIN event_chain_members m ON m.chain_id = c.id AND m.user_id = ?2 AND m.status IN ('joined', 'requested') WHERE c.id = ?1 AND c.event_id = ?3").bind(chainId, u.id, DINE_CHAIN_PREFIX + it.id).first();
      if (!c) chainId = null;
    }
    const venue = it.mode === "go" ? clean(b.venue, 80) || it.place || null : it.airs || it.place || null;
    const t = iso(now);
    await env.DB.prepare("INSERT INTO dine_plans (user_id, item_id, mode, slot, slot_at, venue, party, party_place, chain_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?10) ON CONFLICT (user_id, item_id) DO UPDATE SET mode = excluded.mode, slot = excluded.slot, slot_at = excluded.slot_at, venue = excluded.venue, party = excluded.party, party_place = excluded.party_place, chain_id = COALESCE(excluded.chain_id, dine_plans.chain_id), updated_at = excluded.updated_at")
      .bind(u.id, it.id, it.mode, clean(b.slot, 60) || null, slotAt, venue, party, party === "place" ? clean(b.partyPlace, 80) || null : null, chainId, t).run();
    // A pending reminder follows the plan's day.
    const rem = await env.DB.prepare("SELECT id FROM dine_reminders WHERE user_id = ?1 AND item_id = ?2 AND status = 'pending'").bind(u.id, it.id).first();
    if (rem) await upsertReminder(env, u, it, now);
    const row = await env.DB.prepare("SELECT * FROM dine_plans WHERE user_id = ?1 AND item_id = ?2").bind(u.id, it.id).first();
    return json(req, { plan: shapePlan(row) }, 201);
  }

  // reminders/:item
  if (req.method === "DELETE") {
    await env.DB.prepare("DELETE FROM dine_reminders WHERE user_id = ?1 AND item_id = ?2").bind(u.id, it.id).run();
    return json(req, { ok: true });
  }
  if (req.method !== "POST") return fail(req, 405, "Method not allowed");
  if (h.limited("dine-rem:" + u.id, 30)) return fail(req, 429, "Slow down a little");
  const b = (await body(req, 1024)) || {};
  // Local testing only: fire in N seconds instead of at the real time. Off unless DINE_DEV_FIRE=1 is set (never in production config).
  const override = env.DINE_DEV_FIRE === "1" && Number(b.fireInSec) > 0 ? now + Math.min(Number(b.fireInSec), 3600) * 1000 : null;
  const r = await upsertReminder(env, u, it, now, override);
  if (r.error) return fail(req, 400, r.error);
  return json(req, r, 201);
}

/** Cron: send due reminders. Claims each row (pending -> sending) so overlapping runs never double-send. */
export async function sendDueReminders(env, now = Date.now()) {
  const due = await env.DB.prepare("SELECT * FROM dine_reminders WHERE status = 'pending' AND fire_at <= ?1 ORDER BY fire_at ASC LIMIT 100").bind(iso(now)).all();
  const out = { due: (due.results || []).length, push: 0, inbox: 0, failed: 0, dropped: 0 };
  for (const r of due.results || []) {
    const claim = await env.DB.prepare("UPDATE dine_reminders SET status = 'sending' WHERE id = ?1 AND status = 'pending'").bind(r.id).run();
    if (!claim.meta || !claim.meta.changes) continue;
    let delivered = 0, tried = 0;
    if (pushConfigured(env)) {
      const subs = await env.DB.prepare("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?1").bind(r.user_id).all();
      for (const s of subs.results || []) {
        tried++;
        const res = await sendPush(env, s, { title: r.title, body: r.body, url: r.url, tag: "dine-" + r.item_id, cta: r.cta, itemId: r.item_id }, { ttl: 6 * 3600, topic: "dine-" + r.item_id });
        if (res.ok) { delivered++; await env.DB.prepare("UPDATE push_subscriptions SET last_ok_at = ?2, fail_count = 0 WHERE endpoint = ?1").bind(s.endpoint, iso(now)).run(); }
        else if (res.gone) { out.dropped++; await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?1").bind(s.endpoint).run(); }
        else await env.DB.prepare("UPDATE push_subscriptions SET fail_count = fail_count + 1 WHERE endpoint = ?1").bind(s.endpoint).run();
      }
    }
    // Always lands in the in-app inbox; delivered says whether a device also got the push.
    await env.DB.prepare("UPDATE dine_reminders SET status = 'sent', delivered = ?2, sent_at = ?3 WHERE id = ?1").bind(r.id, delivered ? "push" : "inbox", iso(now)).run();
    if (delivered) out.push++; else if (tried) out.failed++; else out.inbox++;
  }
  return out;
}
