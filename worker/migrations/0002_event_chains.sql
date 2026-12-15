-- Event chains: a chain a person starts from an event post, with a privacy setting and a member limit.
-- Additive only: two new tables. No change to line_chains, line_chain_msgs, line_chain_reads, line_posts or tapin_meta.
-- NOT APPLIED. Written for review only (Jesse approves first). Apply later with:
--   npx wrangler d1 execute fiveshare-db --remote --file=worker/migrations/0002_event_chains.sql
-- Messages reuse line_chain_msgs / line_chain_reads (chain_id is just a uuid, so event chains and 1:1 chains share them).
-- The Ladder repost is a line_posts row with scope = 'chain-repost' (world = 'all' or 'followers'), no new columns.

CREATE TABLE IF NOT EXISTS event_chains (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  event_id TEXT NOT NULL,            -- the id the event answers to for Tap In (card.tapinId, or the post's event_id)
  source_post_id TEXT,               -- the Line the chain was started from (the event post)
  feed_post_id TEXT,                 -- the 'chain-repost' line_posts row that shows on the Ladder (NULL when invite only)
  name TEXT NOT NULL,                -- 1..60 chars
  privacy TEXT NOT NULL DEFAULT 'public' CHECK (privacy IN ('public', 'followers', 'invite')),
  member_limit INTEGER NOT NULL DEFAULT 8 CHECK (member_limit BETWEEN 2 AND 24),  -- includes the creator; 24 = nana's group chain cap
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_event_chains_event ON event_chains (event_id, status);
CREATE INDEX IF NOT EXISTS idx_event_chains_creator ON event_chains (creator_id, created_at);

CREATE TABLE IF NOT EXISTS event_chain_members (
  chain_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'joined' CHECK (status IN ('joined', 'invited', 'hidden')),  -- same three states as nana's group chain members (accepted / pending / hidden)
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('creator', 'member')),
  invited_by TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (chain_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_event_chain_members_user ON event_chain_members (user_id, status);

-- Join without a race (the Worker checks meta.changes: 0 rows = full or closed -> 409):
--   INSERT INTO event_chain_members (chain_id, user_id, status, role, created_at)
--   SELECT ?1, ?2, 'joined', 'member', ?3
--   WHERE (SELECT status FROM event_chains WHERE id = ?1) = 'open'
--     AND (SELECT COUNT(*) FROM event_chain_members WHERE chain_id = ?1 AND status = 'joined') < (SELECT member_limit FROM event_chains WHERE id = ?1)
--   ON CONFLICT (chain_id, user_id) DO UPDATE SET status = 'joined' WHERE event_chain_members.status != 'joined';
