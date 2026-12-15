/**
 * Event chains: a chain a person starts from an event post, with a privacy setting and a member limit.
 * It shows on the Ladder like a repost from the person who started it, so others can join and tap in together.
 * Pure logic only (no React), unit tested. FRONTEND MOCK: the Worker endpoints in SPEC.md do not exist yet,
 * so the whole feature is hidden unless chainPreview() is on and the feed row carries a `chain`.
 */
export type ChainPrivacy = "public" | "followers" | "invite";
export type ChainFace = { id: string; name: string; username: string | null; avatarUrl: string | null };
export type GroupChain = {
  id: string; name: string; eventId: string; privacy: ChainPrivacy; limit: number; count: number;
  by: ChainFace; faces: ChainFace[]; isMember: boolean; isCreator: boolean; invited?: boolean; status: "open" | "closed";
};
export type ChainState = "open" | "joined" | "full" | "closed" | "invite";

export const CHAIN_LIMITS = [4, 8, 12, 24] as const; // 24 = nana's group chain invite cap
export const CHAIN_NAME_MAX = 60;
export const PRIVACY: Record<ChainPrivacy, { label: string; hint: string }> = {
  public: { label: "public", hint: "anyone on five can join. it shows on the Ladder." },
  followers: { label: "followers", hint: "only people who follow you can join. only they see it on the Ladder." },
  invite: { label: "invite only", hint: "only people you invite can join. it stays off the Ladder." },
};

/** What the join button should say and do for this viewer. */
export function chainState(c: Pick<GroupChain, "status" | "isMember" | "count" | "limit" | "privacy" | "invited">): ChainState {
  if (c.isMember) return "joined";
  if (c.status === "closed") return "closed";
  if (c.count >= c.limit) return "full";
  if (c.privacy === "invite" && !c.invited) return "invite";
  return "open";
}
export const spotsLeft = (c: Pick<GroupChain, "count" | "limit">) => Math.max(0, c.limit - c.count);
export const countLabel = (c: Pick<GroupChain, "count" | "limit">) => c.count + "/" + c.limit + " joined";
export const stateLabel: Record<ChainState, string> = { open: "join", joined: "open chain", full: "full", closed: "closed", invite: "invite only" };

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

/** Create request body, validated the same way the Worker will. */
export function createBody(o: { eventId: string; postId?: string | null; name: string; privacy: ChainPrivacy; limit: number; invite: string[] }) {
  const limit = (CHAIN_LIMITS as readonly number[]).includes(o.limit) ? o.limit : 8;
  const invite = [...new Set(o.invite.map((h) => h.replace(/^@/, "").toLowerCase()))].slice(0, limit - 1);
  return { eventId: o.eventId, postId: o.postId || null, name: cleanChainName(o.name) || "going together", privacy: o.privacy, limit, invite };
}

/** Preview gate, like engPreview(): ?chainpreview=1 or localStorage fs_chain_preview=1. */
export function chainPreview(): boolean {
  try { return /[?&]chainpreview=1/.test(location.search) || localStorage.getItem("fs_chain_preview") === "1"; } catch { return false; }
}
