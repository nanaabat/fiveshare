import { schools, type RegionId, schoolById, calendarSources, windowDays } from "./config";
import { getDb, type EventRow } from "./db";
import { startOfNyDay, parseYmd, zonedToMs, CAMPUS_ZONE } from "./time";
import { NOT_WITHDRAWN_SQL } from "@/ingest/verify";

export type EventFilters = {
  region?: string;
  school?: string;
  category?: string;
  q?: string;
  from?: string;
  to?: string;
  page?: number;
  perPage?: number;
};

const PAGE_SIZE = 24;

export function pageSize(requested?: number): number {
  if (!requested || !Number.isFinite(requested)) return PAGE_SIZE;
  return Math.min(100, Math.max(1, Math.floor(requested)));
}

function bounds(filters: EventFilters): { from: number; to: number } {
  const fallbackFrom = Date.now();
  const fallbackTo = startOfNyDay(windowDays());
  const fromParts = filters.from ? parseYmd(filters.from) : null;
  const toParts = filters.to ? parseYmd(filters.to) : null;
  const from = fromParts ? zonedToMs(fromParts.year, fromParts.month, fromParts.day, 0, 0, CAMPUS_ZONE) : fallbackFrom;
  const to = toParts
    ? zonedToMs(toParts.year, toParts.month, toParts.day, 0, 0, CAMPUS_ZONE) + 24 * 60 * 60 * 1000
    : fallbackTo;
  return { from, to: to > from ? to : from + 24 * 60 * 60 * 1000 };
}

function schoolIds(filters: EventFilters): string[] | null {
  if (filters.school && schoolById(filters.school)) return [filters.school];
  if (filters.region === "pioneer-valley" || filters.region === "boston") {
    return schools.filter((school) => school.region === (filters.region as RegionId)).map((school) => school.id);
  }
  return null;
}

export function listEvents(filters: EventFilters, userId?: number, hardLimit?: number): { events: EventRow[]; total: number; page: number; pages: number } {
  const { from, to } = bounds(filters);
  const ids = schoolIds(filters);
  const where = ["rn = 1", "start_ms < @to", "coalesce(end_ms, start_ms) >= @from", NOT_WITHDRAWN_SQL];
  const params: Record<string, string | number> = { from, to };
  if (ids) {
    where.push(`school_id IN (${ids.map((_, index) => `@school${index}`).join(", ")})`);
    ids.forEach((id, index) => {
      params[`school${index}`] = id;
    });
  }
  if (filters.category) {
    where.push("category = @category");
    params.category = filters.category;
  }
  if (filters.q && filters.q.trim()) {
    where.push("(title LIKE @q OR ifnull(location, '') LIKE @q OR ifnull(description, '') LIKE @q)");
    params.q = `%${filters.q.trim().replace(/[%_]/g, " ").slice(0, 80)}%`;
  }
  const page = hardLimit ? 1 : Math.max(1, filters.page || 1);
  const limit = hardLimit ? Math.min(2000, Math.max(1, hardLimit)) : pageSize(filters.perPage);
  const sql = `
    WITH ranked AS (
      SELECT events.*,
        ROW_NUMBER() OVER (
          PARTITION BY dedupe_key
          ORDER BY source_priority ASC, length(coalesce(description, '')) DESC, id ASC
        ) AS rn
      FROM events
    )
    SELECT * FROM ranked
    WHERE ${where.join(" AND ")}
    ORDER BY start_ms ASC, title ASC
  `;
  const db = getDb();
  const total = (db.prepare(`SELECT COUNT(*) AS n FROM (${sql})`).get(params) as { n: number }).n;
  const rows = db
    .prepare(`${sql} LIMIT @limit OFFSET @offset`)
    .all({ ...params, limit, offset: (page - 1) * limit }) as EventRow[];
  if (userId && rows.length) {
    const saved = new Set(
      (db
        .prepare(`SELECT event_id FROM saves WHERE user_id = ? AND event_id IN (${rows.map(() => "?").join(",")})`)
        .all(userId, ...rows.map((row) => row.id)) as { event_id: number }[]).map((row) => row.event_id),
    );
    const going = new Set(
      (db
        .prepare(`SELECT event_id FROM rsvps WHERE user_id = ? AND event_id IN (${rows.map(() => "?").join(",")})`)
        .all(userId, ...rows.map((row) => row.id)) as { event_id: number }[]).map((row) => row.event_id),
    );
    for (const row of rows) {
      (row as EventRow & { saved?: boolean; going?: boolean }).saved = saved.has(row.id);
      (row as EventRow & { saved?: boolean; going?: boolean }).going = going.has(row.id);
    }
  }
  return { events: rows, total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

export function getEvent(id: number): EventRow | undefined {
  return getDb().prepare("SELECT * FROM events WHERE id = ?").get(id) as EventRow | undefined;
}

export function interestFor(userId: number, eventId: number): { saved: boolean; going: boolean } {
  const db = getDb();
  const saved = db.prepare("SELECT 1 FROM saves WHERE user_id = ? AND event_id = ?").get(userId, eventId);
  const going = db.prepare("SELECT 1 FROM rsvps WHERE user_id = ? AND event_id = ?").get(userId, eventId);
  return { saved: Boolean(saved), going: Boolean(going) };
}

export function categories(): string[] {
  const rows = getDb()
    .prepare("SELECT DISTINCT category FROM events WHERE category IS NOT NULL AND category != '' ORDER BY category")
    .all() as { category: string }[];
  return rows.map((row) => row.category);
}

export function savedEvents(userId: number): EventRow[] {
  return getDb()
    .prepare(
      `SELECT events.* FROM saves
       JOIN events ON events.id = saves.event_id
       WHERE saves.user_id = ?
       ORDER BY events.start_ms ASC`,
    )
    .all(userId) as EventRow[];
}

export function rsvpEvents(userId: number): EventRow[] {
  return getDb()
    .prepare(
      `SELECT events.* FROM rsvps
       JOIN events ON events.id = rsvps.event_id
       WHERE rsvps.user_id = ?
       ORDER BY events.start_ms ASC`,
    )
    .all(userId) as EventRow[];
}

export function sourceLabel(sourceId: string): string {
  return calendarSources.find((source) => source.id === sourceId)?.label ?? sourceId;
}

export function setInterest(userId: number, eventId: number, kind: "save" | "rsvp", on: boolean): void {
  const db = getDb();
  const table = kind === "save" ? "saves" : "rsvps";
  if (on) {
    db.prepare(`INSERT OR IGNORE INTO ${table} (user_id, event_id, created_at) VALUES (?, ?, ?)`).run(userId, eventId, Date.now());
  } else {
    db.prepare(`DELETE FROM ${table} WHERE user_id = ? AND event_id = ?`).run(userId, eventId);
  }
}
