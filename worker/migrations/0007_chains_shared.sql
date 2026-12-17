-- Shared chains + Pine crews + community pines, and show mode for private chains. ADDITIVE ONLY.
-- NOT APPLIED. Written for review (Jesse approves first). Apply later with:
--   npx wrangler d1 execute fiveshare-db --remote --file=worker/migrations/0007_chains_shared.sql
-- (0006 is taken by rooms-v3's 0006_rooms.sql on another branch, also not applied.)
--
-- One model for all three (agreed with Five Pine, Dec 16):
--   kind 'chain'     : someone's chain, with or without an event. Limit 4/8/12/24.
--   kind 'crew'      : small group around a five event ("Going solo? Join a crew"). Limit 4/8/12/24. Chat closes at closes_at = event end + 24h.
--   kind 'community' : big community pine run by a creator or brand. Limit NULL (no limit) or a number above 24. Needs 0008 (member_limit nullable).
-- join_mode 'approve' (default for every kind, the creator approves each person) or 'open' (joins straight away up to the limit; the creator can still remove).
-- "Same people again?" (POST /api/event-chains/:id/keep) makes a lasting kind 'chain' with origin_chain_id = the crew, show_mode = 1, joined by whoever taps.
-- Event-less chains: until 0008 relaxes event_id, the Worker stores event_id = 'none:' || id (a sentinel that never matches an event or rsvp).
-- Episodes: one per calendar day in America/New_York. chain_episodes keeps the title/cover a member gave that day (id = chain_id || ':' || day).

ALTER TABLE event_chains ADD COLUMN kind TEXT NOT NULL DEFAULT 'chain';          -- chain | crew | community (checked in the Worker)
ALTER TABLE event_chains ADD COLUMN join_mode TEXT NOT NULL DEFAULT 'approve';   -- approve | open
ALTER TABLE event_chains ADD COLUMN origin_chain_id TEXT;                        -- the crew a lasting chain came from
ALTER TABLE event_chains ADD COLUMN show_mode INTEGER NOT NULL DEFAULT 0;        -- 1 = opens in show mode (episodes) with a toggle to chat
ALTER TABLE event_chains ADD COLUMN season INTEGER NOT NULL DEFAULT 1;           -- a season is the chain's lifespan; a new one starts when it's restarted
ALTER TABLE event_chains ADD COLUMN closes_at TEXT;                              -- crews: event end + 24h. NULL = lasting
ALTER TABLE event_chains ADD COLUMN poster_url TEXT;                             -- poster for the list (latest episode cover when NULL)
ALTER TABLE event_chains ADD COLUMN perks_json TEXT;                             -- community pines: perks, early-bird drops (Pine owns the shape)
CREATE INDEX IF NOT EXISTS idx_event_chains_kind ON event_chains (kind, status, created_at);
CREATE INDEX IF NOT EXISTS idx_event_chains_origin ON event_chains (origin_chain_id);

ALTER TABLE line_chain_msgs ADD COLUMN media_url TEXT;
ALTER TABLE line_chain_msgs ADD COLUMN media_kind TEXT;                          -- image | video
ALTER TABLE line_chain_msgs ADD COLUMN episode_id TEXT;                          -- chain_id || ':' || YYYY-MM-DD (America/New_York)

CREATE TABLE IF NOT EXISTS chain_episodes (
  id TEXT PRIMARY KEY,                -- chain_id || ':' || day
  chain_id TEXT NOT NULL,
  season INTEGER NOT NULL DEFAULT 1,
  day TEXT NOT NULL,                  -- YYYY-MM-DD, America/New_York
  title TEXT,                         -- 1..40 chars, any member can set it
  cover_url TEXT,                     -- defaults to the day's first photo/video
  titled_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (chain_id, day)
);
CREATE INDEX IF NOT EXISTS idx_chain_episodes_chain ON chain_episodes (chain_id, day);

CREATE TABLE IF NOT EXISTS chain_msg_reactions (
  msg_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  emoji TEXT NOT NULL,                -- one of the audience set (Worker checks)
  created_at TEXT NOT NULL,
  PRIMARY KEY (msg_id, user_id, emoji)
);
CREATE INDEX IF NOT EXISTS idx_chain_msg_reactions_msg ON chain_msg_reactions (msg_id);
