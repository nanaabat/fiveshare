/**
 * December events and movies as seeded Line posts. Same shape as config/line-seed.json posts, so
 * worker/line-seed.mjs serves them with the rest. Nothing is written to D1.
 *   config/line-events.json   parties, concerts, festivals (hand-picked for the look)
 *   config/line-movies.json   wide theatrical openings and big streaming drops
 *   config/line-showtimes.json  dated snapshot of nearby showtimes (re-check before relying on them)
 */
import eventsFile from "../config/line-events.json" with { type: "json" };
import moviesFile from "../config/line-movies.json" with { type: "json" };
import showtimesFile from "../config/line-showtimes.json" with { type: "json" };
import { haversineMiles } from "./line-geo.mjs";

const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export function eventPosts(file = eventsFile) {
  if (!file || file.enabled === false) return [];
  return (file.events || []).map((e) => ({
    id: e.id, source: e.source, kind: "event", category: "brand",
    caption: e.caption, thread: e.lines, startsAt: e.startsAt, endsAt: e.endsAt,
    place: [e.event.venue, e.event.city].filter(Boolean).join(", "), city: slug(e.event.city),
    sourceUrl: e.url, image: e.image, postedAt: e.postedAt, expiresAt: e.expiresAt,
    actions: ["tapin", "together"],
    cardExtra: {
      title: e.event.name,
      event: { name: e.event.name, venue: e.event.venue, city: e.event.city, country: e.event.country, cc: e.event.cc, lat: e.event.lat, lng: e.event.lng, venueApprox: Boolean(e.event.venueApprox), startsAt: e.startsAt, endsAt: e.endsAt, dateOnly: Boolean(e.dateOnly) },
      price: e.price ? { text: e.price.text, source: e.price.source } : null,
      interests: e.interests, ageMin: e.ageMin ?? 0,
      together: { kind: "event", refId: e.id, label: "Go together" },
    },
  }));
}

export function moviePosts(file = moviesFile) {
  if (!file || file.enabled === false) return [];
  return (file.movies || []).map((m) => ({
    id: m.id, source: m.source, kind: "movie", category: "brand",
    caption: m.caption, thread: m.lines, startsAt: m.startsAt, endsAt: m.endsAt,
    place: null, city: null, sourceUrl: m.url, image: m.image, video: m.video || null, postedAt: m.postedAt || "2026-12-14T21:00:00.000Z", expiresAt: m.endsAt,
    actions: m.format === "theatrical" ? ["together"] : ["together"],
    reserveUrl: m.ticketsUrl && m.format === "theatrical" ? m.ticketsUrl : null,
    cardExtra: {
      title: m.title,
      movie: { id: m.id, slug: m.slug, title: m.title, releaseDate: m.releaseDate, format: m.format, rating: m.rating, runtimeMin: m.runtimeMin, ticketsUrl: m.ticketsUrl },
      interests: m.interests, ageMin: m.ageMin ?? 0,
      together: { kind: "movie", refId: m.id, label: m.format === "theatrical" ? "Watch together" : "Watch together" },
    },
  }));
}

export const allEventPosts = () => [...eventPosts(), ...moviePosts()];

export const movieById = (id, file = moviesFile) => (file.movies || []).find((m) => m.id === id) || null;
export const eventById = (id, file = eventsFile) => (file.events || []).find((e) => e.id === id) || null;

/**
 * Theaters near the viewer that have a showtime snapshot for this movie, with dates on or after today.
 * Shows on the release date are labelled "opening night". We do not label IMAX/XD: the snapshot doesn't say which screen a time is on.
 */
export function nearbyShowtimes(movie, geo, opts = {}) {
  const file = opts.file || showtimesFile;
  const slugKey = movie.slug || movie.id;
  const today = (opts.now ? new Date(opts.now) : new Date()).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const maxMiles = opts.maxMiles ?? 120;
  const out = [];
  for (const t of file.theaters) {
    const shows = t.shows && t.shows[slugKey];
    if (!shows) continue;
    const miles = geo ? haversineMiles(geo, t) : null;
    if (geo && (miles === null || miles > maxMiles)) continue;
    const dates = Object.keys(shows).filter((d) => d >= today).sort().map((d) => ({ date: d, label: d === movie.releaseDate ? "opening night" : null, times: shows[d] }));
    if (dates.length) out.push({ id: t.id, name: t.name, city: t.city, cc: t.cc || "US", lat: t.lat, lng: t.lng, address: t.address, url: t.url, miles: miles === null ? null : Math.round(miles), dates });
  }
  out.sort((a, b) => (a.miles ?? 1e9) - (b.miles ?? 1e9));
  return { capturedAt: file.capturedAt, note: file.note, theaters: out };
}

/** One theater showing, resolved from config (never trusted from the client): returns the ISO start and a label. */
export function resolveShowing(movie, theaterId, date, time, file = showtimesFile) {
  const t = file.theaters.find((x) => x.id === theaterId);
  const times = t && t.shows && t.shows[movie.slug || movie.id] && t.shows[movie.slug || movie.id][date];
  if (!times || !times.includes(time)) return null;
  const offset = t.utcOffset || "-05:00";
  return { theater: t, startsAt: new Date(date + "T" + time + ":00" + offset).toISOString(), opening: date === movie.releaseDate };
}
