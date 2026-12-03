import { enabledSources, schoolById, windowDays } from "@/lib/config";
import { getDb } from "@/lib/db";
import { dedupeKey } from "@/lib/text";
import { nyYmd, startOfNyDay } from "@/lib/time";
import { fetchText } from "./http";
import { icsToNormalized } from "./ics";
import { fetchLocalist } from "./localist";
import { rssToNormalized } from "./rss";
import { fetchLiveWhale } from "./livewhale";
import { fetchSmith } from "./smith";
import type { NormalizedEvent, SourceFetchResult } from "./types";

let running = false;

export function ingestInProgress(): boolean {
  return running;
}

function storeSource(events: NormalizedEvent[]): number {
  if (events.length === 0) return 0;
  const db = getDb();
  const sourceId = events[0].sourceId;
  const del = db.prepare("DELETE FROM events WHERE source_id = ?");
  const insert = db.prepare(
    `INSERT INTO events (
      school_id, source_id, source_priority, external_id, dedupe_key, title,
      start_ms, end_ms, all_day, time_zone, location, description, url, registration_url, image_url, category, updated_at
    ) VALUES (
      @schoolId, @sourceId, @sourcePriority, @externalId, @dedupeKey, @title,
      @startMs, @endMs, @allDay, @timeZone, @location, @description, @url, @registrationUrl, @imageUrl, @category, @updatedAt
    )`,
  );
  const now = Date.now();
  const seen = new Set<string>();
  const tx = db.transaction((rows: NormalizedEvent[]) => {
    del.run(sourceId);
    for (const row of rows) {
      const key = `${row.sourceId}:${row.externalId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      insert.run({
        schoolId: row.schoolId,
        sourceId: row.sourceId,
        sourcePriority: row.sourcePriority,
        externalId: row.externalId,
        dedupeKey: dedupeKey(row.schoolId, row.title, row.startMs),
        title: row.title,
        startMs: row.startMs,
        endMs: row.endMs,
        allDay: row.allDay ? 1 : 0,
        timeZone: row.timeZone,
        location: row.location,
        description: row.description,
        url: row.url,
        registrationUrl: row.registrationUrl,
        imageUrl: row.imageUrl,
        category: row.category,
        updatedAt: now,
      });
    }
  });
  tx(events);
  return seen.size;
}

async function readSource(
  source: ReturnType<typeof enabledSources>[number],
  windowStart: number,
  windowEnd: number,
): Promise<{ events: NormalizedEvent[]; skipped: number }> {
  const days = windowDays();
  const start = nyYmd(0);
  const end = nyYmd(days);
  if (source.type === "localist") {
    return fetchLocalist(source, start, days, windowStart, windowEnd);
  }
  if (source.type === "smith-html") {
    return fetchSmith(source, windowStart, windowEnd);
  }
  if (source.type === "livewhale") {
    return fetchLiveWhale(source, start, end, windowStart, windowEnd);
  }
  const url = source.url.replaceAll("{start}", start).replaceAll("{end}", end).replaceAll("{days}", String(days));
  const text = await fetchText(url, source.id === "amherst-drupal-ical" ? 20000 : 30000);
  if (source.type === "ical") return icsToNormalized(source, text, windowStart, windowEnd);
  if (source.type === "rss-microformat") return rssToNormalized(source, text, windowStart, windowEnd);
  throw new Error(`Unknown source type ${source.type}`);
}

export type IngestSummary = {
  startedAt: number;
  finishedAt: number;
  ok: boolean;
  windowDays: number;
  sources: SourceFetchResult[];
  visibleBySchool: { schoolId: string; name: string; count: number }[];
};

export async function runIngest(): Promise<IngestSummary> {
  if (running) throw new Error("An ingestion is already running.");
  running = true;
  const startedAt = Date.now();
  const db = getDb();
  const run = db.prepare("INSERT INTO ingest_runs (started_at, ok) VALUES (?, 0)").run(startedAt);
  const runId = Number(run.lastInsertRowid);
  const record = db.prepare(
    `INSERT INTO source_runs (run_id, source_id, school_id, url, ok, fetched, stored, skipped, error)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const windowStart = startOfNyDay(0);
  const days = windowDays();
  const windowEnd = startOfNyDay(days);
  const sources: SourceFetchResult[] = [];

  try {
    for (const source of enabledSources()) {
      const result: SourceFetchResult = {
        sourceId: source.id,
        schoolId: source.schoolId,
        url: source.url,
        ok: false,
        fetched: 0,
        stored: 0,
        skipped: 0,
      };
      try {
        const parsed = await readSource(source, windowStart, windowEnd);
        result.fetched = parsed.events.length;
        result.skipped = parsed.skipped;
        result.stored = storeSource(parsed.events);
        result.ok = true;
      } catch (error) {
        result.error = error instanceof Error ? error.message : String(error);
      }
      sources.push(result);
      record.run(runId, result.sourceId, result.schoolId, result.url, result.ok ? 1 : 0, result.fetched, result.stored, result.skipped, result.error ?? null);
    }

    const visibleBySchool = schoolsVisible(windowStart, windowEnd);
    const summary: IngestSummary = {
      startedAt,
      finishedAt: Date.now(),
      ok: sources.every((source) => source.ok),
      windowDays: days,
      sources,
      visibleBySchool,
    };
    db.prepare("UPDATE ingest_runs SET finished_at = ?, ok = ?, summary_json = ? WHERE id = ?").run(
      summary.finishedAt,
      summary.ok ? 1 : 0,
      JSON.stringify(summary),
      runId,
    );
    return summary;
  } finally {
    running = false;
  }
}

export function schoolsVisible(windowStart = startOfNyDay(0), windowEnd = startOfNyDay(windowDays())) {
  const rows = getDb()
    .prepare(
      `WITH ranked AS (
         SELECT school_id, id,
           ROW_NUMBER() OVER (
             PARTITION BY dedupe_key
             ORDER BY source_priority ASC, length(coalesce(description, '')) DESC, id ASC
           ) AS rn
         FROM events
         WHERE start_ms < ? AND coalesce(end_ms, start_ms) >= ?
       )
       SELECT school_id AS schoolId, COUNT(*) AS count
       FROM ranked
       WHERE rn = 1
       GROUP BY school_id`,
    )
    .all(windowEnd, windowStart) as { schoolId: string; count: number }[];
  const counts = new Map(rows.map((row) => [row.schoolId, row.count]));
  return ["amherst", "mtholyoke", "smith", "umass", "mit", "harvard", "bu", "northeastern"].map((id) => ({
    schoolId: id,
    name: schoolById(id)?.name ?? id,
    count: counts.get(id) ?? 0,
  }));
}

export function latestIngest(): IngestSummary | null {
  const row = getDb()
    .prepare("SELECT summary_json FROM ingest_runs WHERE finished_at IS NOT NULL ORDER BY id DESC LIMIT 1")
    .get() as { summary_json: string | null } | undefined;
  if (!row?.summary_json) return null;
  return JSON.parse(row.summary_json) as IngestSummary;
}
