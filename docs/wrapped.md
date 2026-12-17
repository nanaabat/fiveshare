# five Wrapped (branch `wrapped`)

"Your 2026 on five": a full-screen, tap-through story of 9:16 slides (progress bars, tap right / left, hold to pause), like Instagram or Spotify Wrapped.
Every slide has a Share button that opens the share sheet (docs/share-v2.md) with that slide rendered as a 1080x1920 PNG.

## Where it shows
- **Mine**: an orange "Your 2026 Wrapped" card under the profile header, in December (this year) and January (last year).
- **Line**: a slim dismissible banner on top, same months.
- Any time: open `/?tab=mine&wrapped=1` (or `&wrapped=2026`). Handy for testing.
- `openWrapped(year)` (src/fs/wrapped.tsx) opens it from anywhere; `WrappedHost` lives in App next to `ShareHost`.

## API: GET /api/wrapped?year=2026&tz=300
Auth required (Bearer). `year`: 2024 to the current year (default current). `tz`: the browser's `Date#getTimezoneOffset()` in minutes, so "this year", months, weekdays and hours are in the person's own time zone (clamped to +-840). 401 signed out, 400 bad year, 429 over 20 a minute.
Code: worker/wrapped.mjs (`buildWrapped`, pure and tested), route in worker/index.js. **No new table.** Optional index: worker/migrations/0003_wrapped_indexes.sql (`line_likes(user_id, created_at)`).

Response (all numbers are the caller's own, for that year):

| field | meaning |
|---|---|
| `lines` | `count` (root lines), `photos`, `loves` received, `perMonth[12]` |
| `topLine` | your line with the most seals from other people (then loves). Public + live only. Null if it has no seals or loves |
| `seals` | `given` (under other people's lines you can see) and `received` (from others under yours) |
| `people` | top 5 by seals back and forth: name, @handle, avatar, given, received |
| `chains` | `joined` = chains you were invited into or sealed into (not yours) + accepted private chains started this year; `biggestPeople` |
| `tapIns` | RSVPs made this year (`count`, up to 300 `events`: id, title if known, startIso for your own events) |
| `spots` | stores/places you added to your plans (`cart_items.store_name`), top 10 |
| `followers` | `gained` this year, `total` |
| `rhythm` | everything dated you did (lines, seals, tap ins, loves given) by month / weekday / hour, plus top month, weekday, hour and busiest day |

### Privacy
- Only the signed-in user's own aggregates. Nothing is read for anyone else.
- Other people's lines never leave the Worker as text. Seals given, chains and people only count lines the caller can see right now: not expired, not followers-only unless the caller follows the author. Deleted lines are gone (we join on the root row). System tap-in posts are ignored.
- The caller's own followers-only and expired lines count in totals, but are never picked as the **top line** (that slide's text goes into a PNG people share).
- Other people appear only as public profile fields (name, @handle, avatar) and counts.
- worker/wrapped.test.mjs checks all of this, including that private text never appears in the JSON.

## Slides (src/fs/wrapped-model.ts, `buildSlides`; a slide with no data is skipped)
intro, lines, topline, seals, chains, tapins, spots, rhythm, people, followers, summary ("your five of 2026"; needs at least two data slides).
The client fills what the API cannot know from the feed it already has: event titles, photos, venues and start times (tap-in tiles with photos, "N have already happened", venues added to top spots).

## Drawing
src/fs/wrapped-draw.ts draws a slide on a 1080x1920 canvas (flat colour blocks, big type, no blur or gradients, the app's font via `cardFont()`, lowercase five wordmark + link on every slide). The viewer shows those same PNGs and the share sheet sends them, so what you tap through is what lands in Stories. The share sheet gets a `{ kind: "wrapped" }` target: one Story variant, no background picker; Save image names it `five-wrapped-2026-<slide>.png`.
Share link: `https://five.omanano.com/@<handle>` (the profile invite landing). No `/wrapped/<handle>` page yet.

## Local run
`worker/node_modules` must exist (symlink from another worktree). API: `wrangler dev --local` with a D1 binding (schema.sql + migrations). Site: `NEXT_PUBLIC_API_BASE=http://127.0.0.1:8851 node scripts/export-static.mjs`, then serve `out/` with /data and /media copied in. Tests: `npm test` (worker/wrapped.test.mjs uses node:sqlite, Node 22.13+).
