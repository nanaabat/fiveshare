import { schools, type RegionId } from "./config";
import { getDb, type EventRow } from "./db";
import { channelOf, EVENT_TYPES, eventTypeId, type Poster } from "./poster";
import { present } from "./present";
import { startOfNyDay } from "./time";
import { NOT_WITHDRAWN_SQL } from "@/ingest/verify";
import { windowDays } from "./config";

const ORDER: Record<RegionId, string[]> = {
  "pioneer-valley": ["mtholyoke", "amherst", "smith", "hampshire", "umass"],
  boston: ["mit", "harvard", "bu", "northeastern"],
};

function diverse(list: Poster[], count: number): Poster[] {
  const buckets = new Map<string, Poster[]>();
  for (const event of list) {
    const bucket = buckets.get(event.schoolId) ?? [];
    bucket.push(event);
    buckets.set(event.schoolId, bucket);
  }
  const chosen: Poster[] = [];
  const keys = [...buckets.keys()];
  while (chosen.length < count) {
    let added = false;
    for (const key of keys) {
      const next = buckets.get(key)?.shift();
      if (!next) continue;
      chosen.push(next);
      added = true;
      if (chosen.length >= count) break;
    }
    if (!added) break;
  }
  return chosen;
}

function withFlags(rows: EventRow[], userId?: number): Poster[] {
  if (userId && rows.length) {
    const db = getDb();
    const ids = rows.map((row) => row.id);
    const marks = (table: "saves" | "rsvps") =>
      new Set(
        (db.prepare(`SELECT event_id FROM ${table} WHERE user_id = ? AND event_id IN (${ids.map(() => "?").join(",")})`).all(userId, ...ids) as { event_id: number }[]).map(
          (row) => row.event_id,
        ),
      );
    const saved = marks("saves");
    const going = marks("rsvps");
    return rows.map((row) => present({ ...row, saved: saved.has(row.id), going: going.has(row.id) }));
  }
  return rows.map((row) => present(row));
}

export type HomeModel = {
  region: RegionId;
  hero: Poster[];
  forYou: Poster[];
  schools: { id: string; name: string; events: Poster[] }[];
  popular: Poster[];
  types: { id: string; label: string; count: number; imageUrl: string | null; sampleTitle: string | null }[];
  online: Poster[];
  webinars: Poster[];
  streams: Poster[];
  trending: Poster | null;
  trendingStrip: Poster[];
  mosaic: Poster[];
  total: number;
};

export function buildHome(region: RegionId, userId?: number): HomeModel {
  const ids = schools.filter((school) => school.region === region).map((school) => school.id);
  const from = Date.now();
  const to = startOfNyDay(windowDays());
  const rows = getDb()
    .prepare(
      `WITH ranked AS (
         SELECT events.*,
           ROW_NUMBER() OVER (
             PARTITION BY dedupe_key
             ORDER BY source_priority ASC, length(coalesce(description, '')) DESC, id ASC
           ) AS rn
         FROM events
         WHERE school_id IN (${ids.map(() => "?").join(",")})
       )
       SELECT * FROM ranked
       WHERE rn = 1 AND start_ms < ? AND coalesce(end_ms, start_ms) >= ? AND ${NOT_WITHDRAWN_SQL}
       ORDER BY start_ms ASC, title ASC`,
    )
    .all(...ids, to, from) as EventRow[];
  const all = withFlags(rows, userId);
  const week = all.filter((event) => event.startMs < startOfNyDay(7));
  const soon = week.length >= 4 ? week : all.filter((event) => event.startMs < startOfNyDay(21));
  const heroPool = [...soon].sort(
    (a, b) => Number(Boolean(b.videoUrl)) - Number(Boolean(a.videoUrl)) || Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)) || a.startMs - b.startMs,
  );
  const hero = heroPool.filter((event) => event.imageUrl || event.videoUrl).slice(0, 6);
  const heroIds = new Set(hero.map((event) => event.id));
  const pictured = all.filter((event) => event.imageUrl);
  let forYou = diverse(pictured.filter((event) => !heroIds.has(event.id)), 16);
  if (forYou.length < 10) {
    const filler = diverse(all.filter((event) => !forYou.some((item) => item.id === event.id)), 12);
    forYou = [...forYou, ...filler].slice(0, 14);
  }
  const schoolRows = ORDER[region].map((id) => {
    const school = schools.find((item) => item.id === id);
    const events = all
      .filter((event) => event.schoolId === id)
      .sort((a, b) => Number(Boolean(b.imageUrl)) - Number(Boolean(a.imageUrl)) || a.startMs - b.startMs)
      .slice(0, 16);
    return { id, name: school?.name ?? id, events };
  });
  const withTickets = all.filter((event) => event.registrationUrl);
  const popular = diverse((withTickets.length >= 6 ? withTickets : pictured).slice().sort((a, b) => a.startMs - b.startMs), 12);
  const types = EVENT_TYPES.map((type) => {
    const matched = all.filter((event) => eventTypeId(event) === type.id);
    const sample = matched.find((event) => event.imageUrl) ?? null;
    return { id: type.id, label: type.label, count: matched.length, imageUrl: sample?.imageUrl ?? null, sampleTitle: sample?.title ?? matched[0]?.title ?? null };
  });
  const webinars = all.filter((event) => channelOf(event) === "webinar").slice(0, 16);
  const streams = all.filter((event) => channelOf(event) === "stream").slice(0, 16);
  const online = all.filter((event) => channelOf(event) === "online").slice(0, 16);
  const trending =
    pictured
      .filter((event) => !heroIds.has(event.id) && event.startMs < startOfNyDay(14))
      .sort((a, b) => (b.description?.length ?? 0) - (a.description?.length ?? 0))[0] ??
    pictured.find((event) => !heroIds.has(event.id)) ??
    null;
  const trendingStrip = diverse(
    pictured.filter((event) => event.id !== trending?.id),
    14,
  );
  const mosaic = diverse(pictured, 8);
  return {
    region,
    hero,
    forYou,
    schools: schoolRows,
    popular,
    types,
    online,
    webinars,
    streams,
    trending,
    trendingStrip,
    mosaic,
    total: all.length,
  };
}
