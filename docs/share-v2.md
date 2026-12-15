# Share v2 (branch share-sheet-v2)

One share sheet (src/fs/share-sheet.tsx, cards in src/fs/share-card.ts) for Lines, profiles, Tap In events and Wine spots, and an invite landing (src/fs/invite-landing.tsx) that every shared link opens.

## Invite action per item type

| Shared item | Card line / crawler title | Landing button | What the tap does |
|---|---|---|---|
| Line that has a chain (root Line with seals/add-ons/replies, or any post inside one) | "join the chain on five" / "@x invited you to join the chain on five" | Join the chain | Sign in or sign up first, then POST /api/line/:id/join-chain (adds you to line_chain_members). Button becomes "Open the chain" and opens the chain thread. |
| Line with no chain yet | "seal this line on five" / "@x invited you to seal this line on five" | Seal this line | Sign in first, then a box opens, "Seal it" posts POST /api/line {body, parentId}. You are then in the chain. |
| Profile | "follow @h on five" / "@x invited you to follow @h on five" | Follow @h | Sign in first, then follows (skipped if you already do). Then "See their lines". |
| Wine spot (place) | "see this spot on five" / "@x invited you to check out Name on five" | Get directions (secondary: See more on Wine) | No account needed. Opens Apple Maps or Google Maps. The Wine heart/fork is local-only, so there is nothing to save. |
| Tap In event | "tap in on five" | Tap In - I'm Going (existing landing) | Existing flow: sign in first (PENDING_TAP_KEY), then taps you in. |

## Assumptions about chains
- A post's chain is its root Line plus every post whose root_id is that root. The landing always resolves to the root.
- "In the chain" = author, anyone who posted under the root, or a row in line_chain_members (created lazily with CREATE TABLE IF NOT EXISTS; worker/migrations/0002_line_chain_members.sql is the same DDL).
- Joining does not post anything and does not change seal counts.
- A Line with no seals yet has no chain to join, so it says "Seal this line".
- Direct 1:1 Chains (line_chains) are private and have no URL; they are not shareable.
- `?from=` is now the sharer (viewer's handle, falling back to the Line author).
- Privacy: followers-only, expired, deleted and unknown Lines all return the same 404 ("isn't available"), for the invite preview, join and the crawler preview alike. Only the author and followers see a followers-only Line.
- Spot links carry name, lat/lon, type and address in the query string (no backend lookup); they have no per-spot preview image.

## Image-led cards (events, spots, photo Lines)
When the item has a photo, the Event / Spot / Photo cards and the Story card run the photo edge to edge across the top (1100 of 1350 px, 1400 of 1920 px for stories) with the title, date and venue over a plain dark gradient (no blur), and a clean band below (white, black, orange or the soft photo style) with the "five" wordmark, the invite line and the link. Without a photo, the text layouts are unchanged. A photo Line opens its sheet on the Photo card. The Tap In landing poster is taller, and the crawler og:image for /tap/<id> is the event's own image (feed poster, user-event photo, or its image URL), falling back to og.png only when there is none.

## Share on every page
A small share icon (ShareIconButton) sits in each header and opens the same sheet. Feeds get a Pinterest-style collage card (up to 4 tiles: photos first, then text tiles) plus a Story version; detail pages reuse their item card.

| Page | Where the icon is | Card |
|---|---|---|
| Dine (home feed, tab id "wine") | top bar, before the theme button | collage of the top ranked events (photos) |
| Line | the All / Following bar | collage of the first public Lines in view (photo Lines as photos, others as text tiles) |
| Pine | header right | generic "find your people" tile (no names) |
| Wine (tab id "dine") | header, left of the location chip | collage of Music & games sessions plus nearby places |
| Mine | existing Share profile button | profile card |
| Profile page (sheet) | header right (plus the existing button) | profile card |
| Line detail | detail bar right | Line card (Photo card for a photo Line) |
| Event detail / Tap In | circle on the poster, left of the close button | event card |
| Spot (Wine place tile) | Share button in the tile's action row | spot card |
| Invite landings (Line, profile, spot) | top right, left of "Not now" | that item's card |

Privacy for page shares: only Lines with world "all", not replies and not expired, are ever collected for the Line collage (followers-only Lines never are). Pine shares no names and none of your Friends / Followers lists; Mine and plans are personal so only the profile card is offered. The page link is only the tab (/?tab=line etc.), never a user's content.
Not covered: the legacy ChainView sheet in App.tsx has a share icon but is not reachable from the current Line tab (chains open in the Chains room); the Chains inbox is private and has none.
