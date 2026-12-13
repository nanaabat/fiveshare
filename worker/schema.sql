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
