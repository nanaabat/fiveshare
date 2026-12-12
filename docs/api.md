# Fiveshare API v1

Public read API for campus events, plus bearer-token accounts. Visuad and any other client can call it. The same email and password work on the website and on this API.

Base URL: `https://<host>/api/v1`

No events in this API are written by Fiveshare. They are copied from each school's public calendar.

## Conventions

- JSON, UTF-8.
- Times are ISO-8601 with a numeric offset, in the event's zone (usually `America/New_York`). Example: `2026-12-10T15:00:00-05:00`.
- `from` and `to` filters are calendar dates `YYYY-MM-DD`, interpreted in `America/New_York`. `to` is inclusive. If you omit `from`, the list starts at the beginning of today. If you omit `to`, it runs `INGEST_WINDOW_DAYS` ahead (45 by default).
- Pagination is 1-based. `perPage` defaults to 24 and cannot exceed 100. `per_page` is accepted as an alias.
- Errors are `{ "error": "message" }` with an HTTP status.
- `imageUrl` is the largest usable photo from the school's feed, or a photo found on that event's own page when the feed has none. It is `null` when neither has a usable photo. Fiveshare does not substitute a stock image. Low-resolution thumbs, logos, and placeholders are dropped.
- `url` is the school's own event page.
- `registrationUrl` is a separate ticket or registration link when the feed has one, otherwise `null`. Register with the school at `registrationUrl` if it is set, and at `url` if it is not. A Fiveshare RSVP does not register you.

## CORS and rate limits

`Access-Control-Allow-Origin` is `*` unless `CORS_ORIGINS` is a comma-separated list of origins. Allowed methods are `GET`, `POST`, `DELETE`, and `OPTIONS`. Allowed headers are `Authorization` and `Content-Type`.

Native apps do not need CORS. Browsers do.

Each IP address may make 120 read requests and 20 auth requests per minute. Over the limit, the response is `429` with `Retry-After` seconds. Set `FIVESHARE_RATE_LIMIT=0` only in local tests.

## GET /events

Query: `school`, `region` (`pioneer-valley` or `boston`), `category`, `from`, `to`, `q`, `page`, `perPage`.

`q` matches the title, location, or description.

```json
{
  "events": [
    {
      "id": 42,
      "title": "Winter Week",
      "start": "2026-12-03T09:00:00-05:00",
      "end": "2026-12-03T17:00:00-05:00",
      "allDay": false,
      "timeZone": "America/New_York",
      "location": "Morrill Science Center II",
      "school": {
        "id": "umass",
        "name": "UMass Amherst",
        "short": "UMass",
        "region": "pioneer-valley",
        "regionName": "Pioneer Valley",
        "town": "Amherst, MA"
      },
      "region": "pioneer-valley",
      "category": "Exhibit",
      "description": "Text copied from the school calendar.",
      "url": "https://events.umass.edu/event/winter-week",
      "registrationUrl": null,
      "imageUrl": "https://localist-images.azureedge.net/photos/…/huge/….jpg"
    }
  ],
  "page": 1,
  "perPage": 24,
  "total": 98,
  "pages": 5
}
```

If the request has `Authorization: Bearer <token>`, each event also includes `saved` and `rsvp` booleans. Without a token those fields are omitted.

Unknown `school` or `region` is `400`.

## GET /events/:id

One event, same shape. `404` when the id is unknown.

## GET /schools

```json
{
  "regions": [
    { "id": "pioneer-valley", "name": "Pioneer Valley", "blurb": "…" },
    { "id": "boston", "name": "Boston", "blurb": "…" }
  ],
  "schools": [
    { "id": "amherst", "name": "Amherst College", "short": "Amherst", "region": "pioneer-valley", "town": "Amherst, MA" }
  ]
}
```

This list is the configured schools, not a guess from event text.

## GET /categories

```json
{ "categories": ["Athletics", "Exhibit", "Lecture"] }
```

These are the category labels currently stored from the feeds. An event with no category is `null` on the event and is absent from this list.

## POST /auth/signup

```json
{ "email": "person@example.com", "password": "at least 8 characters", "displayName": "What we call you" }
```

`201`:

```json
{
  "token": "<64 hex characters>",
  "tokenType": "Bearer",
  "expiresAt": "2027-01-02T14:00:00-05:00",
  "user": { "id": 1, "email": "person@example.com", "displayName": "What we call you" }
}
```

`409` if the email is already registered. The token lasts 30 days. Send it as `Authorization: Bearer <token>`. This is the same account as the website.

## POST /auth/login

```json
{ "email": "person@example.com", "password": "…" }
```

`200` with the same body as signup. `401` if the email and password do not match.

## GET /auth/me

Requires a bearer token. Returns `{ "id", "email", "displayName" }`. `401` without a valid token.

## POST /events/:id/save and DELETE /events/:id/save

Requires a bearer token. Marks or clears the event on the account. `200` returns the event with `saved` and `rsvp`. `404` if the event does not exist. `401` without a token.

## POST /events/:id/rsvp and DELETE /events/:id/rsvp

Requires a bearer token. This records that the person plans to go. It does **not** register them with the school.

`200` returns the event plus:

- `registerUrl`: `registrationUrl` if the feed had a ticket link, otherwise `url` (the school's event page).
- `note`: a reminder that school registration happens at `registerUrl`.

## GET /me/saved and GET /me/rsvps

Requires a bearer token. `{ "events": [ … ] }` for that account. RSVP rows include `registerUrl`.

## Where images and registration links come from

| School feed | Image | Registration link |
| --- | --- | --- |
| Localist (UMass, Mount Holyoke, MIT, Northeastern) | `photo_url`, or `null` | `ticket_url`, or `null` |
| Harvard College LiveWhale JSON | `thumbnail`, or `null` | `custom_ticketing_url`, or `null` |
| Amherst Hub RSS | `enclosure` when it is an image, or `null` | `null` (use `url`) |
| Smith HTML and iCal feeds | a content image when the page has one, otherwise `null` | `null` (use `url`) |

`url` is always the school's listing, so a null `registrationUrl` still has a place to register.
