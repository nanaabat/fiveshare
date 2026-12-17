# Five

**Live site: [https://five.omanano.com](https://five.omanano.com)**

Five ("what's happening, near you") is a mobile-first app for finding events around East Coast campuses and cities, seeing what people are posting about them, and making plans with friends. It started as Fiveshare, a community calendar for the Five College consortium, and the repository keeps that name.

Event listings come from each school's or city's public calendar. Five does not invent events, and a Tap In or RSVP here is a note inside Five, not a registration with the school or organizer.

The old address, `https://fiveshare.pages.dev`, now redirects to `https://five.omanano.com`.

## What's in the app

Five is one page with five bottom tabs. The labels below are the ones on the live site. In the code, the first tab's internal id is `wine` and the last tab's is `dine`.

| Tab | What it shows |
| --- | --- |
| **Dine** | The home feed: events near your chosen location, with **For you** and **Top 10** views, a school and region picker, search, and Tap In / Going / Save on events. |
| **Mine** | Your profile: posts, events you're hosting or going to, your Lines, saved items, stats, and creating an event or a music / game Tap In. |
| **Line** | Short posts from people near you, with **Ladder**, **Worlds**, **Yours** and **Chains** (conversations), plus likes, seals, add-ons and forks. Campus and city chat Rooms live here too. |
| **Pine** | Your people: groups, friends, followers, and finding people by username or name. |
| **Wine** | Plans: events you're going to, places to eat or shop nearby (from OpenStreetMap), trips (flights, trains, stays) and rides, plus a cart. |

Deep links use query strings on the home page, for example `/?tab=line`, `/?line=<id>` to open one Line, and `/@handle`, which `public/_redirects` sends to `/?u=<handle>`.

The live site's feed (`/data/v1/feed.json`) covers 33 campuses plus New York City, Boston, Washington, DC and Providence, grouped into seven regions: Five Colleges, Boston, New England, New York, Mid-Atlantic & DC, Southeast, and Cities.

## How it's built

- **Front end:** Next.js 15 and React 19, written as a static export (`src/app` is a single page that loads `src/fs/App.tsx`; the Line UI is in `src/fs/nana-line.tsx`). It is hosted on Cloudflare Pages at five.omanano.com.
- **Event data:** `npm run ingest` reads the calendars listed in `config/sources.json` and `config/eastcoast.json` (Localist, iCal, RSS, LiveWhale and HTML listings) into SQLite. `scripts/bake-feed.ts` bakes the result into the static `data/v1/feed.json` the site reads. Photo checks live in `scripts/*.py` and `src/lib/crop.ts`.
- **API:** a Cloudflare Worker in `worker/index.js` backed by the D1 database `fiveshare-db`. It handles sign-in, RSVPs, event chat, Rooms, the Line, follows, profiles, carts, nearby places and an admin dashboard. The production API is `https://fiveshare-api.aprewaturkson.workers.dev` (`GET /api/health` returns `ok`). The front end reaches it through `NEXT_PUBLIC_API_BASE`.
- `fly.toml` and the `Dockerfile` are left over from the earlier Node server build with SQLite accounts.

## Local development

Node 22.

```bash
cp .env.example .env
npm install
npm run ingest     # refresh calendars into SQLite
npm run dev        # http://localhost:3000
```

Other scripts from `package.json`:

```bash
npm test           # calendar parsing, image, crop and Line tests
npm run typecheck  # tsc --noEmit
npm run build      # next build
npm start          # serve the production build on port 3000
```

For a static export like the one on Cloudflare Pages, build with `STATIC_EXPORT=1` (see `next.config.ts` and `scripts/export-static.mjs`). Settings and their placeholders are listed in `.env.example`; never commit real tokens.

The GitHub Pages workflow in `.github/workflows/pages.yml` is from the earlier static setup and is not how five.omanano.com is published.

## License

See [LICENSE](LICENSE).
