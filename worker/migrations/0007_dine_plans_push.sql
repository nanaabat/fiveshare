-- 0007: Dine plans saved on the server, Web Push subscriptions, and Dine reminders (sent by the Worker cron).
-- Additive only (CREATE ... IF NOT EXISTS). Order: 0004_event_chains -> 0005_auth -> 0006_rooms (rooms-v3 branch) -> 0007 (this file).
-- 0007 does not depend on 0006; it does use users/sessions (schema.sql), user_follows and event_chains (0004).

-- A person's Pull up (go) or Tap in (watch) plan for one Dine item. One plan per person per item.
CREATE TABLE IF NOT EXISTS dine_plans (
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL,            -- Dine item id (worker/dine-items.mjs)
  mode TEXT NOT NULL,               -- 'go' | 'watch'
  slot TEXT,                        -- the day/time label they picked, e.g. "Opening Fri, Dec 18"
  slot_at TEXT,                     -- ISO time of that slot, when it has one
  venue TEXT,                       -- go: theater or venue they typed; watch: where it airs
  party TEXT,                       -- watch: 'place' | 'online'
  party_place TEXT,                 -- watch party place (whose place, a bar...)
  chain_id TEXT,                    -- event_chains.id when the plan has a chain (event id 'dine:<item>')
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_dine_plans_item ON dine_plans (item_id, updated_at);

-- Web Push subscriptions (one row per browser/device). Keys are the subscription's public keys, not secrets of ours.
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  ua TEXT,
  created_at TEXT NOT NULL,
  last_ok_at TEXT,
  fail_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions (user_id);

-- Reminders for Dine items. The cron sends due ones by push and they always land in the in-app reminders inbox.
CREATE TABLE IF NOT EXISTS dine_reminders (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  cta TEXT NOT NULL,
  url TEXT NOT NULL,                -- what tapping it opens: /?dine=d&plan=<item>
  event_at TEXT,
  fire_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',   -- pending | sending | sent | failed
  delivered TEXT,                   -- 'push' (at least one device accepted it) | 'inbox' (no device subscribed)
  sent_at TEXT,
  seen_at TEXT,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, item_id)
);
CREATE INDEX IF NOT EXISTS idx_dine_rem_due ON dine_reminders (status, fire_at);
CREATE INDEX IF NOT EXISTS idx_dine_rem_user ON dine_reminders (user_id, fire_at);
