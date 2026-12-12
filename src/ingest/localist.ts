import { bestImageUrl, videoFromText } from "@/lib/images";
import { cleanLocation, clip, httpUrl, stripTags } from "@/lib/text";
import { acceptableSpan, CAMPUS_ZONE } from "@/lib/time";
import type { CalendarSource } from "@/lib/config";
import type { NormalizedEvent } from "./types";
import { fetchText, fillTemplate, sleep } from "./http";

type LocalistInstance = {
  event_instance?: {
    id?: number | string;
    start?: string | null;
    end?: string | null;
    all_day?: boolean;
  };
};

type LocalistEvent = {
  id?: number | string;
  title?: string;
  url?: string | null;
  localist_url?: string | null;
  urlname?: string | null;
  description_text?: string | null;
  description?: string | null;
  location_name?: string | null;
  room_number?: string | null;
  photo_url?: string | null;
  ticket_url?: string | null;
  private?: boolean;
  status?: string | null;
  event_instances?: LocalistInstance[];
  filters?: { event_types?: { name?: string }[] };
};

type LocalistPage = {
  events?: { event?: LocalistEvent }[];
  page?: { current?: number; total?: number; size?: number; next_page?: number | null };
};

function originOf(template: string): string {
  const bare = template.replace(/\{[^}]+\}/g, "1");
  return new URL(bare).origin;
}

export async function fetchLocalist(
  source: CalendarSource,
  start: string,
  days: number,
  windowStart: number,
  windowEnd: number,
): Promise<{ events: NormalizedEvent[]; skipped: number }> {
  const events: NormalizedEvent[] = [];
  let skipped = 0;
  let page = 1;
  const origin = originOf(source.url);

  for (let guard = 0; guard < 25; guard += 1) {
    const url = fillTemplate(source.url, { start, days, page });
    const payload = JSON.parse(await fetchText(url)) as LocalistPage;
    const batch = payload.events ?? [];
    for (const wrapper of batch) {
      const event = wrapper.event;
      if (!event?.title || event.private) {
        skipped += 1;
        continue;
      }
      const title = clip(event.title, 300);
      if (!title) {
        skipped += 1;
        continue;
      }
      const instances = event.event_instances?.length ? event.event_instances : [{ event_instance: {} }];
      const category = clip(event.filters?.event_types?.[0]?.name, 80);
      const place = [event.location_name, event.room_number].filter(Boolean).join(", ");
      const description = clip(event.description_text || stripTags(event.description || ""), 5000);
      const link =
        event.localist_url ||
        (event.urlname ? `${origin}/event/${event.urlname}` : null) ||
        event.url ||
        source.url;
      let keptOne = false;
      for (const instance of instances.slice(0, 40)) {
        const row = instance.event_instance;
        if (!row?.start) {
          continue;
        }
        const startMs = Date.parse(row.start);
        if (!Number.isFinite(startMs)) continue;
        const parsedEnd = row.end ? Date.parse(row.end) : NaN;
        const endMs = Number.isFinite(parsedEnd) ? parsedEnd : null;
        if (!acceptableSpan(startMs, endMs, Boolean(row.all_day), windowStart, windowEnd)) {
          skipped += 1;
          continue;
        }
        keptOne = true;
        events.push({
          schoolId: source.schoolId,
          sourceId: source.id,
          sourcePriority: source.priority,
          externalId: `${event.id}:${row.id ?? row.start}`,
          title,
          startMs,
          endMs,
          allDay: Boolean(row.all_day),
          timeZone: CAMPUS_ZONE,
          location: cleanLocation(place),
          description,
          url: link,
          registrationUrl: httpUrl(event.ticket_url),
          imageUrl: bestImageUrl(event.photo_url),
          videoUrl: videoFromText(`${event.description || ""} ${event.description_text || ""}`),
          online: /\bonline\b|\bvirtual\b|\bzoom\b/i.test(`${event.title} ${place}`),
          category,
          status: event.status ?? null,
        });
      }
      if (!keptOne && !(event.event_instances || []).some((item) => item.event_instance?.start)) {
        skipped += 1;
      }
    }
    const next = payload.page?.next_page;
    if (!next || next === page || batch.length === 0) break;
    page = next;
    await sleep(300);
  }

  return { events, skipped };
}
