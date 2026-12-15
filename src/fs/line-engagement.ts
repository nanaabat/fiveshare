/**
 * The Ladder's engagement row changes with what kind of post it is, and leans toward getting people to the same place.
 * Pure logic only (no React), so it is unit tested: worker-free, frontend-only.
 *
 *   event   an upcoming event (card with Tap In, or a Line that carries an event):  tap in · who's going · bring a friend · save · lines
 *   recap   an event that already happened (photo or video of it):                  love · I was there · next one · bring a friend · lines
 *   outing  a restaurant, a movie, anything you "go to" on a day you pick:        join a day · reserve · bring a friend · save · lines
 *   video   a video that is not tied to an event:                                  love · reply · send to a friend · save · lines
 *   photo   one photo + one sentence:                                              love · omg · reply · repost · send to a friend · lines
 *   text    text only:                                                             love · reply · invite · lines
 *
 * "wired" says whether the action already has a Worker endpoint (see ENGAGEMENT_ACTIONS). Unwired actions only show in
 * preview (?engpreview=1 or localStorage fs_eng_preview=1), never to real users, until their backend exists.
 */
export type EngKind = "event" | "recap" | "outing" | "video" | "photo" | "text";

export type EngLike = {
  eventId?: string | null; imageUrl?: string | null;
  card?: { kind?: string; actions?: string[]; startsAt?: string | null; endsAt?: string | null; video?: unknown | null; tapinId?: string } | null;
};

/** Where an action runs today. */
export type Wiring = "wired" | "reuses" | "backend";
export type ActionId = "love" | "omg" | "reply" | "repost" | "save" | "views" | "send" | "invite" | "lines" | "origin" | "tapin" | "going" | "join" | "reserve" | "watch" | "was" | "next";

export const ENGAGEMENT_ACTIONS: Record<string, { wiring: Wiring; how: string }> = {
  tapin:   { wiring: "wired",   how: "POST /api/events/:id/rsvp, GET /api/events/:id/social (also joins the event's line chain via tapin_meta.chain_root)" },
  going:   { wiring: "wired",   how: "GET /api/events/:id/social attendees (up to 50 faces) and GET /api/events/activity (3 faces)" },
  invite:  { wiring: "wired",   how: "GET /api/me/following + POST /api/chains {handle, body} (private 1:1 chain) and the share links /tap/:id?from= and /l/:id?from=" },
  join:    { wiring: "wired",   how: "POST /api/events/:tapinId:YYYY-MM-DD/rsvp (join a day, already live)" },
  reserve: { wiring: "wired",   how: "outbound reserve links from the card (already live)" },
  watch:   { wiring: "wired",   how: "watch-together room: /api/events/room:watch:<id>/messages (already live)" },
  love:    { wiring: "wired",   how: "POST /api/line/:id/like" },
  omg:     { wiring: "wired",   how: "POST /api/line/:id/omg" },
  reply:   { wiring: "wired",   how: "Seal: POST /api/line with parent_id" },
  repost:  { wiring: "wired",   how: "POST /api/line/:id/repost, quote via /api/line" },
  save:    { wiring: "wired",   how: "POST /api/line/:id/save" },
  lines:   { wiring: "wired",   how: "GET /api/line?view=chain&root=:id (the Lines view)" },
  was:     { wiring: "backend", how: "needs: a went/attended record + count + faces. Smallest version: reuse rsvps with went:<tapinId> ids and keep them out of goingEventIds; only after startsAt" },
  next:    { wiring: "backend", how: "needs: follow or remind on a source account (seeded src-* accounts are not users rows, so /api/users/@h/follow 404s) plus a way to surface or notify the next event" },
};

const endOf = (c: NonNullable<EngLike["card"]>) => { const t = Date.parse(c.endsAt || c.startsAt || ""); return Number.isNaN(t) ? null : t; };

/** Which kind of post this is. */
export function engagementKind(line: EngLike, now = Date.now()): EngKind {
  const c = line.card || null;
  const actions = c?.actions || [];
  if (c && (actions.includes("join") || actions.includes("reserve") || actions.includes("together"))) return "outing";
  const isEvent = Boolean(c && actions.includes("tapin")) || Boolean(line.eventId);
  if (isEvent) {
    const end = c ? endOf(c) : null;
    if (end != null && end < now) return "recap";
    return "event";
  }
  if (c?.video) return "video";
  if (line.imageUrl || c) return "photo";
  return "text";
}

/** Row layout: railSlots in order ("plan" stands for the plan slots, rendered together), and which plan pieces go in it. */
export type RowSpec = { rail: ActionId[] | (ActionId | "plan")[]; plan: ActionId[] };
export function rowFor(kind: EngKind, card?: EngLike["card"]): RowSpec {
  const actions = card?.actions || [];
  switch (kind) {
    case "event":  return { rail: ["plan", "invite", "save", "lines", "origin"], plan: ["tapin", "going", ...(actions.includes("watch") ? (["watch"] as ActionId[]) : [])] };
    case "recap":  return { rail: ["love", "plan", "invite", "lines", "origin"], plan: ["was", "next"] };
    case "outing": return { rail: ["plan", "invite", "save", "lines", "origin"], plan: ["join", ...(actions.includes("reserve") ? (["reserve"] as ActionId[]) : [])] };
    case "video":  return { rail: ["love", "reply", "invite", "save", "lines", "origin"], plan: [] };
    case "photo":  return { rail: ["love", "omg", "reply", "repost", "invite", "lines", "origin"], plan: [] };
    case "text":   return { rail: ["love", "reply", "invite", "lines"], plan: [] };
  }
}

/** Words on the invite button and its sheet, per kind. Always lowercase, never "thread". */
export const INVITE_LABEL: Record<EngKind, { aria: string; title: string; hint: string }> = {
  event:  { aria: "Bring a friend", title: "bring a friend", hint: "send it to someone so you go together" },
  recap:  { aria: "Bring a friend next time", title: "bring a friend next time", hint: "tell someone you want them there for the next one" },
  outing: { aria: "Bring a friend", title: "bring a friend", hint: "pick someone to go with" },
  video:  { aria: "Send to a friend", title: "send to a friend", hint: "it lands in your private chain with them" },
  photo:  { aria: "Send to a friend", title: "send to a friend", hint: "it lands in your private chain with them" },
  text:   { aria: "Invite", title: "invite", hint: "pull someone into this line" },
};

/** Preview-only gates. Unwired actions (was, next) are hidden unless this is on. */
export function engPreview(): boolean {
  try { return /[?&]engpreview=1/.test(location.search) || localStorage.getItem("fs_eng_preview") === "1"; } catch { return false; }
}
export function visibleActions(ids: ActionId[], preview: boolean): ActionId[] {
  return ids.filter((a) => ENGAGEMENT_ACTIONS[a]?.wiring !== "backend" || preview);
}

/** The id a Line's own event answers to for Tap In: the card's tapinId, or the event the Line carries. */
export function tapIdOf(line: EngLike): string | null { return line.card?.tapinId || line.eventId || null; }

/** Real Instagram numbers on a seeded card (worker igFor, config/line-ig-stats.json). Null means Instagram did not show it. */
export type IgStats = { handle: string | null; followers: number | null; followersLabel: string | null; postLikes: number | null; postComments: number | null; postUrl: string | null; profileUrl: string | null; approx: boolean; fetchedAt: string | null };

/** Short names for the one-time nudge under each row, in row order. Lowercase, no "thread". */
const HINT_WORD: Partial<Record<ActionId, string>> = { love: "love", omg: "omg", reply: "reply", repost: "repost", save: "save", lines: "lines", tapin: "tap in", going: "who's going", join: "join a day", reserve: "reserve", watch: "watch together", was: "i was there", next: "next one" };
export function hintLabels(kind: EngKind, card?: EngLike["card"], preview = false, goingShown = true): string[] {
  const spec = rowFor(kind, card);
  const out: string[] = [];
  for (const slot of spec.rail as (ActionId | "plan")[]) {
    const ids: ActionId[] = slot === "plan" ? visibleActions(spec.plan, preview).filter((a) => a !== "going" || goingShown) : [slot];
    for (const id of ids) { const w = id === "invite" ? INVITE_LABEL[kind].title : HINT_WORD[id]; if (w) out.push(w); }
  }
  return out;
}
export const hintKey = (kind: EngKind) => "fs_eng_hint_" + kind;
