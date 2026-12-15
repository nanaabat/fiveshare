-- Chains for the Line tab (Primary / General / Hidden). Additive only: new tables, no changes to existing ones.
-- NOT applied. Apply with: npx wrangler d1 execute <five D1 db> --remote --file=worker/migrations/0001_line_chains.sql
CREATE TABLE IF NOT EXISTS line_chains (id TEXT PRIMARY KEY, a_id TEXT NOT NULL, b_id TEXT NOT NULL, created_by TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (a_id, b_id));
CREATE INDEX IF NOT EXISTS idx_line_chains_a ON line_chains (a_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_line_chains_b ON line_chains (b_id, updated_at);
CREATE TABLE IF NOT EXISTS line_chain_msgs (id TEXT PRIMARY KEY, chain_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_line_chain_msgs ON line_chain_msgs (chain_id, created_at);
CREATE TABLE IF NOT EXISTS line_chain_reads (user_id TEXT NOT NULL, chain_id TEXT NOT NULL, last_read_at TEXT NOT NULL, PRIMARY KEY (user_id, chain_id));
