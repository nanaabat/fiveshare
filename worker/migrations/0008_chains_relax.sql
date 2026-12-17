-- Relax event_chains so community pines can have no limit and chains can have no event. NOT APPLIED. Run after 0007.
-- SQLite can't drop a CHECK or NOT NULL in place, so this rebuilds the table and copies every row (event_chains had 0 rows on Dec 16).
-- Changes: event_id nullable (sentinel 'none:<id>' rows become NULL), member_limit nullable (NULL = no limit, community only),
-- the limit CHECK allows 4/8/12/24 for chain/crew and NULL or 25..100000 for community, kind/join_mode CHECKs.
-- Apply later with: npx wrangler d1 execute fiveshare-db --remote --file=worker/migrations/0008_chains_relax.sql

CREATE TABLE event_chains_new (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  event_id TEXT,
  source_post_id TEXT,
  feed_post_id TEXT,
  name TEXT NOT NULL,
  privacy TEXT NOT NULL DEFAULT 'public' CHECK (privacy IN ('public', 'followers', 'invite')),
  member_limit INTEGER,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  plan_spot TEXT,
  plan_note TEXT,
  event_end_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'chain' CHECK (kind IN ('chain', 'crew', 'community')),
  join_mode TEXT NOT NULL DEFAULT 'approve' CHECK (join_mode IN ('approve', 'open')),
  origin_chain_id TEXT,
  show_mode INTEGER NOT NULL DEFAULT 0,
  season INTEGER NOT NULL DEFAULT 1,
  closes_at TEXT,
  poster_url TEXT,
  perks_json TEXT,
  CHECK ((kind IN ('chain', 'crew') AND member_limit IN (4, 8, 12, 24)) OR (kind = 'community' AND (member_limit IS NULL OR member_limit BETWEEN 25 AND 100000)))
);
INSERT INTO event_chains_new (id, creator_id, event_id, source_post_id, feed_post_id, name, privacy, member_limit, status, plan_spot, plan_note, event_end_at, created_at, updated_at, kind, join_mode, origin_chain_id, show_mode, season, closes_at, poster_url, perks_json)
  SELECT id, creator_id, CASE WHEN event_id LIKE 'none:%' THEN NULL ELSE event_id END, source_post_id, feed_post_id, name, privacy, member_limit, status, plan_spot, plan_note, event_end_at, created_at, updated_at, kind, join_mode, origin_chain_id, show_mode, season, closes_at, poster_url, perks_json FROM event_chains;
DROP TABLE event_chains;
ALTER TABLE event_chains_new RENAME TO event_chains;
CREATE INDEX IF NOT EXISTS idx_event_chains_event ON event_chains (event_id, status);
CREATE INDEX IF NOT EXISTS idx_event_chains_creator ON event_chains (creator_id, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_chains_creator_event ON event_chains (creator_id, event_id) WHERE status = 'open' AND event_id IS NOT NULL AND kind != 'crew';
CREATE INDEX IF NOT EXISTS idx_event_chains_kind ON event_chains (kind, status, created_at);
CREATE INDEX IF NOT EXISTS idx_event_chains_origin ON event_chains (origin_chain_id);
