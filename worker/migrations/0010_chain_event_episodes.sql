-- Show mode episodes become life events (private show-mode chains only). NOT APPLIED.
-- Written for review (Jesse approves first). Run after 0007. Apply later with:
--   npx wrangler d1 execute fiveshare-db --remote --file=worker/migrations/0010_chain_event_episodes.sql
--
-- An episode = one event in the chain's life (a night out, a trip, a birthday, a linked five event). It can span days.
-- A new episode starts: on the first drop after a gap of 6h+ with no lines, when a member taps "new episode",
-- or automatically from a linked five event. Until 0009 the Worker keeps grouping by day and ignores these columns.
-- Rebuilds chain_episodes (from 0007) because the old UNIQUE (chain_id, day) would stop two events on one day.

CREATE TABLE chain_episodes_v3 (
  id TEXT PRIMARY KEY,                -- a uuid (old day rows keep chain_id || ':' || day)
  chain_id TEXT NOT NULL,
  season INTEGER NOT NULL DEFAULT 1,
  day TEXT NOT NULL,                  -- YYYY-MM-DD (America/New_York) the episode started
  title TEXT,                         -- 1..40 chars
  cover_url TEXT,
  titled_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  event_id TEXT,                      -- linked five event (nullable)
  title_source TEXT NOT NULL DEFAULT 'member', -- event | member | default
  started_by TEXT,                    -- member who started it (NULL = automatic)
  started_at TEXT,                    -- when the episode begins; lines from here until the next episode belong to it
  ended_at TEXT,                      -- set when the next episode starts or a member ends it
  start_reason TEXT NOT NULL DEFAULT 'member' -- member | gap | event | day
);
INSERT INTO chain_episodes_v3 (id, chain_id, season, day, title, cover_url, titled_by, created_at, updated_at, title_source, started_at, start_reason)
  SELECT id, chain_id, season, day, title, cover_url, titled_by, created_at, updated_at, CASE WHEN title IS NULL THEN 'default' ELSE 'member' END, created_at, 'day' FROM chain_episodes;
DROP TABLE chain_episodes;
ALTER TABLE chain_episodes_v3 RENAME TO chain_episodes;
CREATE INDEX IF NOT EXISTS idx_chain_episodes_chain ON chain_episodes (chain_id, started_at);
CREATE INDEX IF NOT EXISTS idx_chain_episodes_event ON chain_episodes (event_id);

-- Cast stories + personal "previously on…": where this viewer was when they last opened the chain,
-- kept apart from last_read_at (which the chat GET moves forward as soon as the chain opens).
ALTER TABLE line_chain_reads ADD COLUMN prev_read_at TEXT;
