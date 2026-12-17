// Join the chain: the invite behind a shared Line link (/l/<id>?from=<handle>).
// Model (smallest version that fits what exists): a post's chain is its root Line plus everything with root_id = root
// (seals, add-ons, replies). Being "in" a chain already meant: you wrote the root, or you posted under it. Joining adds a third way, a
// row in line_chain_members (root, user, who invited them). Members see the chain in Chains and can seal; nothing is posted on their behalf.
// Privacy is decided here, once, and mirrors the link-preview rules: missing, deleted, expired, and followers-only Lines (unless the viewer is the
// author or follows them) all answer the same way and show nothing.
import { lineVisibility } from "./share-meta.mjs";

export const MEMBERS_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS line_chain_members (root_id TEXT NOT NULL, user_id TEXT NOT NULL, invited_by TEXT, joined_at TEXT NOT NULL, PRIMARY KEY (root_id, user_id))",
  "CREATE INDEX IF NOT EXISTS idx_line_chain_members_user ON line_chain_members (user_id, joined_at)",
];
let ready = false;
export async function ensureMembers(env) {
  if (ready) return;
  for (const sql of MEMBERS_SCHEMA) await env.DB.prepare(sql).run();
  ready = true;
}

/** "ok" only when this viewer may see the Line and its chain root. follows(authorId) -> boolean. */
export function inviteGate(row, root, viewerId, follows, now = new Date()) {
  const allowed = (r) => r && r.world === "followers" && viewerId && (r.user_id === viewerId || follows(r.user_id));
  const open = (r) => (r && allowed(r) ? { ...r, world: "all" } : r);
  return lineVisibility(open(row), open(root), now);
}
export const chainRootOf = (row) => row.root_id || row.id;
export const UNAVAILABLE = "This Line isn’t available. It may be private, expired or deleted.";
