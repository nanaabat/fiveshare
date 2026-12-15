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
