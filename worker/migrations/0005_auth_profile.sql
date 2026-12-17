-- five sign-up: birthday (13+ age gate) and sex, collected once and owner-only.
-- birthday is a bare date, 'YYYY-MM-DD'. Nothing else about age is stored, and nothing is stored for anyone under 13 (the sign-up is refused).
-- sex is 'female' | 'male' | 'prefer_not' | 'other'; sex_other is the optional free text that goes with 'other'.
-- Neither column is ever selected by a public route: only the signed-in owner's own responses (login, signup, /api/auth/me, profile PATCH) carry them.
-- Additive and nullable: existing accounts keep working and get a one-time "finish your profile" step. Apply BEFORE deploying the worker that reads them:
--   wrangler d1 execute fiveshare-db --remote --file=worker/migrations/0005_auth_profile.sql
ALTER TABLE users ADD COLUMN birthday TEXT;
ALTER TABLE users ADD COLUMN sex TEXT;
ALTER TABLE users ADD COLUMN sex_other TEXT;
