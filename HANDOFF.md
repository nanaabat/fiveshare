# five — handoff (2026-12-13)

Live: https://fiveshare.pages.dev (Pages project `fiveshare`, prod deploy 3b7858f8; rollback ebf34b5a)
API: https://fiveshare-api.aprewaturkson.workers.dev (Worker v9 5811a39e; rollback v8 9c8516bc)
D1: fiveshare-db (0dcc8f77-8390-4f2d-bb66-aacd3c3d7363). Backup: /workspace/five-backups/fiveshare-db-before-five-promote.sql (on the box)
Live code = branch `master` (fc12a03). This branch `five-wip` = unfinished work on top of it, NOT yet deployed.

Build: Next.js static export (Node 22), `NEXT_PUBLIC_TRENDING=top10`; build guard blocks preview URLs in prod builds. Worker in /worker. Never fabricate data; delete test rows.

## Still to do (owner: Samuel)
- Dock labels flipped: Dine = Netflix events page (first, default), Mine, Line, Pine, Wine = restaurants/drinks/cart/trips hub.
- Mine = copy nana's Mine component + CSS verbatim, wired to five data: grey @handle, thin + in rounded square, plain menu, ~95px ringed avatar, name + seal right of avatar, 3x2 stats (followers/following/forks, friends/haters/lovers), small black + and hairline stats/edit/send buttons, nana tab icons, edge-to-edge 3-col grid (2px), "Customize your pins" masonry; grey placeholder tiles when empty.
- School name only shows if .edu confirmed AND user turns on "show school" (D1: edu_confirmed, show_school).
- Default avatar: mini five logo (grey circle, user's initial in white bold lowercase five lettering).
- Verified seal: orange = schools (auto for official school sources), black = confirmed students.
- Line feed: fill with real existing content as nana Line cards; schools post under their real Instagram avatar; screen must not jump when dropping a Line.
- Dine (events): five logo top-left over a trailer-like hero, image-only rows, Top 10, then nana Verse feed (big image + related rail + engagement). Uniform soft cool Rhode-style image grade; prefer real photos (school IG / og:image) over flyers.
- Wine (plans): nana Verse feed as main layout; cart hands off to DoorDash/Uber Eats/Instacart/Drizly/GoPuff via deep links.
- Usernames like Instagram (unique, lowercase, live availability check, /@handle, @mentions).
- Sign up/in: X-style landing ("what's happening, near you", Create account / Sign in pills) + Instagram-clean forms, stepwise signup.
- Logo: fix the "fi" join in five-logo.svg (dot collides with f hook, seam at crossbar).
- Restyle Worker-rendered share pages; remove leftover old colors.
- Spotify/Apple Music now-playing needs SPOTIFY_CLIENT_ID/SECRET, APPLE_MUSIC_TEAM_ID/KEY_ID/PRIVATE_KEY.
