# Desktop (ipn) release: deploy plan (NOT RUN)

Status: prepared only. Nothing has been pushed or deployed. Deploy only after Jesse explicitly approves and has seen the desktop screenshots.

## Rollback target (current live)
- Cloudflare Pages project: **fiveshare** (fiveshare.pages.dev, five.omanano.com)
- Current production deployment: **39ae648e-9c8f-4916-af9f-672ff5d71907**
  - created 2026-12-16 17:27 ET, branch main
  - message: "circle avatars + real likers only (line-dine-ship cdbdca9 on release-dec16b 9e47ac6)"
- Read on 2026-12-16 ~19:00 ET through the Cloudflare API (read-only GET of the project's canonical deployment and deployment list).
- Before deploying, re-check that production is still 39ae648e. Other bots deploy too. If it changed, rebase onto the new live code first and record the new rollback id.

## Base commit
- Live code: **cdbdca9** ("Circle avatar also for the signed-in tab-bar profile picture"). All live asset hashes matched the cdbdca9 build when checked at ~18:55 ET.
- Local repo: /workspace/five-desktop/release (git init; base commit = cdbdca9 source). Branch: **desktop-ipn**.

## Files changed (vs cdbdca9)
- src/app/desktop-ipn.css (new): desktop layout; Mine signed-out Sign in button capped at 320px, centred. Every rule is inside @media (min-width: 1024px). Includes the fix for the Line All/Following chips.
- src/fs/desk-chrome.tsx (new; search fix: the query is passed to ?tab=search via sessionStorage, because location.href unloads the page): client component. At >=1024px it renders the search bar, the sidebar brand link and "More", appends /desktop-ipn.css as the last <link> in <head>, and adds the Dine row arrows and keyboard handling. Below 1024px it renders nothing and removes its link, classes and listeners.
- src/app/layout.tsx: imports and renders <DeskChrome />.
- scripts/copy-desktop-css.mjs (new): copies src/app/desktop-ipn.css to public/desktop-ipn.css.
- scripts/export-static.mjs, package.json: run the copy before the build.
- .gitignore: ignores the generated public/desktop-ipn.css.
- Not included: the mock's side/top variants, desktop-nav.css, the deskNav switch and the post-build inject step.

## Build
    cd /workspace/five-desktop/release
    STATIC_EXPORT=1 NEXT_PUBLIC_STATIC=1 NEXT_PUBLIC_API_BASE=https://fiveshare-api.aprewaturkson.workers.dev node scripts/export-static.mjs
    # check: out/desktop-ipn.css exists

## Deploy (do NOT run without Jesse's approval)
    npx wrangler pages deploy out --project-name fiveshare --branch main --commit-dirty=true

## Rollback
    npx wrangler pages deployment tail is not needed. Roll back in the dashboard:
    Workers & Pages > fiveshare > Deployments > 39ae648e > "Rollback to this deployment"
    or via the API:
    POST /accounts/3a554928996b1d531109b76ac661a9b9/pages/projects/fiveshare/deployments/39ae648e-9c8f-4916-af9f-672ff5d71907/rollback

## Pre-deploy checklist
- [ ] Phone diff at 393x852 is 0 on Dine, Line and Pine, and Wine is at the live-vs-live noise floor (NOT yet verified for this release build).
- [ ] Jesse has seen the desktop screenshots at 1280, 1440 and 1920 (only 1440 exists so far).
- [ ] Live is still 39ae648e / cdbdca9.

## Verification (2026-12-16, ~21:30-21:50 ET, branch desktop-ipn)
- Phone 393x852 DPR 3, release vs live cdbdca9 base, videos hidden + animations paused:
  - run 1 (before search fix): 0 on all 7 tabs; base-vs-base noise 0 on all 7.
  - run 2 (final build): Dine, Worlds, Pine, Mine, Chains 0 (noise 0). Line 26 vs noise 0; Wine 19 vs noise 39.
  - run 3 (Line + Wine only): Line 0 vs noise 59; Wine 59 vs noise 59.
  - The nonzero diffs move between runs and appear in base-vs-base too (Line verified-badge edge, Wine side-thumbnail edges), so they are capture noise, not desktop CSS.
- Desktop shots + sheets: release-shots/sheet-{1280x800,1440x900,1920x1080}.png. Wine stray wordmark gone. Mine button cap visible.
- Keyboard at 1440: sidebar items, search pill and Dine "Top 10 this week" row show visible focus rings. ArrowRight on the focused row scrolled it 0 -> 1000.
- Search: Enter with "party" -> /?tab=search, input "party", "41 results".
- Re-check the live deployment id before deploying.
