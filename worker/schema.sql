CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, school TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rsvps (event_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (event_id, user_id));
CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_rsvps_user ON rsvps(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_event ON messages(event_id, created_at);

-- 2026-12-12 East Coast + Line + admin additions
ALTER TABLE users ADD COLUMN username TEXT; -- run once
ALTER TABLE users ADD COLUMN avatar_url TEXT; -- run once
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE TABLE IF NOT EXISTS line_posts (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, scope TEXT NOT NULL, event_id TEXT, body TEXT NOT NULL, image_url TEXT, created_at TEXT NOT NULL, world TEXT, parent_id TEXT, root_id TEXT, fork_from_id TEXT, is_addon INTEGER NOT NULL DEFAULT 0, expires_at TEXT);
CREATE INDEX IF NOT EXISTS idx_line_created ON line_posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_line_world ON line_posts(world, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_line_root ON line_posts(root_id, created_at);
CREATE INDEX IF NOT EXISTS idx_line_user ON line_posts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_line_fork ON line_posts(fork_from_id);
CREATE TABLE IF NOT EXISTS line_likes (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, user_id));
CREATE TABLE IF NOT EXISTS line_saves (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, user_id));
CREATE INDEX IF NOT EXISTS idx_line_saves_user ON line_saves(user_id);
CREATE TABLE IF NOT EXISTS activity_log (id TEXT PRIMARY KEY, event_type TEXT NOT NULL, user_id TEXT, school TEXT, target_id TEXT, metadata_json TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_target ON activity_log(target_id);

-- 2026-12-12 location on signup (nana preview)
ALTER TABLE users ADD COLUMN location TEXT; -- run once

-- 2026-12-12 Create Event station (nana preview)
CREATE TABLE IF NOT EXISTS user_events (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, start_iso TEXT NOT NULL, end_iso TEXT, school_id TEXT, location_label TEXT, venue TEXT, category TEXT, price TEXT, description TEXT, url TEXT, image_url TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_user_events_start ON user_events (start_iso);
CREATE INDEX IF NOT EXISTS idx_user_events_user ON user_events (user_id);

-- 2026-12-13 bio on profiles (nana preview)
ALTER TABLE users ADD COLUMN bio TEXT; -- run once

-- 2026-12-13 nana Line parity (preview Worker only; additive)
CREATE TABLE IF NOT EXISTS line_omg (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, user_id));
CREATE TABLE IF NOT EXISTS line_reposts (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, user_id));
CREATE INDEX IF NOT EXISTS idx_line_reposts_user ON line_reposts(user_id, created_at DESC);
CREATE TABLE IF NOT EXISTS line_views (post_id TEXT NOT NULL, viewer TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, viewer));
CREATE TABLE IF NOT EXISTS user_follows (follower_id TEXT NOT NULL, followee_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (follower_id, followee_id));
CREATE INDEX IF NOT EXISTS idx_follows_followee ON user_follows(followee_id);
ALTER TABLE line_posts ADD COLUMN quote_of TEXT; -- run once
CREATE INDEX IF NOT EXISTS idx_line_quote ON line_posts(quote_of);

CREATE TABLE IF NOT EXISTS cart_items (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, event_id TEXT, list TEXT NOT NULL DEFAULT 'tonight', label TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 1, store_name TEXT, store_kind TEXT, store_lat REAL, store_lon REAL, store_site TEXT, source TEXT NOT NULL DEFAULT 'user', note TEXT, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS cart_user ON cart_items (user_id, created_at);

CREATE TABLE IF NOT EXISTS tapin_meta (event_id TEXT PRIMARY KEY, kind TEXT NOT NULL, provider TEXT, media_type TEXT, media_id TEXT, media_url TEXT, embed_url TEXT, art_url TEXT, title_src TEXT, game TEXT, platform TEXT, crew TEXT, invite_code TEXT, link TEXT, chain_root TEXT);

-- five: verified seal (admin-granted). Applied additively to D1.
-- ALTER TABLE users ADD COLUMN verified INTEGER NOT NULL DEFAULT 0;
-- ALTER TABLE users ADD COLUMN verified_type TEXT; -- 'school' | 'student'

-- five: case-insensitive unique handles (applied additively; usernames were already stored lowercase)
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lc ON users(lower(username));

-- five: Chains (private 1:1 chains, copied from nana direct Chains). Additive; same as worker/migrations/0001_line_chains.sql
CREATE TABLE IF NOT EXISTS line_chains (id TEXT PRIMARY KEY, a_id TEXT NOT NULL, b_id TEXT NOT NULL, created_by TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (a_id, b_id));
CREATE INDEX IF NOT EXISTS idx_line_chains_a ON line_chains (a_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_line_chains_b ON line_chains (b_id, updated_at);
CREATE TABLE IF NOT EXISTS line_chain_msgs (id TEXT PRIMARY KEY, chain_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_line_chain_msgs ON line_chain_msgs (chain_id, created_at);
CREATE TABLE IF NOT EXISTS line_chain_reads (user_id TEXT NOT NULL, chain_id TEXT NOT NULL, last_read_at TEXT NOT NULL, PRIMARY KEY (user_id, chain_id));

-- five: join the chain from a share link (same as worker/migrations/0002_line_chain_members.sql)
CREATE TABLE IF NOT EXISTS line_chain_members (root_id TEXT NOT NULL, user_id TEXT NOT NULL, invited_by TEXT, joined_at TEXT NOT NULL, PRIMARY KEY (root_id, user_id));
CREATE INDEX IF NOT EXISTS idx_line_chain_members_user ON line_chain_members (user_id, joined_at);

-- five Wrapped: optional index for loves given (same as worker/migrations/0003_wrapped_indexes.sql)
CREATE INDEX IF NOT EXISTS idx_line_likes_user ON line_likes (user_id, created_at);

-- sign-up: birthday (13+ gate) and sex, owner-only (same as worker/migrations/0004_auth_profile.sql)
ALTER TABLE users ADD COLUMN birthday TEXT; -- run once
ALTER TABLE users ADD COLUMN sex TEXT; -- run once
ALTER TABLE users ADD COLUMN sex_other TEXT; -- run once
