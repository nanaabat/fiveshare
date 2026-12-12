# Fiveshare

Fiveshare is a community calendar for college events in the Pioneer Valley and Boston. It reads each school's public calendar and lays the listings out like a browse page: a wide hero, a For You strip, a row for every school, trending, and a photo mosaic.

The schools are Amherst College, Mount Holyoke, Smith, Hampshire, UMass Amherst, MIT, Harvard College, Boston University, and Northeastern.

Listings are copied from those calendars. Fiveshare does not invent events. An RSVP here is a reminder. It does not register you with the school.

## Screenshots

The home page, Pioneer Valley. The hero is a bright group photo, with the wordmark on the black bar above it. For You is a gapless row of waist-up portraits.

![Home](docs/screenshots/v12/hero.png)

School rows are 3:2 scene photos and run off the right edge.

![School rows](docs/screenshots/v12/schools.png)

Trending uses the same portrait tiles as For You.

![Trending](docs/screenshots/v12/trending.png)

By Fiveshare is a dense set of tall columns. The orange marks sit in the black gaps.

![Mosaic](docs/screenshots/v12/mosaic.png)

Webinars, live streams, and the footer.

![Webinars and footer](docs/screenshots/v12/webinars.png)

The same page at a phone width.

![Home on a phone](docs/screenshots/v12/hero-mobile.png)

Side-by-side checks against the design boards, including close crops, are generated as `compare-v6-*.png` when the page is reviewed. The copies above are the site itself.

## Features

- Public browsing, search, and event pages. Sign-in is only for Save and RSVP on the server build.
- Pioneer Valley and Boston, with a row for each school.
- Photos are chosen for the shape of the tile. For You and Trending are one or two people, waist-up, face in the upper third. School rows are groups and gatherings. The hero is a wide bright group. The mosaic is a tall single person or performance. A photo that cannot be cropped that way is not used in that slot.
- A photo is kept only when it is sharp (Laplacian variance), not heavily block-compressed, and the crop has at least twice the pixels of the tile at a 1440px desktop and at a 390px phone at 3x.
- Curated Instagram posts from `config/instagram.json` fill a school row that would otherwise have fewer than ten pictures. They are official oEmbeds, credited, and linked to the post.
- Search across title, place, school, and description.
- On the server, accounts, saved events, and RSVPs. On the static site, the same buttons store the note in the browser and sign-in is hidden.

## Architecture

Calendars are listed in `config/sources.json`. `npm run ingest` reads Localist, iCal, Amherst's Hub RSS, Smith's HTML listings, and Harvard's LiveWhale feed, and writes SQLite (`data/fiveshare.sqlite` by default). The same event from two feeds is shown once.

`scripts/fit.py` downloads candidate photos from the seeded set and from school news, athletics, and arts pages. It prefers the largest file it can find (Localist `original`, `srcset` widths, size parameters stripped). OpenCV records face boxes, person boxes, Laplacian variance, and a JPEG blockiness ratio into `config/photo-fit.json`.

`src/lib/crop.ts` turns those boxes into a crop for each slot. The stylesheet sizes in `src/lib/slots.ts` are the sizes the page uses. A crop is rejected when it would cut a head, leave the subject tiny, or fall under the resolution gate.

The server resizes remote photos through `/api/media`. The static export downloads them, limits the long side to 2400 pixels with Sharp, and serves the files from the site, so Pages never calls `/api/media`.

Instagram is oEmbed only. Fiveshare does not scrape instagram.com. Thumbnail fields were removed from that API, so a post is the embed HTML clipped to the tile.

## Local development

Node 22.

```bash
cp .env.example .env
npm install
npm run ingest
python3 -m pip install -r scripts/requirements-images.txt
python3 scripts/fit.py
npm run dev
```

Open http://localhost:3000. `python3 scripts/fit.py` is what refreshes the photo measurements. Without it, the page uses the `config/photo-fit.json` already in the repo.

`npm test` checks calendar parsing, image URL selection, and the crop rules. `npm run build && npm start` runs the production server.

## GitHub Pages

Pages cannot run Node or SQLite. The static export bakes the calendars and the photos into HTML and JSON.

`.github/workflows/pages.yml` runs on a cron every three hours, on `workflow_dispatch`, and on a push to `master`. It ingests, checks that each listing is still a real upcoming event on that school's own calendar, scores photos, bakes images, builds with `output: 'export'`, and publishes. The bake writes `data/verification-report.json` with per-school fetched, verified, and dropped counts. If a source fails and that school is left with no verified events, the site for the other schools is still published and the workflow then fails so the break is visible.

This repository is private. Free GitHub Pages needs a public repository, or a paid plan that allows Pages on a private one. The workflow does not change visibility and does not create a repository. Pick one of the two targets with the `PAGES_TARGET` Actions variable.

### Option 1 — Pages on this repository

Use this when the repository is public, or when the account has a plan that serves Pages from a private repository.

1. In the repository, open Settings → Secrets and variables → Actions → Variables.
2. Leave `PAGES_TARGET` unset, or set it to `github`.
3. Set `PAGES_BASE_PATH` to `/fiveshare` if the site will be `https://nanaabat.github.io/fiveshare/`. Leave it empty if Pages is serving the domain root (a user site such as `https://nanaabat.github.io/`).
4. Settings → Pages → Build and deployment → Source: GitHub Actions.
5. Run the "GitHub Pages" workflow, or push to `master`.

The deploy job uses `actions/deploy-pages`. If the repository is private and the plan does not include Pages, that job fails. Use option 2 instead.

### Option 2 — a separate public repository

Use this to keep this repository private and publish the built files somewhere public, for example `nanaabat/fiveshare-site`.

1. Create the public repository yourself (the workflow will not create it). It can be empty.
2. Create a personal access token that can push to that repository. Store it as the Actions secret `PAGES_DEPLOY_TOKEN`.
3. Set the Actions variable `PAGES_TARGET` to `external`.
4. Set the Actions variable `PAGES_SITE_REPO` to `owner/name`, for example `nanaabat/fiveshare-site`.
5. Set `PAGES_BASE_PATH` the same way as option 1. For `https://nanaabat.github.io/fiveshare-site/` the value is `/fiveshare-site`.
6. In the public repository, set Pages to deploy from the `main` branch (or whichever branch the token pushes).
7. Run the workflow.

The external job clones that repository, replaces the files with the `out/` export, adds `.nojekyll`, and pushes. It does not change this repository's visibility.

You can also build the export locally:

```bash
npm run ingest
python3 scripts/fit.py
STATIC_EXPORT=1 NEXT_PUBLIC_STATIC=1 NEXT_PUBLIC_BASE_PATH=/fiveshare-site npx tsx scripts/bake-static.ts
STATIC_EXPORT=1 NEXT_PUBLIC_STATIC=1 NEXT_PUBLIC_BASE_PATH=/fiveshare-site node scripts/export-static.mjs
```

The site is in `out/`. `scripts/export-static.mjs` moves `src/app/api` and `src/middleware.ts` aside for the duration of the build, because Pages cannot host route handlers, and puts them back when the build finishes.

On the static site, search reads `data/search.json` in the browser. Save and RSVP write `localStorage` under `fiveshare-marks`. Sign-in, account creation, and the account page explain that accounts belong to the server build.

## Fly.io

The server build is the one with accounts, the ingest schedule, and `/api/media`. It needs one long-running Node 22 process and a disk. `fly.toml` is that setup. It is not deployed from here.

```bash
fly launch --copy-config --no-deploy --name fiveshare
fly volumes create fiveshare_data --region iad --size 1
fly secrets set \
  SESSION_SECRET="$(openssl rand -hex 32)" \
  INGEST_SECRET="$(openssl rand -hex 32)" \
  COOKIE_SECURE=1
fly deploy
```

The app listens on `PORT` (3000). `GET /api/health` checks that the database opens. The volume is mounted at `/app/data`. Resized photos are cached in `/app/data/image-cache`.

```bash
docker build -t fiveshare .
docker run --env-file .env -p 3000:3000 -v fiveshare-data:/app/data -e DATABASE_PATH=/app/data/fiveshare.sqlite -e COOKIE_SECURE=0 fiveshare
```

Refresh from outside the process with `POST /api/ingest` and `Authorization: Bearer $INGEST_SECRET`.

## Environment variables

Put real values in `.env`. That file is not committed. Shapes are in `.env.example`.

| Name | Role |
| --- | --- |
| `SESSION_SECRET` | Signs session cookies on the server. |
| `INGEST_SECRET` | Bearer token for `POST /api/ingest`. |
| `DATABASE_PATH` | SQLite file. Default `data/fiveshare.sqlite`. |
| `INGEST_INTERVAL_HOURS` | How often the running server refreshes calendars. Default 6. |
| `INGEST_WINDOW_DAYS` | How many days ahead to keep. Default 45. |
| `FIVESHARE_DISABLE_SCHEDULER` | Set to `1` to stop the in-process refresh. |
| `COOKIE_SECURE` | `1` forces a Secure cookie. `0` forces it off. Unset follows `x-forwarded-proto`. |
| `CORS_ORIGINS` | Origins allowed to call `/api/v1`. Default `*`. |
| `META_APP_TOKEN` | Optional Meta token for a higher Instagram oEmbed quota. |
| `STATIC_EXPORT` | Set to `1` for the Pages build. |
| `NEXT_PUBLIC_STATIC` | Set to `1` with `STATIC_EXPORT`. The browser uses it to hide sign-in and store saves locally. |
| `NEXT_PUBLIC_BASE_PATH` | Prefix for a project page, such as `/fiveshare`. Empty at the domain root. |

Actions variables and secrets, set in the GitHub UI, not in `.env`:

| Name | Role |
| --- | --- |
| `PAGES_TARGET` | `github` (default) or `external`. |
| `PAGES_BASE_PATH` | Becomes `NEXT_PUBLIC_BASE_PATH` in the workflow. |
| `PAGES_SITE_REPO` | `owner/name` of the public repo. External target only. |
| `PAGES_DEPLOY_TOKEN` | Secret. Push access to `PAGES_SITE_REPO`. External target only. |

## Mobile API

On the server, `/api/v1` is the read API. The field list is in [docs/api.md](docs/api.md).

- `GET /api/v1/events` with `school`, `region`, `category`, `from`, `to`, `q`, `page`, and `perPage`
- `GET /api/v1/events/:id`
- `GET /api/v1/schools`
- `GET /api/v1/categories`
- `POST /api/v1/auth/signup` and `POST /api/v1/auth/login` return a bearer token
- `POST` and `DELETE /api/v1/events/:id/save` and `/rsvp` take `Authorization: Bearer <token>`

Reads are public. Each IP gets 120 reads and 20 auth calls a minute.

The static export has no server, so the same payloads are files. Paths are relative to the site root (after `basePath` when one is set):

| Server | Static file |
| --- | --- |
| `GET /api/v1/events` | `/data/v1/events.json` |
| `GET /api/v1/events/:id` | `/data/v1/events/:id.json` |
| `GET /api/v1/schools` | `/data/v1/schools.json` |
| `GET /api/v1/categories` | `/data/v1/categories.json` |

The static event list is one page containing every listing in the ingest window. Save, RSVP, and auth stay on the server. The static site keeps those notes in the browser instead.

Search on the static site uses `/data/search.json`, which is a shorter list (id, title, school, when, place, a short description, image) for the page. It is not part of the mobile API.
