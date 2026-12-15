-- five Wrapped (GET /api/wrapped): "loves you gave this year" looks up line_likes by user. The table's primary key is (post_id, user_id), so without this it scans the whole table.
-- Optional and additive; Wrapped works without it. Apply once:  wrangler d1 execute fiveshare-db --remote --file=worker/migrations/0003_wrapped_indexes.sql
CREATE INDEX IF NOT EXISTS idx_line_likes_user ON line_likes (user_id, created_at);
