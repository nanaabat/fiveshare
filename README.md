# Fiveshare

Fiveshare is a community calendar for college events in the Pioneer Valley and Boston. It pulls public listings from each school, and a signed-in person can filter them, save them, and RSVP.

The schools are Amherst College, Mount Holyoke, Smith, UMass Amherst, MIT, Harvard College, Boston University, and Northeastern.

Listings are copied from those calendars. Fiveshare does not invent events. An RSVP here is a note on your account. It does not register you with the school.

## What the 2020 project was

The original files, now in [`archive/prototype`](archive/prototype), are a 2019–2020 static experiment. The page was a saved Netflix browse screen with Eventbrite metadata mixed in. Every nav link pointed at Instagram. The stylesheets were copied out of browser devtools (and from Amazon and Atom) and do not form a working site. `frontend.js` was the text `ghguuh`. Campus photos in the repo root were the start of a visual collection. The intent, from the nav and the comments, was a dark, browse-style home for Five College events: home, categories, college, coming up, today, a watchlist, search, and a way to organize or create an event.

This version keeps that job — one place to see what is happening across these campuses — and replaces the mock with live calendars and accounts.

The shared visual style is in [design/README.md](design/README.md), with tokens in `design/tokens.css`, `design/tokens.json`, and `design/tokens.swift`. Fiveshare keeps its own name and wordmark.

## Stack

Next.js (App Router) and SQLite, with email and password sessions.

That is the smallest setup that can do three things at once: serve the site, keep accounts, and refresh calendars on a schedule. SQLite is a file on disk, so a laptop or a single server needs no separate database. Sessions are httpOnly cookies. Passwords are hashed. There is no email provider, so signup does not send a confirmation message.

GitHub Pages cannot run this. The site needs a Node process. If you later run more than one server, move the database to Postgres. The table shapes are ordinary SQL.

## Screenshots

Home, with live counts from the last ingest:

![Fiveshare home](docs/screenshots/home.png)

Signed-in event list. These titles come from the school feeds:

![Event list](docs/screenshots/events.png)

Boston only (MIT, Harvard College, Boston University, Northeastern):

![Boston events](docs/screenshots/events-boston.png)

An event page after RSVP. The original listing stays on the school's site:

![Event detail](docs/screenshots/event-detail.png)

Saved RSVPs:

![Saved and RSVPs](docs/screenshots/saved.png)

A phone-width Pioneer Valley list:

![Pioneer Valley on a phone](docs/screenshots/events-valley-mobile.png)

## Setup

Node 22 or newer.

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

Run on 3 December 2026. The window is 45 days. Counts below are what the site shows after duplicate titles at the same minute are collapsed. "Stored" is what that source wrote before that collapse.

| School | Visible | Sources |
| --- | ---: | --- |
| Amherst College | 50 | Hub RSS stored 51. The Drupal iCal failed. |
| Mount Holyoke | 193 | Localist stored 193. |
| Smith | 292 | College HTML stored 37. CampusGroups iCal stored 273. |
| UMass Amherst | 98 | Localist stored 98. |
| MIT | 329 | Localist stored 330. |
| Harvard College | 215 | LiveWhale stored 216. The feed is now the JSON API, so the next ingest also keeps thumbnails and ticket links. |
| Boston University | 85 | University iCal stored 85. About 1,098 older records in that file were outside the window. |
| Northeastern | 66 | Localist stored 66. |
| **Total** | **1328** | |

The only source that failed:

- **Amherst College Drupal iCal** at `https://www.amherst.edu/news/events/calendar/master?mm_calendar=ical/` returned HTTP 405. The host serves a human-check page to this client. Amherst events on the site are from The Hub RSS (`https://thehub.amherst.edu/events.rss`), which covers about the next 30 days, not the full Drupal calendar.

These feeds are recorded in the config and left off, so they are easy to turn on:

- Mount Holyoke Embark (CampusGroups) public iCal
- MIT Engage public iCal
- Harvard College SOCO public iCal
- Boston University TerrierCentral public iCal

## Accounts

Sign up asks for a display name, an email, and a password of at least 8 characters. The display name is only shown to you. Browsing, filtering, the full description, save, and RSVP require a session. The home page, including the counts and the source table, is public.

Filters: region (Pioneer Valley or Boston), school, category (whatever the feed called it), date range, and a text search.

## Deployment

This will not run on GitHub Pages. Use any host that can run Node and keep a disk, such as a small VM, Fly.io, or Railway.

```bash
cp .env.example .env
# fill SESSION_SECRET, INGEST_SECRET, and DATABASE_PATH
npm ci
npm run ingest
npm run build
npm start
```

Put the process behind HTTPS and make sure the proxy sends `x-forwarded-proto: https`, or set `COOKIE_SECURE=1`.

A Docker image is in the repo. Mount a volume on `/app/data` so the SQLite file survives restarts.

```bash
docker build -t fiveshare .
docker run --env-file .env -p 3000:3000 -v fiveshare-data:/app/data fiveshare
```

The container runs ingest, then the server. A failed source does not stop the server from booting.

Schedule an outside cron if the process is not left running:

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

Each event includes `title`, `start` and `end` as ISO-8601 with a timezone offset, `location`, `school`, `region`, `category`, `description`, `url` (the school's own page), `registrationUrl` (a ticket link from the feed, or `null`), and `imageUrl` (a photo from the feed, or `null`). Registering with the school happens at `registrationUrl` when it is set, and at `url` otherwise. A Fiveshare RSVP only marks the account.

Reads are public. CORS defaults to any origin (`CORS_ORIGINS` can narrow it). Each IP gets 120 reads and 20 auth calls a minute.

Localist calendars contribute `photo_url` and `ticket_url`. Harvard College is read from the LiveWhale JSON feed so thumbnails and ticketing links come through. The event page's main button is "Register on the school site".

## Photos

The hero image is `000.png` from the original collection, served from `public/collection/dance.png`. It is a photograph from that project. It is not a picture of a listed event. The rest of the campus photos stay in the repo root.

## Decisions still open

- **Hampshire College** was part of the original Five College idea and is not in this version. Say if it should be added, and which public calendar to use.
- **Amherst's main Drupal calendar** is blocked for this client. The college would need to expose an open iCal or JSON URL. The Hub feed is the stand-in.
- **Harvard** is the Harvard College LiveWhale JSON calendar, not every Harvard school. Some location names in that feed arrive already cut off (for example "Harvard Innovation Lan"). The iCal form of the same calendar is in the config and switched off.
- **Email.** There is no confirmation email and no password reset. That needs a provider (and a decision to send mail at all).
- **Hosting and the database file.** One Node server and SQLite are enough to start. More than one server needs Postgres, or one shared disk.
- **Extra student-org calendars** (Embark, Engage, SOCO, TerrierCentral) are in the config and switched off so the first version stays on each school's main public calendar.
- **A feed's own text wins.** If a calendar's start field and its description disagree, the structured start is what the clock shows. MIT's men's soccer listing is an example: the start field is 1:00 a.m. and the description mentions 12:30 p.m.
