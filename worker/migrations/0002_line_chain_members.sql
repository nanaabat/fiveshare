-- Join the chain (share-link invites). Additive: one new table. The worker also creates it lazily (CREATE TABLE IF NOT EXISTS), so applying this by hand is optional.
-- Apply with: npx wrangler d1 execute fiveshare-db --remote --file=worker/migrations/0002_line_chain_members.sql
CREATE TABLE IF NOT EXISTS line_chain_members (root_id TEXT NOT NULL, user_id TEXT NOT NULL, invited_by TEXT, joined_at TEXT NOT NULL, PRIMARY KEY (root_id, user_id));
CREATE INDEX IF NOT EXISTS idx_line_chain_members_user ON line_chain_members (user_id, joined_at);
