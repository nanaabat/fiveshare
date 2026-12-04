import type { CalendarSource } from "@/lib/config";
import { bestImageUrl, videoFromText } from "@/lib/images";
import { cleanLocation, clip, httpUrl, stripTags } from "@/lib/text";
import { acceptableSpan, CAMPUS_ZONE } from "@/lib/time";
import { fetchText, fillTemplate, sleep } from "./http";
import type { NormalizedEvent } from "./types";

type LiveWhaleEvent = {
  id?: number | string;
  title?: string;
  url?: string;
  date_iso?: string | null;
  date2_iso?: string | null;
  is_all_day?: boolean | number;
  is_canceled?: boolean | number;
  location?: string | { name?: string } | null;
  summary?: string | null;
  description?: string | null;
  event_types?: unknown;
  thumbnail?: string | null;
  image?: unknown;
  online_url?: string | null;
  is_online?: boolean | number;
  custom_ticketing_url?: string | null;
};

type LiveWhalePage = {
  meta?: { total_pages?: number; page?: number };
  links?: { next?: string | null };
  data?: LiveWhaleEvent[];
};

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "name" in value && typeof value.name === "string") return value.name;
  return "";
}

function livewhaleImage(value: unknown, thumbnail: string | null | undefined): string | null {
  const urls: string[] = [];
  if (typeof value === "string") urls.push(value);
  if (value && typeof value === "object") {
    const record = value as { url?: string; src?: string; sizes?: Record<string, { url?: string; width?: number }> };
    if (record.sizes) {
      const sized = Object.values(record.sizes)
        .filter((size) => size?.url)
        .sort((a, b) => (b.width || 0) - (a.width || 0));
      if (sized[0]?.url) urls.push(sized[0].url);
    }
    if (record.url) urls.push(record.url);
    if (record.src) urls.push(record.src);
  }
  if (thumbnail) urls.push(thumbnail);
  for (const url of urls) {
    const best = bestImageUrl(url);
    if (best) return best;
  }
  return null;
}

function firstCategory(value: unknown): string | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const first = value[0];
  if (typeof first === "string") return clip(first, 80);
  return clip(textOf(first), 80);
}

export async function fetchLiveWhale(
  source: CalendarSource,
  start: string,
  end: string,
  windowStart: number,
  windowEnd: number,
): Promise<{ events: NormalizedEvent[]; skipped: number }> {
  const events: NormalizedEvent[] = [];
  let skipped = 0;
  let page = 1;
  // LiveWhale ignores a `/page/N` path segment and repeats page 1. `links.next` is `?page=N`.
  let url = fillTemplate(source.url, { start, end, page });

  while (page <= 20) {
    const payload = JSON.parse(await fetchText(url)) as LiveWhalePage;
    for (const item of payload.data ?? []) {
      if (item.is_canceled) {
        skipped += 1;
        continue;
      }
      const title = clip(item.title, 300);
      const startMs = item.date_iso ? Date.parse(item.date_iso) : NaN;
      if (!title || !Number.isFinite(startMs)) {
        skipped += 1;
        continue;
      }
      const parsedEnd = item.date2_iso ? Date.parse(item.date2_iso) : NaN;
      const endMs = Number.isFinite(parsedEnd) ? parsedEnd : null;
      const allDay = Boolean(item.is_all_day);
      if (!acceptableSpan(startMs, endMs, allDay, windowStart, windowEnd)) {
        skipped += 1;
        continue;
      }
      events.push({
        schoolId: source.schoolId,
        sourceId: source.id,
        sourcePriority: source.priority,
        externalId: String(item.id ?? `${title}:${startMs}`),
        title,
        startMs,
        endMs,
        allDay,
        timeZone: CAMPUS_ZONE,
        location: cleanLocation(textOf(item.location)),
        description: clip(stripTags(item.summary || item.description || ""), 5000),
        url: httpUrl(item.url) || source.url,
        registrationUrl: httpUrl(item.custom_ticketing_url),
        imageUrl: livewhaleImage(item.image, item.thumbnail),
        videoUrl: videoFromText(item.online_url) || videoFromText(`${item.summary || ""} ${item.description || ""}`),
        online: Boolean(item.is_online) || Boolean(item.online_url),
        category: firstCategory(item.event_types),
      });
    }
    const next = payload.links?.next;
    if (!payload.data?.length || !next || next === url) break;
    url = next;
    page += 1;
    await sleep(250);
  }

  return { events, skipped };
}
