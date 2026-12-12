import { acceptableSpan, CAMPUS_ZONE } from "@/lib/time";
import { cleanLocation, clip, stripTags } from "@/lib/text";
import type { CalendarSource } from "@/lib/config";
import type { NormalizedEvent } from "./types";
import { fetchText } from "./http";

type EngageEvent = {
  id?: number | string;
  name?: string;
  description?: string | null;
  location?: string | null;
  startsOn?: string | null;
  endsOn?: string | null;
  status?: string | null;
  visibility?: string | null;
  imagePath?: string | null;
};

type EngagePage = { value?: EngageEvent[]; "@odata.count"?: number };

/**
 * Campus Labs Engage discovery search. `endsAfter` is the filter the public
 * events page uses. An empty page means the school has no upcoming public events.
 */
export async function fetchEngage(
  source: CalendarSource,
  windowStart: number,
  windowEnd: number,
): Promise<{ events: NormalizedEvent[]; skipped: number }> {
  const events: NormalizedEvent[] = [];
  let skipped = 0;
  const origin = new URL(source.url).origin;
  const endsAfter = new Date(windowStart).toISOString();
  let skip = 0;
  for (let page = 0; page < 8; page += 1) {
    const url = new URL("/api/discovery/event/search", origin);
    url.searchParams.set("status", "Approved");
    url.searchParams.set("take", "100");
    url.searchParams.set("skip", String(skip));
    url.searchParams.set("endsAfter", endsAfter);
    const payload = JSON.parse(await fetchText(url.toString())) as EngagePage;
    const batch = payload.value ?? [];
    if (batch.length === 0) break;
    for (const item of batch) {
      const title = clip(item.name, 300);
      const startMs = item.startsOn ? Date.parse(item.startsOn) : NaN;
      if (!title || !Number.isFinite(startMs)) {
        skipped += 1;
        continue;
      }
      if (item.visibility && item.visibility !== "Public") {
        skipped += 1;
        continue;
      }
      const endMs = item.endsOn ? Date.parse(item.endsOn) : null;
      if (!acceptableSpan(startMs, Number.isFinite(endMs) ? endMs : null, false, windowStart, windowEnd)) {
        skipped += 1;
        continue;
      }
      const id = String(item.id ?? `${title}:${startMs}`);
      events.push({
        schoolId: source.schoolId,
        sourceId: source.id,
        sourcePriority: source.priority,
        externalId: id,
        title,
        startMs,
        endMs: Number.isFinite(endMs) ? endMs : null,
        allDay: false,
        timeZone: CAMPUS_ZONE,
        location: cleanLocation(item.location),
        description: clip(stripTags(item.description || ""), 5000),
        url: `${origin}/event/${id}`,
        registrationUrl: null,
        imageUrl: item.imagePath && item.imagePath.startsWith("http") ? item.imagePath : null,
        videoUrl: null,
        online: /\bonline\b|\bvirtual\b|\bzoom\b/i.test(`${title} ${item.location || ""}`),
        category: null,
        status: item.status ?? null,
      });
    }
    if (batch.length < 100) break;
    skip += batch.length;
  }
  return { events, skipped };
}
