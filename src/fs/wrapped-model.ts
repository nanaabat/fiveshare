/**
 * five Wrapped: turns the GET /api/wrapped payload (the signed-in user's own aggregates) into story slides.
 * Pure data, no DOM, so it is unit tested. A slide whose data is empty is never produced.
 * The drawing lives in wrapped-draw.ts (1080x1920 canvas, shared with the share sheet); the viewer in wrapped.tsx shows those same PNGs.
 */

/** Response of GET /api/wrapped (worker/wrapped.mjs). */
export type WrappedApi = {
  year: number; generatedAt: string; hasData: boolean;
  user: { name: string; username: string | null; avatarUrl: string | null; joinedAt: string | null };
  lines: { count: number; photos: number; loves: number; perMonth: number[] };
  topLine: { id: string; body: string; imageUrl: string | null; seals: number; loves: number; createdAt: string } | null;
  seals: { given: number; received: number };
  people: { name: string; username: string | null; avatarUrl: string | null; given: number; received: number; total: number }[];
  chains: { joined: number; shared: number; direct: number; biggestPeople: number };
  tapIns: { count: number; events: { id: string; title: string | null; startIso: string | null; place: string | null; at: string }[] };
  spots: { name: string; kind: string | null; count: number }[];
  followers: { gained: number; total: number };
  rhythm: { total: number; byMonth: number[]; byWeekday: number[]; byHour: number[]; topMonth: number | null; topWeekday: number | null; topHour: number | null; busiestDay: { date: string; count: number } | null };
};

/** What the app already knows about an event (from the feed), looked up by event id. */
export type EventInfo = { title: string; imageUrl: string | null; venue: string | null; startMs: number | null };

export type Theme = { bg: string; ink: string; sub: string; accent: string; shape: string };
export const C = { orange: "#FF5A00", ink: "#161616", blue: "#2D3CFF", lemon: "#FFD43B", pink: "#FF9ECD", green: "#1FD98F", purple: "#7A3CFF", cream: "#FFF1DC", white: "#FFFFFF" };
export const THEMES = {
  intro: { bg: C.orange, ink: C.ink, sub: C.white, accent: C.white, shape: "#E04E00" },
  lines: { bg: C.blue, ink: C.white, sub: "#C9CEFF", accent: C.lemon, shape: "#1F2BD6" },
  topline: { bg: C.lemon, ink: C.ink, sub: "#6B5A10", accent: C.orange, shape: "#F2C41F" },
  seals: { bg: C.pink, ink: C.ink, sub: "#7A3556", accent: C.white, shape: "#FF86BD" },
  chains: { bg: C.green, ink: C.ink, sub: "#0B6B49", accent: C.white, shape: "#12C07C" },
  tapins: { bg: C.ink, ink: C.white, sub: "#B9B9B4", accent: C.orange, shape: "#2A2A2A" },
  spots: { bg: C.purple, ink: C.white, sub: "#D5C3FF", accent: C.lemon, shape: "#6528E0" },
  rhythm: { bg: C.cream, ink: C.ink, sub: "#8A6E4B", accent: C.orange, shape: "#F5DFC0" },
  people: { bg: C.blue, ink: C.white, sub: "#C9CEFF", accent: C.pink, shape: "#1F2BD6" },
  followers: { bg: C.lemon, ink: C.ink, sub: "#6B5A10", accent: C.blue, shape: "#F2C41F" },
  summary: { bg: C.orange, ink: C.ink, sub: C.white, accent: C.white, shape: "#E04E00" },
} satisfies Record<string, Theme>;

export type SlideBody =
  | { kind: "intro"; year: number; name: string; handle: string | null; avatarUrl: string | null }
  | { kind: "lines"; count: number; photos: number; loves: number; pace: string | null }
  | { kind: "topline"; body: string; imageUrl: string | null; seals: number; loves: number; name: string; handle: string | null; avatarUrl: string | null }
  | { kind: "seals"; given: number; received: number }
  | { kind: "chains"; joined: number; biggest: number }
  | { kind: "tapins"; count: number; past: number; tiles: { title: string; imageUrl: string | null }[] }
  | { kind: "spots"; items: { name: string; n: number }[] }
  | { kind: "rhythm"; month: string; months: number[]; topIdx: number; weekday: string | null; hour: string | null; busiest: string | null }
  | { kind: "people"; items: { name: string; handle: string | null; avatarUrl: string | null; n: number }[] }
  | { kind: "followers"; gained: number; total: number }
  | { kind: "summary"; year: number; spots: string[]; people: string[]; stats: { label: string; n: number }[] };
export type Slide = SlideBody & { id: string; theme: Theme; year: number };
export type SlideKind = SlideBody["kind"];

export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
export const hourLabel = (h: number) => (h === 0 ? "12 AM" : h < 12 ? h + " AM" : h === 12 ? "12 PM" : h - 12 + " PM");
export const dayLabel = (iso: string) => { const [, m, d] = iso.split("-").map(Number); return MONTHS[m - 1].slice(0, 3) + " " + d; };
export const plural = (n: number, one: string, many = one + "s") => (n === 1 ? one : many);

/**
 * The release gate: Wrapped is hidden everywhere (Mine card, Line banner, the ?wrapped= deep link, openWrapped) until
 * 30 Dec 2026 00:00 in the person's own time, and again from 1 Feb 2027 (it runs through 31 Jan). The server is stricter-looser on purpose:
 * /api/wrapped opens at 2026-12-29T00:00Z so the earliest time zones are covered (worker/wrapped.mjs wrappedOpen).
 */
export const WRAPPED_OPENS_LOCAL = [2026, 11, 30] as const; // year, month (0-based), day
export const WRAPPED_CLOSES_LOCAL = [2027, 1, 1] as const;
export function wrappedAvailable(now: Date = new Date()): boolean {
  const t = now.getTime();
  return t >= new Date(...WRAPPED_OPENS_LOCAL).getTime() && t < new Date(...WRAPPED_CLOSES_LOCAL).getTime();
}
/** Inside the window: December shows this year's Wrapped, January last year's. Outside it: null. */
export function wrappedSeason(now: Date = new Date()): number | null {
  if (!wrappedAvailable(now)) return null;
  return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
}

/** Image URLs a slide draws, in the order wrapped-draw.ts reads them (extra[i]). */
export function slideImageUrls(s: Slide): (string | null)[] {
  switch (s.kind) {
    case "intro": return [s.avatarUrl];
    case "topline": return [s.avatarUrl, s.imageUrl];
    case "tapins": return s.tiles.map((t) => t.imageUrl);
    case "people": return s.items.map((p) => p.avatarUrl);
    default: return [];
  }
}

export function buildSlides(d: WrappedApi, resolve: (id: string) => EventInfo | null = () => null, now: number = Date.now()): Slide[] {
  if (!d.hasData) return [];
  const year = d.year, out: Slide[] = [];
  const add = <K extends SlideKind>(body: Extract<SlideBody, { kind: K }>) => out.push({ ...body, id: body.kind, theme: THEMES[body.kind], year } as Slide);
  add({ kind: "intro", year, name: d.user.name, handle: d.user.username, avatarUrl: d.user.avatarUrl });

  if (d.lines.count > 0) {
    const start = Math.max(Date.UTC(year, 0, 1), d.user.joinedAt ? Date.parse(d.user.joinedAt) || 0 : 0), end = Math.min(now, Date.UTC(year + 1, 0, 1));
    const days = Math.max(1, Math.round((end - start) / 864e5));
    const every = d.lines.count >= 2 ? Math.round(days / d.lines.count) : 0;
    add({ kind: "lines", count: d.lines.count, photos: d.lines.photos, loves: d.lines.loves, pace: every <= 0 ? null : every <= 1 ? "that is about one a day" : "a new line every " + every + " days" });
  }
  if (d.topLine) add({ kind: "topline", body: d.topLine.body, imageUrl: d.topLine.imageUrl, seals: d.topLine.seals, loves: d.topLine.loves, name: d.user.name, handle: d.user.username, avatarUrl: d.user.avatarUrl });
  if (d.seals.given + d.seals.received > 0) add({ kind: "seals", given: d.seals.given, received: d.seals.received });
  if (d.chains.joined > 0) add({ kind: "chains", joined: d.chains.joined, biggest: d.chains.biggestPeople });

  // tap ins: titles / photos / start times come from the feed when the app has the event, else from what the API logged
  const evs = d.tapIns.events.map((e) => {
    const k = resolve(e.id);
    return { title: k?.title || e.title || null, imageUrl: k?.imageUrl ?? null, venue: (k?.venue || e.place || "").trim() || null, startMs: k?.startMs ?? (e.startIso ? Date.parse(e.startIso) : null) };
  });
  if (d.tapIns.count > 0) {
    const past = evs.filter((e) => e.startMs != null && !Number.isNaN(e.startMs) && e.startMs < now).length;
    const titled = evs.filter((e) => e.title);
    const tiles = [...titled.filter((e) => e.imageUrl), ...titled.filter((e) => !e.imageUrl)].slice(0, 4).map((e) => ({ title: e.title!, imageUrl: e.imageUrl }));
    add({ kind: "tapins", count: d.tapIns.count, past, tiles });
  }

  // spots: places you added to your plans + the venues of events you tapped in to
  const spotMap = new Map<string, { name: string; n: number }>();
  const bump = (name: string, n: number) => { const k = name.trim().toLowerCase(); if (!k) return; const cur = spotMap.get(k); if (cur) cur.n += n; else spotMap.set(k, { name: name.trim(), n }); };
  for (const s of d.spots) bump(s.name, s.count);
  for (const e of evs) if (e.venue) bump(e.venue.split(",")[0], 1);
  const spots = [...spotMap.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, 5);
  if (spots.length) add({ kind: "spots", items: spots });

  const r = d.rhythm;
  if (r.total >= 3 && r.topMonth != null) add({ kind: "rhythm", month: MONTHS[r.topMonth], months: r.byMonth, topIdx: r.topMonth, weekday: r.topWeekday != null ? WEEKDAYS[r.topWeekday] : null, hour: r.topHour != null ? hourLabel(r.topHour) : null, busiest: r.busiestDay && r.busiestDay.count >= 2 ? dayLabel(r.busiestDay.date) + " · " + r.busiestDay.count + " things" : null });
  if (d.people.length) add({ kind: "people", items: d.people.slice(0, 5).map((p) => ({ name: p.name, handle: p.username, avatarUrl: p.avatarUrl, n: p.total })) });
  if (d.followers.gained > 0) add({ kind: "followers", gained: d.followers.gained, total: d.followers.total });

  if (out.length >= 3) {
    const stats = [["lines", d.lines.count], ["seals given", d.seals.given], ["seals received", d.seals.received], ["chains", d.chains.joined], ["tap ins", d.tapIns.count], ["new followers", d.followers.gained]] as const;
    add({ kind: "summary", year, spots: spots.map((s) => s.name), people: d.people.slice(0, 5).map((p) => (p.username ? "@" + p.username : p.name)), stats: stats.filter(([, n]) => n > 0).slice(0, 6).map(([label, n]) => ({ label, n })) });
  }
  return out;
}

