import fs from "node:fs";
import path from "node:path";
import { calendarSources, enabledSources, schoolById, type CalendarSource } from "@/lib/config";
import { getDb, type EventRow } from "@/lib/db";
import { normalizeTitle, stripTags } from "@/lib/text";
import { CAMPUS_ZONE } from "@/lib/time";
import { fetchText } from "./http";
import type { NormalizedEvent } from "./types";

/** School sites, athletics hosts, and the hosted calendars those schools run (CampusGroups, Engage, Presence, Localist, 25Live). */
const SCHOOL_SLUG: Record<string, string> = {
  amherst: "amherst",
  mtholyoke: "mtholyoke",
  smith: "smith",
  hampshire: "hampshire",
  umass: "umass",
  mit: "mit",
  harvard: "harvard",
  bu: "bu",
  northeastern: "northeastern",
};

const OFFICIAL_HOST: Record<string, RegExp> = {
  amherst: /(^|\.)(amherst\.edu|amherstathletics\.com)$/i,
  mtholyoke: /(^|\.)(mtholyoke\.edu)$/i,
  smith: /(^|\.)(smith\.edu|smithpioneers\.com|gosmithbears\.com)$/i,
  hampshire: /(^|\.)(hampshire\.edu|hampshireathletics\.com)$/i,
  umass: /(^|\.)(umass\.edu|umassathletics\.com)$/i,
  mit: /(^|\.)(mit\.edu|mitathletics\.com)$/i,
  harvard: /(^|\.)(harvard\.edu|gocrimson\.com)$/i,
  bu: /(^|\.)(bu\.edu|goterriers\.com)$/i,
  northeastern: /(^|\.)(northeastern\.edu|nuhuskies\.com)$/i,
};

const HOSTED_PLATFORM = /(^|\.)(campusgroups\.com|campuslabs\.com|presence\.io|localist\.com|collegenet\.com)$/i;

const SCRAPED_TYPES = new Set<CalendarSource["type"]>(["smith-html"]);
const WITHDRAWN = /\b(cancel+ed|postponed)\b/i;

export const NOT_WITHDRAWN_SQL =
  "title NOT LIKE '%canceled%' AND title NOT LIKE '%cancelled%' AND title NOT LIKE '%postponed%' AND ifnull(description,'') NOT LIKE '%canceled%' AND ifnull(description,'') NOT LIKE '%cancelled%' AND ifnull(description,'') NOT LIKE '%postponed%'";

export type DropReason = "past" | "canceled" | "unofficial" | "duplicate" | "unconfirmed" | "out_of_window";

export type DropCounts = Record<DropReason, number>;

export type SchoolVerification = {
  schoolId: string;
  name: string;
  fetched: number;
  verified: number;
  dropped: DropCounts;
  sourceBroken: boolean;
};

export type VerificationReport = {
  updatedAt: string;
  updatedAtMs: number;
  schools: SchoolVerification[];
};

export function emptyDrops(): DropCounts {
  return { past: 0, canceled: 0, unofficial: 0, duplicate: 0, unconfirmed: 0, out_of_window: 0 };
}

export function hostOf(value: string): string | null {
  try {
    return new URL(value).hostname.replace(/\.$/, "");
  } catch {
    return null;
  }
}

export function isOfficialHost(schoolId: string, value: string): boolean {
  const host = hostOf(value);
  const rule = OFFICIAL_HOST[schoolId];
  if (!host || !rule) return false;
  if (rule.test(host)) return true;
  if (!HOSTED_PLATFORM.test(host)) return false;
  const slug = SCHOOL_SLUG[schoolId];
  if (!slug) return false;
  const hay = `${host}${value}`.toLowerCase();
  return hay.includes(slug);
}

export function isOfficialSource(source: { schoolId: string; url: string }): boolean {
  return isOfficialHost(source.schoolId, source.url);
}

export function isScrapedSource(sourceId: string): boolean {
  const source = calendarSources.find((item) => item.id === sourceId);
  return Boolean(source && SCRAPED_TYPES.has(source.type));
}

/** Public calendar page for the "View on <school> calendar" link. */
export function calendarHome(source: { url: string }): string {
  try {
    const url = new URL(source.url.replace(/\{[^}]+\}/g, "1"));
    const pathName = url.pathname;
    if (/\/api\/|\.ics$|ical/i.test(pathName)) return `${url.origin}/`;
    return `${url.origin}${pathName}`;
  } catch {
    return source.url;
  }
}

export function chooseSourceUrl(schoolId: string, eventUrl: string, source: { url: string }): string {
  if (isOfficialHost(schoolId, eventUrl)) return eventUrl;
  return calendarHome(source);
}

export function isWithdrawn(title: string, description: string | null | undefined, status: string | null | undefined): boolean {
  if (status && WITHDRAWN.test(status)) return true;
  if (WITHDRAWN.test(title)) return true;
  return Boolean(description && WITHDRAWN.test(description));
}

/** True when the event has not ended. A listing with no end is current until its start time passes. */
export function isStillOn(startMs: number, endMs: number | null | undefined, now = Date.now()): boolean {
  return (endMs ?? startMs) >= now;
}

export function dropReason(
  event: { title: string; description?: string | null; status?: string | null; startMs: number; endMs?: number | null },
  official: boolean,
  now = Date.now(),
): DropReason | null {
  if (!official) return "unofficial";
  if (isWithdrawn(event.title, event.description, event.status)) return "canceled";
  if (!isStillOn(event.startMs, event.endMs, now)) return "past";
  return null;
}

export function reportPath(): string {
  return path.join(process.cwd(), "data/verification-report.json");
}

export function sourcesPath(): string {
  return path.join(process.cwd(), "data/ingest-sources.json");
}

export type SourceTally = {
  sourceId: string;
  schoolId: string;
  ok: boolean;
  fetched: number;
  dropped: DropCounts;
};

function bump(counts: DropCounts, reason: DropReason, amount = 1) {
  counts[reason] += amount;
}

export function keepIncoming(events: NormalizedEvent[], source: CalendarSource, now = Date.now()): { kept: NormalizedEvent[]; dropped: DropCounts } {
  const dropped = emptyDrops();
  const official = isOfficialSource(source);
  const kept: NormalizedEvent[] = [];
  for (const event of events) {
    const reason = dropReason(event, official, now);
    if (reason) {
      bump(dropped, reason);
      continue;
    }
    kept.push({ ...event, sourceUrl: chooseSourceUrl(event.schoolId, event.url, source) });
  }
  return { kept, dropped };
}

type CountRow = { school_id: string; total: number; published: number };

function publishedSql(): string {
  return `WITH ranked AS (
    SELECT school_id, dedupe_key,
      ROW_NUMBER() OVER (
        PARTITION BY dedupe_key
        ORDER BY source_priority ASC, length(coalesce(description, '')) DESC, id ASC
      ) AS rn
    FROM events
    WHERE coalesce(end_ms, start_ms) >= ? AND ${NOT_WITHDRAWN_SQL}
  )
  SELECT school_id,
    SUM(CASE WHEN rn = 1 THEN 1 ELSE 0 END) AS published,
    COUNT(*) AS total
  FROM ranked
  GROUP BY school_id`;
}

export function writeVerificationReport(tallies: SourceTally[], extra?: { schoolId: string; reason: DropReason; count: number }[]): VerificationReport {
  const db = getDb();
  const now = Date.now();
  const rows = db.prepare(publishedSql()).all(now) as CountRow[];
  const published = new Map(rows.map((row) => [row.school_id, row]));
  const bySchool = new Map<string, { fetched: number; dropped: DropCounts; failed: number; enabled: number }>();
  for (const school of enabledSources().map((source) => source.schoolId)) {
    if (!bySchool.has(school)) bySchool.set(school, { fetched: 0, dropped: emptyDrops(), failed: 0, enabled: 0 });
  }
  for (const source of enabledSources()) {
    const bucket = bySchool.get(source.schoolId) ?? { fetched: 0, dropped: emptyDrops(), failed: 0, enabled: 0 };
    bucket.enabled += 1;
    bySchool.set(source.schoolId, bucket);
  }
  for (const tally of tallies) {
    const bucket = bySchool.get(tally.schoolId) ?? { fetched: 0, dropped: emptyDrops(), failed: 0, enabled: 0 };
    bucket.fetched += tally.fetched;
    if (!tally.ok) bucket.failed += 1;
    for (const reason of Object.keys(tally.dropped) as DropReason[]) bucket.dropped[reason] += tally.dropped[reason];
    bySchool.set(tally.schoolId, bucket);
  }
  for (const item of extra ?? []) {
    const bucket = bySchool.get(item.schoolId) ?? { fetched: 0, dropped: emptyDrops(), failed: 0, enabled: 0 };
    bump(bucket.dropped, item.reason, item.count);
    bySchool.set(item.schoolId, bucket);
  }
  const schools: SchoolVerification[] = [...bySchool.entries()]
    .map(([schoolId, bucket]) => {
      const live = published.get(schoolId);
      const verified = live?.published ?? 0;
      const hiddenDuplicates = Math.max(0, (live?.total ?? 0) - verified);
      bump(bucket.dropped, "duplicate", hiddenDuplicates);
      return {
        schoolId,
        name: schoolById(schoolId)?.name ?? schoolId,
        fetched: bucket.fetched,
        verified,
        dropped: bucket.dropped,
        sourceBroken: bucket.failed > 0 && verified === 0,
      };
    })
    .sort((a, b) => a.schoolId.localeCompare(b.schoolId));
  const report: VerificationReport = {
    updatedAt: new Intl.DateTimeFormat("en-US", {
      timeZone: CAMPUS_ZONE,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(now)),
    updatedAtMs: now,
    schools,
  };
  fs.mkdirSync(path.dirname(reportPath()), { recursive: true });
  fs.writeFileSync(reportPath(), JSON.stringify(report, null, 2));
  return report;
}

export function readReport(): VerificationReport | null {
  const file = reportPath();
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as VerificationReport;
  } catch {
    return null;
  }
}

function dateIsOnPage(text: string, startMs: number): boolean {
  const month = new Intl.DateTimeFormat("en-US", { timeZone: CAMPUS_ZONE, month: "long" }).format(new Date(startMs)).toLowerCase();
  const day = new Intl.DateTimeFormat("en-US", { timeZone: CAMPUS_ZONE, day: "numeric" }).format(new Date(startMs));
  const year = new Intl.DateTimeFormat("en-US", { timeZone: CAMPUS_ZONE, year: "numeric" }).format(new Date(startMs));
  if (!text.includes(month) || !text.includes(year)) return false;
  return new RegExp(`\\b${day}\\b`).test(text);
}

function titleIsOnPage(text: string, title: string): boolean {
  const words = normalizeTitle(title).split(" ").filter((word) => word.length > 3);
  if (words.length === 0) return text.includes(normalizeTitle(title));
  const hits = words.filter((word) => text.includes(word)).length;
  return hits >= Math.ceil(words.length * 0.6);
}

/** Re-fetch a scraped detail page and require the title and the date to still be there. */
export async function pageStillLists(event: { title: string; url: string; startMs: number }): Promise<boolean> {
  const html = await fetchText(event.url, 15000);
  const text = stripTags(html).toLowerCase();
  return titleIsOnPage(text, event.title) && dateIsOnPage(text, event.startMs);
}

export async function confirmScrapedEvents(): Promise<{ schoolId: string; reason: DropReason; count: number }[]> {
  const db = getDb();
  const now = Date.now();
  const rows = db
    .prepare(`SELECT id, school_id, source_id, title, url, start_ms FROM events WHERE coalesce(end_ms, start_ms) >= ?`)
    .all(now) as { id: number; school_id: string; source_id: string; title: string; url: string; start_ms: number }[];
  const scraped = rows.filter((row) => isScrapedSource(row.source_id) && row.url.startsWith("http"));
  const dropped: { id: number; schoolId: string }[] = [];
  let cursor = 0;
  async function worker() {
    while (cursor < scraped.length) {
      const row = scraped[cursor];
      cursor += 1;
      try {
        const ok = await pageStillLists({ title: row.title, url: row.url, startMs: row.start_ms });
        if (!ok) dropped.push({ id: row.id, schoolId: row.school_id });
      } catch {
        dropped.push({ id: row.id, schoolId: row.school_id });
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, () => worker()));
  if (dropped.length) {
    const del = db.prepare("DELETE FROM events WHERE id = ?");
    const tx = db.transaction((ids: number[]) => {
      for (const id of ids) del.run(id);
    });
    tx(dropped.map((row) => row.id));
  }
  const counts = new Map<string, number>();
  for (const row of dropped) counts.set(row.schoolId, (counts.get(row.schoolId) ?? 0) + 1);
  return [...counts.entries()].map(([schoolId, count]) => ({ schoolId, reason: "unconfirmed" as const, count }));
}

export function readSourceTallies(): SourceTally[] {
  const file = sourcesPath();
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as SourceTally[];
  } catch {
    return [];
  }
}

export function writeSourceTallies(tallies: SourceTally[]): void {
  fs.mkdirSync(path.dirname(sourcesPath()), { recursive: true });
  fs.writeFileSync(sourcesPath(), JSON.stringify(tallies, null, 2));
}

export function anySchoolBroken(report: VerificationReport): boolean {
  return report.schools.some((school) => school.sourceBroken);
}

export function rowIsCurrent(row: Pick<EventRow, "start_ms" | "end_ms">, now = Date.now()): boolean {
  return isStillOn(row.start_ms, row.end_ms, now);
}
