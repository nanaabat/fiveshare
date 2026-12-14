# five — handoff (2026-12-13, 7:15 PM ET)

Live: https://fiveshare.pages.dev (Pages `fiveshare`). Production deploy **c40e2dc9** (earlier: 3b7858f8; first five deploy rollback: ebf34b5a). Do not use 8eccb51c (truncated manifest, superseded).
API: https://fiveshare-api.aprewaturkson.workers.dev. Worker **v11 c665a81f** (v10 92ddc4a2, v9 5811a39e, v8 9c8516bc = rollback).
D1: fiveshare-db (0dcc8f77-8390-4f2d-bb66-aacd3c3d7363). Pre-promotion backup is on the box: /workspace/five-backups/fiveshare-db-before-five-promote.sql.
Build: Next.js static export (Node 22), `bash /workspace/five-build.sh prod` (prod guard blocks preview URLs; Top 10 on). Worker = /worker/index.js. Never fabricate data; delete test rows.

## Done (deployed)
- five rename + fixed grey-circle logo (clean "fi" spacing, one path, all icons/OG regenerated).
- Dock labels: **Dine** (events, first/default) / Mine / Line / Pine / **Wine** (plans hub). Internal ids unchanged (tab "wine" = events page, "dine" = plans hub).
- Dine (events): five logo top-left over a Ken-Burns/crossfade hero (real event images, title + 2 buttons), image-only poster rows, soft grade (saturate .8, contrast .9, cool overlay), grey-outline Top 10 numbers. Logo header also on Line/Pine/Wine.
- Line = nana Ladder cards, filled with real content: 105 upcoming school events + 30 campus-news stories seeded in D1 as `src-*` posts. Schools post as themselves (33 verified orange-seal school accounts, 9 real Instagram profile photos in /media/ig, others default avatar). Seed logic lives only as a one-off (see Next) — re-run needed to refresh.
- No-jump composer: body scroll lock + preventScroll focus + 16px inputs + anchor compensation when the feed reloads (tested 390px: card position unchanged through open, typing, photo, post).
- Verified: signup (stepwise), posting with photo, love/OMG/repost/save, All/Following/Yours/Worlds/Chains render.
- Auth: X-style landing + Instagram-clean stepwise signup/login; live @username check + suggestions; Instagram-style handles (1–30, a-z 0-9 _ ., no leading/trailing/double period), unique index on lower(username), /api/username/check, /@handle redirect (Pages _redirects) and Worker /@handle OG page.
- Default avatar = five grey circle + user's first initial (Inter 900 glyph outlines, src/fs/avatar.ts), used in Avatar, Line cards, Yours, dock.
- Mine header restyled toward nana (ring avatar 95px, 3x2 stats, hairline buttons, new tab icons, grey placeholder tiles); school hidden unless .edu confirmed AND "Show school" on (D1 edu_confirmed, show_school added; PATCH showSchool).
- Dine/Wine duplicate rows fixed ("Your plans" only when there are plans).

## Still to do
- **Mine is NOT a verbatim port of nana's Mine** — nana's Mine source is not on the box (only Line files in /workspace/fiveshare-nana-ref). Need the source to copy exactly.
- **Verse feed** (nana, both Dine and Wine pages): not built.
- Cover scoring (prefer real photos over flyers, cache chosen cover in D1): not built; only the uniform CSS grade shipped.
- .edu confirm flow (sets edu_confirmed) not built; black student check is admin-granted via /api/admin/verify.
- Mention autocomplete in composer; username search UI (API /api/users?q= exists).
- Seed the school/news Line posts automatically (cron or ingest hook); posts expire at event start+3h so the feed empties without re-seeding. IG profile pics were fetched once with a Twitterbot UA.
- Remaining schools without IG handle show the default avatar; fill handles/pics.
- Reply (Seal) flow and Share sheet were not fully exercised in the last automated run.
- Restyle Worker-rendered Tap share pages; audit leftover old colors; before/after screenshots.
- Spotify/Apple Music now-playing needs SPOTIFY_CLIENT_ID/SECRET, APPLE_MUSIC_TEAM_ID/KEY_ID/PRIVATE_KEY.

## Next (ideas, not started)
- **Trips:** airplane trips to places. Flight deep links (Google Flights, Kayak) for out-of-town events and destinations.
- **Restaurants:** popular/"popping" restaurants with a Reserve button (Resy, OpenTable deep links).
- **Sports:** live college sports scores (ESPN public scoreboard JSON) on game events.
- **Predictions:** a for-fun prediction game on games and events, points only, no real money (real-money markets are regulated). Optionally link to Kalshi or Polymarket where legal.
- **Worlds:** restaurants, trips, sports and predictions also appear inside Worlds (Line's Worlds) as their own worlds and pills.

