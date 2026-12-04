# Fiveshare

Fiveshare is a community calendar for college events in the Pioneer Valley and Boston. It pulls public listings from each school, and a signed-in person can filter them, save them, and RSVP.

The schools are Amherst College, Mount Holyoke, Smith, Hampshire, UMass Amherst, MIT, Harvard College, Boston University, and Northeastern.

Listings are copied from those calendars. Fiveshare does not invent events. An RSVP here is a note on your account. It does not register you with the school.

## What the 2020 project was

The original files, now in [`archive/prototype`](archive/prototype), are a 2019–2020 static experiment. The page was a saved Netflix browse screen with Eventbrite metadata mixed in. Every nav link pointed at Instagram. The stylesheets were copied out of browser devtools (and from Amazon and Atom) and do not form a working site. `frontend.js` was the text `ghguuh`. Campus photos in the repo root were the start of a visual collection. The intent, from the nav and the comments, was a dark, browse-style home for Five College events: home, categories, college, coming up, today, a watchlist, search, and a way to organize or create an event.

This version keeps that job — one place to see what is happening across these campuses — and replaces the mock with live calendars and accounts.

The home page follows the 2021 browse boards: a black field, the orange italic wordmark, Home / Search / Sign in, a hero slideshow, a For You strip that opens in place, school rows with arrows, event-type tiles, and the orange footer. `design/tokens.css` is an earlier shared palette and is not what the page uses. The 2020 photo files that used to sit in the repo root are not part of the app.

## Stack

Next.js (App Router) and SQLite, with email and password sessions.

That is the smallest setup that can do three things at once: serve the site, keep accounts, and refresh calendars on a schedule. SQLite is a file on disk, so a laptop or a single server needs no separate database. Sessions are httpOnly cookies. Passwords are hashed. There is no email provider, so signup does not send a confirmation message.

GitHub Pages cannot run this. The site needs a Node process. If you later run more than one server, move the database to Postgres. The table shapes are ordinary SQL.

## Screenshots

Home, Pioneer Valley. The hero is a recommended event photo. For You sits under it:

![Fiveshare home](docs/screenshots/home-browse.png)

Amherst's row. Arrows scroll the row, and the next photo peeks in:

![Amherst carousel](docs/screenshots/carousel-amherst.png)

A For You card opened in place. Save and RSVP ask you to sign in:

![Expanded card](docs/screenshots/expanded-card.png)

Search:

![Search](docs/screenshots/search.png)

An event. The photo is the full asset, resized for the page:

![Event detail](docs/screenshots/event-detail-browse.png)

Smith has no usable photos in the current feeds, so those cards are typographic:

![Smith fallback cards](docs/screenshots/smith-fallback.png)

A phone-width home:

![Home on a phone](docs/screenshots/home-mobile-browse.png)

## Setup

Node 22 (`engines.node` is `22.x`).

```bash
cp .env.example .env
npm install
npm run ingest
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Create an account, then open Events.

`npm run ingest` is safe to repeat. A source that fails leaves its previous rows in place. A source that succeeds replaces only its own rows.

`npm test` checks the calendar parsers. `npm run build && npm start` runs the production server.

## Environment variables

Names only. Put real values in `.env`, which is not committed. Examples of the shape live in [`.env.example`](.env.example).

| Name | Role |
| --- | --- |
| `SESSION_SECRET` | Signs session cookies. Use a long random string in production. |
| `INGEST_SECRET` | Bearer token for `POST /api/ingest`. |
| `DATABASE_PATH` | SQLite file. Default `data/fiveshare.sqlite`. Put this on a persistent disk. |
| `INGEST_INTERVAL_HOURS` | How often the running server refreshes calendars. Default 6. |
| `INGEST_WINDOW_DAYS` | How many days ahead to keep. Default 45. |
| `FIVESHARE_DISABLE_SCHEDULER` | Set to `1` to stop the in-process refresh. |
| `COOKIE_SECURE` | Optional. Unset marks the cookie Secure only when `x-forwarded-proto` is `https`. `1` forces Secure. `0` forces it off. |

## How ingestion works

Sources are listed in [`config/sources.json`](config/sources.json). Each entry has a school, a type, a URL, and a priority. To add a school, add it under `schools` and add one or more `sources`.

Types:

- `localist` — JSON API used by UMass, Mount Holyoke, MIT, and Northeastern. `{start}`, `{days}`, and `{page}` are filled in.
- `ical` — iCalendar. `{start}` and `{end}` are filled in when the URL has them.
- `rss-microformat` — RSS that includes h-event start, end, and location in the description. This is Amherst's Hub feed.
- `smith-html` — Smith publishes the college listing as HTML, not as a feed. The ingester reads those public pages and each event's public detail page for the location, with a short pause between requests.

The same event from two feeds (same school, same normalized title, same start minute) is shown once. The lower `priority` number wins.

A timed listing longer than 72 hours, or an all-day listing longer than 31 days, is skipped. Those spans are usually a whole recurring series stuffed into one calendar record, not one occurrence. Inventing the missing dates would be worse than leaving them out.

While `npm start` is running, the server refreshes on the interval above if the last successful run is older than that. You can also call:

```bash
curl -X POST -H "Authorization: Bearer $INGEST_SECRET" https://your-host/api/ingest
```

`GET /api/ingest` returns the last summary and does not require the secret.

### Last ingest

Run on 4 December 2026. The window is 45 days. Counts below are what the site shows after duplicate titles at the same minute are collapsed. "With a photo" is a usable image, not a logo or a feed-wide default.

| School | Visible | With a photo | Before |
| --- | ---: | ---: | --- |
| Amherst College | 41 | 41 | 32 of 41. Enclosures were the 600px `preset=med-w` file. |
| Mount Holyoke | 198 | 198 | 198 of 198, at Localist's 750px `huge` size. Now the original. |
| Smith | 264 | 0 | 31 of 260. Those 31 were the college tassel and page chrome, which are now dropped. |
| UMass Amherst | 93 | 92 | 92 of 92. |
| Hampshire | 0 | 0 | Not ingested. The public Engage feed is connected and empty. |
| MIT | 323 | 268 | 323 of 323, including one athletics photo reused across the feed. That default is dropped. |
| Harvard College | 154 | 127 | 60 of 71. LiveWhale was ignoring `/page/N` and only the first page was stored, as 150px crops. |
| Boston University | 254 | 80 | 0 of 95. The iCal has no photos. The Localist calendar now supplies them. |
| Northeastern | 59 | 28 | 59 of 59, including the flags photo used as a default. That default is dropped. |
| **Total** | **1386** | **834** | **795 of 1139** |

"Before" is the same window read with the previous parsers, before this change. Harvard's before count is low because of the pagination bug, not because the college had only 71 events.

The only source that failed:

- **Amherst College Drupal iCal** at `https://www.amherst.edu/news/events/calendar/master?mm_calendar=ical/` returned HTTP 405. The host serves a human-check page to this client. Amherst events on the site are from The Hub RSS (`https://thehub.amherst.edu/events.rss`), which covers about the next 30 days, not the full Drupal calendar.

These feeds are recorded in the config and left off, so they are easy to turn on:

- Mount Holyoke Embark (CampusGroups) public iCal
- MIT Engage public iCal
- Harvard College SOCO public iCal
- Boston University TerrierCentral public iCal

## Accounts

Sign up asks for a display name, an email, and a password of at least 8 characters. The display name is only shown to you. Browsing, search, and event pages are public. Sign in is asked only when you save an event or RSVP. There is no confirmation email and no password reset until an email provider is connected.

Filters: region (Pioneer Valley or Boston), school, one of the nine event types (Dance, Music, Fashion, Party, Networking, Chill, Art, Food, Academics), date range, and a text search. Feed categories are mapped onto those types.

## Deployment

This will not run on GitHub Pages or Vercel serverless. SQLite, the native `better-sqlite3` module, and the in-process calendar refresh need one long-running Node 22 process and a persistent disk. Fly.io is the setup in `fly.toml`.

The app listens on `PORT` (3000). `GET /api/health` checks that the database opens. Machines are not auto-stopped, so the scheduler keeps running. The volume is mounted at `/app/data`, which is the directory of `DATABASE_PATH` (`/app/data/fiveshare.sqlite`). Resized photos are cached in `/app/data/image-cache` on that same volume.

Create the app, the volume, and the secrets, then deploy. Do this from a Fly account you control. If the name `fiveshare` is taken, change `app` in `fly.toml` or pass `--name`.

```bash
fly launch --copy-config --no-deploy --name fiveshare
fly volumes create fiveshare_data --region iad --size 1
fly secrets set \
  SESSION_SECRET="$(openssl rand -hex 32)" \
  INGEST_SECRET="$(openssl rand -hex 32)" \
  COOKIE_SECURE=1
fly deploy
```

`SESSION_SECRET` signs session cookies. `INGEST_SECRET` is the bearer token for `POST /api/ingest`. `COOKIE_SECURE=1` marks the session cookie Secure. Fly terminates TLS and sets `x-forwarded-proto`.

The container starts the server immediately and runs ingest in the background, then again on the schedule (`INGEST_INTERVAL_HOURS`, default 6). A failed source does not stop the server. Health checks hit `/api/health`.

A local Docker run is the same image. Mount a volume on `/app/data`.

```bash
docker build -t fiveshare .
docker run --env-file .env -p 3000:3000 -v fiveshare-data:/app/data -e DATABASE_PATH=/app/data/fiveshare.sqlite -e COOKIE_SECURE=0 fiveshare
```

You can also refresh from outside the process:

```bash
curl -fsS -X POST -H "Authorization: Bearer $INGEST_SECRET" https://your-host/api/ingest
```

## API for Visuad

`/api/v1` is the stable read API a mobile app calls. The contract is [docs/api.md](docs/api.md).

- `GET /api/v1/events` with `school`, `region`, `category`, `from`, `to`, `q`, `page`, and `perPage`
- `GET /api/v1/events/:id`
- `GET /api/v1/schools`
- `GET /api/v1/categories`
- `POST /api/v1/auth/signup` and `POST /api/v1/auth/login` return a bearer token. That account is the same email and password as the website.
- `POST` and `DELETE /api/v1/events/:id/save` and `/rsvp` take `Authorization: Bearer <token>`

Each event includes `title`, `start` and `end` as ISO-8601 with a timezone offset, `location`, `school`, `region`, `category`, `description`, `url` (the school's own page), `registrationUrl` (a ticket link from the feed, or `null`), and `imageUrl` (the largest usable photo, or `null`). Registering with the school happens at `registrationUrl` when it is set, and at `url` otherwise. A Fiveshare RSVP only marks the account.

Reads are public. CORS defaults to any origin (`CORS_ORIGINS` can narrow it). Each IP gets 120 reads and 20 auth calls a minute.

Localist calendars contribute the original photo and `ticket_url`. Harvard College is read from the LiveWhale JSON feed. Boston University's photo calendar is the Localist API at `butodayevents.bu.edu`, with the university iCal filling listings that calendar does not have. The event page's main button is "Register on the school site".

## Photos

Each card uses the largest image the feed will give, served through `/api/media`, which resizes to 480, 800, 1200, or 1600 pixels and caches a WebP on the data volume. The browser gets a `srcset`. Logos, placeholders, tiny assets, and a photo reused across a large share of one feed are dropped. An event with no usable photo gets a typographic card instead of a broken image.

When a feed has no photo, ingest fetches that event's own page (one at a time, cached, and a host that returns 401, 403, or 429 is skipped for the rest of the run) and keeps `og:image`, `twitter:image`, or the widest `srcset` candidate.

Localist `huge` URLs are rewritten to `original` (about 2000px instead of 750). Campus Labs `preset=med-w` (600px) is dropped so the full file is used. LiveWhale's 150px crop is rewritten to the original file behind that thumbnail. Amherst's RSS enclosure, `media:content`, and images inside the description are all considered.

## Hampshire College

Hampshire's public Campus Labs Engage calendar is ingested (`https://engage.hampshire.edu/events.ics`, with the same feed as RSS). On 4 December 2026 that feed was valid and listed no public events in the following 30 days, so the Hampshire row says so. The intranet calendar at `calendar.hampshire.edu` redirects to a login page and is not ingested. LibCal is the library calendar, not the campus calendar, so it is not used as Hampshire's feed.

## Instagram covers

Official Instagram photos are optional covers. Fiveshare does not scrape instagram.com, does not use a logged-in session, and does not call an unofficial API.

What Meta allows, as of the Instagram Platform changelog and the Graph API reference for `instagram_oembed` (checked 4 December 2026):

- `GET https://graph.facebook.com/v21.0/instagram_oembed?url={post}` is the supported way to display another account's public post.
- Since 15 June 2026 the call works with no access token, up to 1,000 requests an hour. A token from an app with Meta oEmbed Read approved raises that to 5 million a day. Set `META_APP_TOKEN` to that token (`app-id|app-secret` or a user token). With no token, Fiveshare tries the tokenless call. If it fails, covers from Instagram are skipped and the rest of the site still runs.
- On 3 November 2025 Meta removed `thumbnail_url`, `author_name`, and `author_url` from the response. The payload that remains is embed HTML (`html`, `width`, `provider_name`). Fiveshare shows that embed, with a visible `@handle on Instagram` credit and a link to the post. It does not download a raw image from Instagram.

Post URLs have to come from a permitted place: a link on the school's own site, or a permalink you add under `posts` in [`config/instagram.json`](config/instagram.json). The accounts listed there are the ones linked from each school's website (Mount Holyoke's orientation page also names `@mhcstudentlife`). Matching order when a post is available: a post that fits the event, otherwise a people/campus photo from that school's accounts in a similar category, rotated so neighbors do not share a picture.

To turn the higher quota on:

1. Create a Meta developer app at [developers.facebook.com](https://developers.facebook.com/).
2. Add the Instagram product and request the **Meta oEmbed Read** feature (App Review) if you want the higher limit. Tokenless access does not need review.
3. `fly secrets set META_APP_TOKEN=...` (or put it in `.env` locally). Do not commit the token.
4. Add post permalinks to `config/instagram.json` under `posts`, keyed by handle. Each handle's list is `{ "url", "category" }`.

Sources: [Instagram Platform changelog](https://developers.facebook.com/documentation/instagram-platform/changelog), [Instagram oEmbed reference](https://developers.facebook.com/docs/graph-api/reference/instagram-oembed/), [Tokenless access announcement, 15 June 2026](https://developers.facebook.com/blog/post/2026/06/15/tokenless-access-to-meta-oembed-apis/).

## Decisions still open

- **Hampshire's empty public feed.** The Engage calendar is connected. It needs events marked public before the row fills in. The intranet calendar would need an open feed.
- **Amherst's main Drupal calendar** is blocked for this client. The college would need to expose an open iCal or JSON URL. The Hub feed is the stand-in.
- **Harvard** is the Harvard College LiveWhale JSON calendar, not every Harvard school. Some location names in that feed arrive already cut off (for example "Harvard Innovation Lan"). The iCal form of the same calendar is in the config and switched off.
- **Email.** There is no confirmation email and no password reset. That needs a provider (and a decision to send mail at all).
- **Hosting.** Fly.io is configured and not deployed. It needs a Fly account, an app name if `fiveshare` is taken, and a domain if you want one other than `*.fly.dev`. More than one machine still needs Postgres or a single shared disk. The volume is one machine.
- **Extra student-org calendars** (Embark, Engage, SOCO, TerrierCentral) are in the config and switched off so the first version stays on each school's main public calendar.
- **A feed's own text wins.** If a calendar's start field and its description disagree, the structured start is what the clock shows. MIT's men's soccer listing is an example: the start field is 1:00 a.m. and the description mentions 12:30 p.m.
