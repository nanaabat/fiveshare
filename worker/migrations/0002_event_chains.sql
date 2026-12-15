-- Event chains: a chain a person starts from an event post, with a privacy setting and a member limit.
-- EVERY chain is approval based: people ask to join, only the creator approves. No auto join anywhere.
-- Additive only: new tables. No change to line_chains, line_chain_msgs, line_chain_reads, line_posts or tapin_meta.
-- NOT APPLIED. Written for review only (Jesse approves first). Apply later with:
--   npx wrangler d1 execute fiveshare-db --remote --file=worker/migrations/0002_event_chains.sql
-- Messages reuse line_chain_msgs / line_chain_reads (chain_id is just a uuid), but the Worker only serves them to status = 'joined' members.
-- The Ladder repost is a line_posts row with scope = 'chain-repost' (world = 'all' or 'followers'), no new columns. Invite only has no feed row.

CREATE TABLE IF NOT EXISTS event_chains (
  id TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL,
  event_id TEXT NOT NULL,            -- the id the event answers to for Tap In (card.tapinId, or the post's event_id)
  source_post_id TEXT,               -- the Line the chain was started from (the event post; seeded src-* posts allowed)
  feed_post_id TEXT,                 -- the 'chain-repost' line_posts row that shows on the Ladder (NULL when invite only)
  name TEXT NOT NULL,                -- 1..60 chars
  privacy TEXT NOT NULL DEFAULT 'public' CHECK (privacy IN ('public', 'followers', 'invite')),
  member_limit INTEGER NOT NULL CHECK (member_limit IN (4, 8, 12, 24)),   -- includes the creator. No unlimited option.
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  plan_spot TEXT,                    -- meet spot. Served to joined members only.
  plan_note TEXT,                    -- notes. Served to joined members only.
  event_end_at TEXT,                 -- event end; chat goes read-only at event_end_at + 3h, chain closes then
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_event_chains_event ON event_chains (event_id, status);
CREATE INDEX IF NOT EXISTS idx_event_chains_creator ON event_chains (creator_id, created_at);
-- One open chain per creator per event.
CREATE UNIQUE INDEX IF NOT EXISTS uq_event_chains_creator_event ON event_chains (creator_id, event_id) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS event_chain_members (
  chain_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  -- requested : asked to join (or was suggested by a member), waiting for the creator
  -- invited   : the creator invited them; they still accept
  -- joined    : approved (or accepted an invite). Counts toward the limit. Sees members, chat, plans.
  -- declined  : creator said no. Can never re-request this chain.
  -- removed   : creator removed them, or they were removed after joining. Can never re-request this chain.
  -- left      : left on their own (may ask again; the creator decides again)
  status TEXT NOT NULL CHECK (status IN ('requested', 'invited', 'joined', 'declined', 'removed', 'left')),
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('creator', 'member')),
  invited_by TEXT,                   -- creator, when invited
  suggested_by TEXT,                 -- a member who suggested this person (creates a 'requested' row the creator decides)
  decided_by TEXT,                   -- creator id on approve / decline / remove
  decided_at TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (chain_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_event_chain_members_user ON event_chain_members (user_id, status);
CREATE INDEX IF NOT EXISTS idx_event_chain_members_chain ON event_chain_members (chain_id, status);

-- Creator blocks. A blocked person never sees (or is shown) any chain by that creator, and cannot request.
-- Kept separate from any future global user blocks.
CREATE TABLE IF NOT EXISTS event_chain_blocks (
  creator_id TEXT NOT NULL,
  blocked_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (creator_id, blocked_id)
);
CREATE INDEX IF NOT EXISTS idx_event_chain_blocks_blocked ON event_chain_blocks (blocked_id);

-- Anyone can report a chain or a member of it. Reviewed by an admin; nothing is hidden automatically.
CREATE TABLE IF NOT EXISTS event_chain_reports (
  id TEXT PRIMARY KEY,
  chain_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  target_user_id TEXT,               -- NULL = the chain itself
  reason TEXT,                       -- optional, 280 chars
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'actioned')),
  created_at TEXT NOT NULL,
  UNIQUE (chain_id, reporter_id, target_user_id)
);

-- Approve without a race (the Worker checks meta.changes: 0 rows = full, closed or not pending -> 409). Approving also taps the person in:
--   UPDATE event_chain_members SET status = 'joined', decided_by = ?3, decided_at = ?4
--   WHERE chain_id = ?1 AND user_id = ?2 AND status IN ('requested', 'invited')
--     AND (SELECT status FROM event_chains WHERE id = ?1) = 'open'
--     AND (SELECT COUNT(*) FROM event_chain_members WHERE chain_id = ?1 AND status = 'joined') < (SELECT member_limit FROM event_chains WHERE id = ?1);
--   then INSERT OR IGNORE INTO rsvps (event_id, user_id, created_at) for the chain's event_id (same as joinChain does today).
-- Request: INSERT ... status 'requested' only if no row exists or status = 'left'; refuse when status is declined/removed, when blocked,
--   when the chain is full or closed, or when privacy is 'followers' and the requester does not follow the creator.
