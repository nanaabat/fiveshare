/**
 * Event chains: a chain a person starts from an event post, with a privacy setting and a member limit.
 * It shows on the Ladder like a repost from the person who started it. EVERY chain is approval based:
 * people ask to join, only the creator approves. Pure logic only (no React), unit tested.
 * FRONTEND MOCK: the Worker endpoints in SPEC.md do not exist yet, so the feature is hidden unless chainPreview()
 * is on and the feed row carries a `chain`.
 */
export type ChainPrivacy = "public" | "followers" | "invite";
export type ChainFace = { id: string; name: string; username: string | null; avatarUrl: string | null };
/** The viewer's relation to a chain they are not (yet) in. "declined" and "removed" can never re-request. */
export type MyRequest = "none" | "requested" | "declined" | "removed";
export type ChainPlans = { spot: string; note: string };
export type GroupChain = {
  id: string; name: string; eventId: string; privacy: ChainPrivacy; limit: number; count: number;
  by: ChainFace; faces: ChainFace[]; isMember: boolean; isCreator: boolean; invited?: boolean; status: "open" | "closed";
  myRequest?: MyRequest;
  /** Creator only: pending requests (people who asked + members' suggestions). */
  requests?: number;
  /** Members only. Never sent to anyone else (plans stay hidden until approved). */
  plans?: ChainPlans | null;
};
export type Requester = ChainFace & { school: string | null; mutuals: string[]; suggestedBy?: string | null };
export type ChainState = "open" | "requested" | "joined" | "creator" | "full" | "closed" | "invite" | "barred";

export const CHAIN_LIMITS = [4, 8, 12, 24] as const; // no unlimited option. 24 = nana's group chain cap
export const CHAIN_NAME_MAX = 60;
export const READ_ONLY_AFTER_HOURS = 3; // chat goes read-only at event end + 3h
export const PRIVACY: Record<ChainPrivacy, { label: string; hint: string }> = {
  public: { label: "public", hint: "anyone on five can see it and ask to join. you approve every person." },
  followers: { label: "followers", hint: "only people who follow you can see it and ask to join. you approve every person." },
  invite: { label: "invite only", hint: "hidden from the Ladder. only the people you invite can see it." },
};

/** What the strip and its pill say for this viewer. There is no auto join anywhere. */
export function chainState(c: Pick<GroupChain, "status" | "isMember" | "isCreator" | "count" | "limit" | "privacy" | "invited" | "myRequest">): ChainState {
  if (c.isCreator) return "creator";
  if (c.isMember) return "joined";
  if (c.myRequest === "requested") return "requested";
  if (c.myRequest === "declined" || c.myRequest === "removed") return "barred";
  if (c.status === "closed") return "closed";
  if (c.count >= c.limit) return "full";
  if (c.privacy === "invite" && !c.invited) return "invite";
  return "open";
}
export const spotsLeft = (c: Pick<GroupChain, "count" | "limit">) => Math.max(0, c.limit - c.count);
export const countLabel = (c: Pick<GroupChain, "count" | "limit">) => c.count + "/" + c.limit + " joined";
export const stateLabel: Record<ChainState, string> = { open: "ask to join", requested: "requested", joined: "open chain", creator: "open chain", full: "full", closed: "closed", invite: "invite only", barred: "not open" };
export const requestsLabel = (n: number) => n + (n === 1 ? " request" : " requests");

/** Can this person still be approved? Approvals stop at the limit. */
export const canApprove = (c: Pick<GroupChain, "count" | "limit" | "status">) => c.status === "open" && c.count < c.limit;
/** "2 mutuals: kofi, ama" */
export function mutualsLabel(m: string[]): string {
  if (!m.length) return "no mutuals";
  return m.length + (m.length === 1 ? " mutual" : " mutuals") + ": " + m.slice(0, 3).join(", ") + (m.length > 3 ? " +" + (m.length - 3) : "");
}
/** Chat and plans: members only, and read-only once the event is over by 3 hours. */
export function chatMode(c: Pick<GroupChain, "isMember" | "isCreator">, eventEndMs: number | null, now = Date.now()): "hidden" | "open" | "read-only" {
  if (!c.isMember && !c.isCreator) return "hidden";
  return eventEndMs != null && now > eventEndMs + READ_ONLY_AFTER_HOURS * 3600e3 ? "read-only" : "open";
}

export function cleanChainName(v: string): string { return String(v || "").replace(/\s+/g, " ").trim().slice(0, CHAIN_NAME_MAX); }
export function defaultChainName(eventTitle: string): string {
  const clean = cleanChainName(eventTitle).toLowerCase().replace(/[^a-z0-9 '&-]/g, "").replace(/\s+/g, " ").trim();
  if (!clean) return "going together";
  let short = clean.slice(0, 26);
  if (clean.length > 26) short = short.replace(/\s+\S*$/, "") || short; // end on a whole word
  return "going to " + short;
}
/** Event titles can end in a period or colon; drop it before putting the title in a sentence. */
export const tidyTitle = (t: string) => t.replace(/[\s.:;,!-]+$/, "");
/** Create request body, validated the same way the Worker will. Invites are suggestions the creator already approved by sending them. */
export function createBody(o: { eventId: string; postId?: string | null; name: string; privacy: ChainPrivacy; limit: number; invite: string[] }) {
  const limit = (CHAIN_LIMITS as readonly number[]).includes(o.limit) ? o.limit : 8;
  const invite = [...new Set(o.invite.map((h) => h.replace(/^@/, "").toLowerCase()))].slice(0, limit - 1);
  return { eventId: o.eventId, postId: o.postId || null, name: cleanChainName(o.name) || "going together", privacy: o.privacy, limit, invite };
}

/** Preview gate, like engPreview(): ?chainpreview=1 or localStorage fs_chain_preview=1. */
export function chainPreview(): boolean {
  try { return /[?&]chainpreview=1/.test(location.search) || localStorage.getItem("fs_chain_preview") === "1"; } catch { return false; }
}
