# Five

**Live site: [https://five.omanano.com](https://five.omanano.com)**

Five ("what's happening, near you") is a mobile-first app for finding events, premieres and plans around East Coast campuses and cities, seeing what people post about them, and making plans with friends. It started as Fiveshare, a community calendar for the Five College consortium, and the repository keeps that name.

Event listings come from each school's or city's public calendar. Five does not invent events, and a Tap In or RSVP here is a note inside Five, not a registration with the school or organizer.

`master` holds the code that is live on five.omanano.com (synced December 17, 2026). The old address, `https://fiveshare.pages.dev`, redirects to `https://five.omanano.com`.

## Screenshots

Live site on a 390 × 844 phone screen, December 17, 2026.

| Dine | Line | Pine | Wine | Mine |
| --- | --- | --- | --- | --- |
| <img src="docs/screenshots/dine.png" width="180" alt="Dine tab"> | <img src="docs/screenshots/line.png" width="180" alt="Line tab"> | <img src="docs/screenshots/pine.png" width="180" alt="Pine tab"> | <img src="docs/screenshots/wine.png" width="180" alt="Wine tab"> | <img src="docs/screenshots/mine.png" width="180" alt="Mine tab (signed out)"> |

## What's in the app

Five is one page with five bottom tabs. The labels below are the ones on the live site. **In the code the internal tab ids are swapped for two of them:** the dock label **Dine** is internal tab `wine` (renders `DineScreen`), and the dock label **Wine** is internal tab `dine` (renders `WineFeed`).

| Tab | What it shows | Main code |
| --- | --- | --- |
| **Dine** | The home screen: a full-bleed hero of premieres and events with Pull up / Remind, Top 10 this week poster rows, sports Top 10s and matchups, festivals, on-sales, pop-ups and trailer clips. | `src/fs/dine/` (`DineScreen.tsx`, `DineD.tsx`), `src/app/dine.css` |
| **Line** | Short posts from people and places near you. Sub-tabs: **Ladder** (ranked feed with infinite scroll), **Yours**, **Worlds** (sports scores, entertainment, business), **Chains** (group conversations). Tap in, bring a friend, save, repost. | `src/fs/nana-line.tsx`, `src/fs/line-*.ts`, `src/fs/chains-proto.tsx`, `worker/line-*.mjs` |
| **Pine** | Groups: a quiet list of campus, city and topic rooms (popping ones first), with a Verse / Vaurs / Vous / Vault bar for friends. | `src/fs/pine-*.tsx`, `src/app/pine-crews.css` |
| **Wine** | A visual feed of lists and plans (books, shows, music, places), with For you, Watch, Cart, Listen and Trips. | `src/fs/wine-*.tsx`, `src/fs/wine-*.json` |
| **Mine** | Your profile (sign in required): posts, events, Lines, saved items, Wrapped. | `src/fs/App.tsx`, `src/app/nana-profile.css`, `src/fs/wrapped*` |

Also in the app: a red launch screen (`src/fs/Splash.tsx`, `docs/splash.md`), a 3-step sign-up with a 13+ birthday gate (`worker/auth-rules.mjs`), a share sheet and link previews (`docs/share-v2.md`, `docs/link-previews.md`), and a desktop layout above 1024 px (`src/fs/desk-chrome.tsx`).

Deep links use query strings on the home page, for example `/?tab=line`, `/?line=<id>` to open one Line, and `/@handle`, which goes to `/?u=<handle>`.

## How it's built

- **Front end:** Next.js 15 and React 19 as a static export. `src/app/page.tsx` is a single page that loads `src/fs/App.tsx`. Hosted on Cloudflare Pages (project `fiveshare`) at five.omanano.com.
- **Pages edge:** `pages-edge/_worker.js` + `_routes.json` route share links (`/l/<id>`, `/@handle`, `/tap/<id>`, `/og/...`) and the old-host redirect. They are copied into the static export when deploying.
- **API:** a Cloudflare Worker in `worker/index.js` (Worker name `fiveshare-api`) backed by the D1 database `fiveshare-db`. Schema in `worker/schema.sql`, changes in `worker/migrations/`. Production API: `https://fiveshare-api.aprewaturkson.workers.dev` (`GET /api/health` returns `ok`). The front end reaches it through `NEXT_PUBLIC_API_BASE`.
- **Event data:** `npm run ingest` reads the calendars in `config/sources.json` and `config/eastcoast.json` into SQLite; `scripts/bake-feed.ts` bakes `data/v1/feed.json`.
- **Not in git:** `data/`, `public/media/` and `public/data/` are generated or fetched and are gitignored. The live copies are served at `https://five.omanano.com/data/v1/feed.json` and `/media/...`; a deploy must include them. Dine and Line media that the app ships with live in `public/dine/` and `public/line/`.
- `fly.toml`, the `Dockerfile` and `.github/workflows/pages.yml` are left over from earlier setups and are not how five.omanano.com is published.

## Folder map

| Path | What's there |
| --- | --- |
| `src/app/` | Next.js app shell (`layout.tsx`, `page.tsx`) and all CSS |
| `src/fs/` | The app itself: tabs, feeds, splash, share sheet, Wrapped, plus unit tests (`*.test.ts`) |
| `src/fs/dine/` | Dine screen, rows, Top 10 detail, trailers, plans |
| `src/lib/` | Shared helpers: API client, auth, images, crop, time |
| `src/ingest/` | Calendar ingestion (Localist, iCal, RSS, LiveWhale, HTML) |
| `worker/` | Cloudflare Worker API, D1 schema and migrations, Worker tests (`*.test.mjs`) |
| `pages-edge/` | Cloudflare Pages `_worker.js` for share links |
| `config/` | Sources, Line pool and seed data, IG stats |
| `scripts/` | Build, sync and data scripts (`export-static.mjs`, `make-splash.ts`, `sync-*.mjs`, photo checks) |
| `public/` | Static assets, icons, `_headers`, `_redirects`, Dine/Line/Wine media |
| `docs/` | API, share, splash and Wrapped notes; screenshots |
| `HANDOFF.md` | Running log of what shipped, deploy ids and rollback targets. Read this first before changing anything. |

## Local development

Node 22.

```bash
cp .env.example .env
npm install
npm run dev        # http://localhost:3000
```

Other scripts from `package.json`:

```bash
npm test           # app and Worker unit tests
npm run typecheck  # tsc --noEmit
npm run build      # next build (runs make-splash and copies desktop CSS first)
npm run ingest     # refresh calendars into SQLite
```

Static export like the one on Cloudflare Pages:

```bash
STATIC_EXPORT=1 NEXT_PUBLIC_STATIC=1 \
NEXT_PUBLIC_API_BASE=https://fiveshare-api.aprewaturkson.workers.dev \
node scripts/export-static.mjs      # writes out/
```

Then copy `pages-edge/_worker.js` and `pages-edge/_routes.json` into `out/`, add `/data` and `/media`, and deploy `out/` to the Pages project `fiveshare`. The Worker lives in `worker/` and deploys separately.

Settings and their placeholders are listed in `.env.example`. Never commit real tokens.

## Working on Five

- Build on `master`; open a branch and a pull request for each change.
- Production deploys need the owner's OK. Record each deploy id and its rollback target in `HANDOFF.md`.
- Use real data only; delete any test rows you create in D1.

## License

See [LICENSE](LICENSE).
