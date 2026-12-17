# five — handoff (2026-12-13, 7:15 PM ET)

Live: https://five.omanano.com (canonical; fiveshare.pages.dev 301s to it once shipped; Pages `fiveshare`). Production deploy **c40e2dc9** (earlier: 3b7858f8; first five deploy rollback: ebf34b5a). Do not use 8eccb51c (truncated manifest, superseded).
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


## Update 2026-12-13 evening
- Live: Pages bb8769cf = Wine Verse (first pass) + Worker place-image endpoint (Worker fiveshare-api, deployed with /api/place-image). Previous live was 11e8ecb1 = 036049a (Dine hero).
- Wine Verse: built from the spec plus the structure of nana's VerseVaultPost (source found in github nanaabat/nana, cloned at /tmp/nana-src; no /nana or "vault" repo on the box). NOT a pixel-exact port.
  Cards: nearby OSM restaurants (first), trip events, shops. Rail: related event / music Tap In / next spot; tapping a thumb swaps it into the main card. Tap main card opens the place sheet (Reserve, Directions, Order, Site, + Cart) or the event.
  Actions: stats, heart (saved locally per device only, not in D1), fork (= save for events, local toggle for places), send (native share / copy link).
  Place photos come from the place website's og:image via /api/place-image; places with no site or no image show a soft grey letter tile.
  Known issues: some og:images are logos or low quality; one nearby "shop" site (Concord Market area) returned a spam banner image (maha168...) - filter bad og images. Header avatar circle is empty when the place has no image.

## Still left (in order)
1. Cart and spot-card fixes: real photos or soft neutral image (never category word as cover); one row of small icon buttons; tiny grey "Map data (c) OpenStreetMap"; cart sheet "Done" cut off at left (header padding); center/soften empty state; placeholder "Add an item"; tidy stepper and Add; left padding + scroll snap for "stores & spots near you", photos, tidy "Tag items / + Cart".
2. Mine exact port from nana's profile code (nanaabat/nana: components/feed/Ii1ProfileView.tsx, Ii1ProfilePostsFeed.tsx, VaultverseProfileView.tsx). Live @nanaaba shows an empty grey area below the tab icons. Every tab must work (posts grid, pins, lines, lists, forks), empty states, pins masonry; +, stats, edit, send must act. Keep default avatar.
3. Pine: "Post an event" (title, date/time, place, cover upload, school optional, description, link) saved to D1 via Worker; Pine feed lists user-posted events newest/upcoming first with Tap In, Save, share. Real data only; delete test rows.
4. Make Wine Verse match nana's Verse exactly; apply Verse to Dine if still wanted.

## IG numbers (config/line-ig-stats.json)
Real counts as displayed on public instagram.com og:description, fetched 2026-12-15 (rounded ones marked approx). worker/line-seed.mjs igFor() merges them into card.ig. Nothing is invented; null = not captured.
Refresh: sanctioned route is Graph API Business Discovery (IG_ACCESS_TOKEN, IG_BUSINESS_ACCOUNT_ID; followers_count, like_count, comments_count) on a Worker cron, rewriting this data. Add IG permalinks to featured posts and IG handles to line-sources.json so more rows resolve.
## Row hint
One-time label pill per row kind; localStorage fs_eng_hint_<kind>; dismiss on tap or scroll.
## five Wrapped (branch wrapped, not deployed)
- 'Your 2026 on five' story slides + share. Endpoint GET /api/wrapped (auth), card on Mine, banner on Line in Dec/Jan. See docs/wrapped.md.

## line-ship (Dec 15, 2026, ~2:30 AM ET) — LIVE
- Pages 657dbffa-e596-4574-ad2a-e9eeb26b0c37, Worker fiveshare-api cf40eaaa-d71b-4247-8cbd-25ceb504a93a. Rollback: Pages 583a2fe7-089d-42f6-80fd-cd046a016857, Worker 831387a2-17bf-4e2d-b0cd-f774ec8bdd33 (release-dec15).
- Merged on release-dec15 5d308c6: line-autoplay 8d802b6, line-deeplink feeee5c, line-engagement f9ddb08, line-groupchain ad7aed8 + real event chains (worker/event-chains.mjs).
- D1: worker/migrations/0004_event_chains.sql applied (event_chains, event_chain_members, event_chain_blocks, event_chain_reports + indexes). Additive only.
- Upload dir: /workspace/five-line-ship-deploy/pages (+ .manifest.json/.meta.json); worker bundle /workspace/five-line-ship-deploy/worker-min. Shots: /workspace/five-line-preview/line-ship-live/.

## chain-name fix (Dec 15, 2026, ~2:42 AM ET) — LIVE
- Default event-chain name now ends on a whole phrase (defaultChainName in src/fs/line-groupchain.ts; title first, then first line of post text; dangling words dropped; ellipsis only if cut mid-phrase; max 60). "going to a 3-step dezemba at" -> "going to a 3-step dezemba at future club". Worker unchanged (no server default beyond "going together").
- Pages 055e7497-5a6a-4cfa-b355-1b0291af5da9 (Worker stays cf40eaaa-d71b-4247-8cbd-25ceb504a93a). Rollback: Pages 657dbffa-e596-4574-ad2a-e9eeb26b0c37. Upload dir: /workspace/five-line-ship-deploy/pages-chainname. Shots: /workspace/five-line-preview/chain-name/.

## release-dec16 live (Dec 16, 3:24 PM ET)
- Branch release-dec16 (1d4d30e) = release-dec15c (505f624: line-ship + red splash + auth-v2) + wine-feed f90963d + no-blur.css. NOT dine-feed (waiting on Jesse).
- Root cause of "old profile/dock": an unlabeled production deploy 446abd6b (Dec 15, 10:10 AM ET, no commit message, build not on this box) replaced release-dec15b 9a0a6608; it had no splash, no Wrapped, old Mine/dock.
- Pages 8e37162c-239f-4423-a131-1d2b93d1db7c (upload dir /workspace/five-ship/deploy-dec16; first try cf1c0c33 lacked /media, superseded). Worker fiveshare-api version 39c72bf3-b710-4d79-b7e9-3a6e6cb76237 (deployment 6242978a). D1: users.birthday/sex/sex_other added (migration 0005).
- Rollback: Pages 446abd6b-4cbd-4d82-9f42-aeb4627c275b (or 9a0a6608 = release-dec15b); Worker cf40eaaa-d71b-4247-8cbd-25ceb504a93a. Columns are additive, so leave them in place.
- Deploy dir MUST include /media and /data from /workspace/five-ship/deploy-splash (out/ only has 9 media files).
## line-dine-feed (Dec 15, 2026, in progress, NOT deployed) — Five Line Feed
Goal: Line feed runs on Dine's data. Pool of 1,000+ real posts, 20 per page, infinite scroll + pull-to-refresh.
- Source of truth for Dine: NEW Dine feed in /workspace/fiveshare-dine (dine-feed, local only) public/dine/d/items.json (21 items), built by /workspace/dine-content/build_d.py; its catalog is /workspace/dine-curation/live-feed.json (= live data/v1/feed.json, 3,826 events, 1,744 photos).
- scripts/sync-line-dine.mjs: copies Dine items + photos into a Line-owned snapshot (config/line-dine-items.json, public/line/dine/). Never writes to Dine.
- worker/line-dine.mjs: dineItemPosts (new Dine items -> seed-dn-* posts, ranked first under the pinned Ladder; Line's own cards that Dine echoes are skipped) and dinePostsFrom (catalog -> seed-dine-* posts; opts.pool relaxes go-out caps to build the 1,000+ pool, drops broken images, past events except real-photo recaps, admin/academic, near-duplicates, anything Line curation would hide).
- worker/line-seed.mjs: seedRow() + author fallback (sourceOf). Old request-time feed.json fetch in index.js was removed (index.js back to 8ab2cac).
Next: scripts/build-line-pool.mjs -> config/line-pool.json; line-seed serves pool; /api/line cursor+seed pagination (engagement only for the page); nana-line infinite scroll (IntersectionObserver sentinel) + pull-to-refresh; tests; previews in /workspace/five-line-preview/line-dine-feed/.

## release-dec16b live (Dec 16, 2026, 4:24 PM ET) — new Dine feed
- Branch release-dec16b: 44fee61 = merge dine-feed 6015583 into release-dec16 (8b64020); 9e47ac6 = merge line-dine-ship 4e6e98b (the Line Dine-pool build that was actually live as Pages c62eafbe since 3:37 PM ET, after release-dec16). Only conflict: App.tsx (kept Wine import + Dine's DineScreen wiring, kept the Dine share button on the old TopBar which now only shows for ?dine=old); HANDOFF.md kept both sections.
- App.tsx: internal tab "wine" = dock label Dine shows DineScreen (default ?dine=d, ?dine=old keeps old Home/Top 10). Internal tab "dine" = dock label Wine keeps WineFeed.
- no-blur.css unchanged: exempts .wf-glass and .wp-glass; Wine Cart, city picker and list builder all carry .wf-glass, so they keep blur(20px) saturate(1.3). Verified live.
- Pages 01e5cf61-8213-429f-b446-564ce176c3a6 (production, alias five.omanano.com). Upload dir /workspace/five-ship/deploy-dec16b (out + _worker.js/_routes.json from the line-dine build + /media and /data from deploy-splash + public/dine/d + public/line/dine). Worker NOT redeployed (Dine needs no worker change; live worker stays the line-dine one).
- Deployed through the Cloudflare API (wrangler has no CLOUDFLARE_API_TOKEN in this shell): uploaded the 75 missing assets, then created the deployment with the manifest.
- Rollback: Pages c62eafbe-f3e6-468f-9b88-f58d21d40dd3 (line-dine-feed, the deploy live just before this one). 8e37162c is older and would also drop the Line Dine pool.
- Shots: /workspace/five-mine-preview/live10/ (contact-sheet.png).

## line-dine-feed (Dec 16, 2026, ~3:40 PM ET) — LIVE
- Pages c62eafbe-f3e6-468f-9b88-f58d21d40dd3 (preview twin 798663b6), Worker fiveshare-api c25f4cb6-4fef-4131-bdba-6576851ad2f0. Rollback: Pages cf1c0c33-fd8f-44da-811f-fcde04e8cd70, Worker 39c72bf3-b710-4d79-b7e9-3a6e6cb76237 (see /workspace/five-line-preview/line-dine-feed/ROLLBACK.md).
- Code: branch line-dine-ship (worktree /workspace/fiveshare-line-dinefeed-ship) = release-dec16 1d4d30e + line-dine-feed. D1 untouched.
- Pool: config/line-pool.json, 1,089 posts (served total ~1,090 with pinned + D1). Refresh: node scripts/sync-line-dine.mjs (reads /workspace/fiveshare-dine public/dine/d/items.json, never writes), then node scripts/build-line-pool.mjs --catalog=<live data/v1/feed.json> --news=<campus-news.json> --media=<dir with h/*.jpg> --report=...; redeploy the Worker (pool is bundled). Expired events drop at request time.
- Paging: worker/line-page.mjs (?limit=20&cursor=&seed=; dedupe; top 3 pinned fixed, rest mixed per seed). Client: src/fs/line-pages.ts + LineFeed (IntersectionObserver sentinel 1600px ahead, pull-to-refresh = new seed). Event-chain reposts inject on page 1 only.
- Bundle: /workspace/five-line-ship-deploy/dinefeed/pages (+ .manifest/.meta), worker /workspace/five-line-ship-deploy/dinefeed/worker. Media union (incl. 304 Dec 15 photos) in /workspace/five-line-ship-deploy/media-dinefeed. Note: cf1c0c33 shipped without media/fs (Dine hero grey); this bundle restores it.
- Shots: /workspace/five-line-preview/line-dine-feed/final/ (01-03 pages, 04 pull, 05/06 refresh; live-*; preview/; regress*/).


## Follow-up: real likers only + circle avatars — LIVE (Dec 16, 5:27 PM ET)
- Jesse [pt68u]: no repeated/fabricated likers; profile pictures always the chosen shape (circle).
- Likers: src/fs/wine-feed.tsx had a hard-coded AVATARS = [ama, jo, kofi] going/liker stack (same three example faces + count on every Dine/Wine card). Removed; the stack now renders realFaces(engagement.faces) only, and with no real faces it renders nothing (src/fs/social-proof.ts). Line going faces (CardActions, tap.attendees from D1) are filtered through realFaces too. Wine letter-initial fallbacks in .wf-av now use the grey placeholder.
- Avatars: src/app/avatar.css (loaded last in layout.tsx) is the one shared circle rule: border-radius 50%, overflow hidden, object-fit cover, aspect-ratio 1/1. It covers .ii1-msgs__avatar (+is-fallback), .ii1-eng-faces__av, .ii1-line-yours__avatar, .ii1-line-share__avatar, .ii1-line-dock__avatar, .wf-av, .wf-stack img, .wp__av, .wpf__av, .wq__by-av, .wsp__av, .verse-who__av, .inv-av, .ii1-profile__avatar, and the signed-in tab-bar profile picture. Line placeholders now use the grey #EAEAEC/#828186 person everywhere (liveLineFallbackAv no longer used in nana-line.tsx).
- Left alone on purpose: dock/tab-bar Pine faces (.ii1-phone-tabs__pine-face, 30% squircle; these are post photos) and the signed-out tab-bar person glyph (a tab icon).
- Tests: src/fs/social-proof.test.ts (no fake likers, adjacent cards distinct) and src/fs/avatar-shape.test.ts. tsc clean; 69 + 114 pass.
- Base: merged release-dec16b 9e47ac6 (live Pages 01e5cf61, new Dine feed) as bcf270b. Head cdbdca9.
- Deployed Pages: preview 4cd9eb8e, production 39ae648e-9c8f-4916-af9f-672ff5d71907. Worker unchanged (c25f4cb6). Rollback Pages: 01e5cf61-8213-429f-b446-564ce176c3a6.
- Evidence: /workspace/five-line-preview/line-dine-feed/avatars/ (PROGRESS.md).
