import { acceptableSpan, canonicalZone, zonedToMs, CAMPUS_ZONE } from "@/lib/time";
import { bestImageUrl, imagesFromHtml, videoFromText } from "@/lib/images";
import { cleanLocation, clip, stripTags } from "@/lib/text";
import type { CalendarSource } from "@/lib/config";
import type { NormalizedEvent } from "./types";

export function unfoldIcs(raw: string): string {
  return raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "");
}

function unescapeIcs(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\");
}

type IcsEvent = Record<string, string> & { __params?: Record<string, string> };

function parseParams(meta: string): Record<string, string> {
  const params: Record<string, string> = {};
  const parts = meta.split(";");
  for (const part of parts.slice(1)) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    params[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return params;
}

export function parseIcsEvents(raw: string): { fields: Record<string, string>; params: Record<string, Record<string, string>> }[] {
  const text = unfoldIcs(raw);
  const blocks = text.split("BEGIN:VEVENT").slice(1);
  const events = [];
  for (const block of blocks) {
    const body = block.split("END:VEVENT")[0] ?? "";
    const fields: Record<string, string> = {};
    const params: Record<string, Record<string, string>> = {};
    for (const line of body.split("\n")) {
      if (!line || line.startsWith("BEGIN:") || line.startsWith("END:")) continue;
      const colon = line.indexOf(":");
      if (colon === -1) continue;
      const meta = line.slice(0, colon);
      const name = meta.split(";")[0].toUpperCase();
      if (!name) continue;
      fields[name] = unescapeIcs(line.slice(colon + 1)).trim();
      params[name] = parseParams(meta);
    }
    if (fields.SUMMARY || fields.UID) events.push({ fields, params });
  }
  return events;
}

function parseIcsStamp(value: string, params: Record<string, string> | undefined): { ms: number; allDay: boolean; timeZone: string } | null {
  if (!value) return null;
  const allDay = params?.VALUE?.toUpperCase() === "DATE" || /^\d{8}$/.test(value);
  const zone = canonicalZone(params?.TZID);
  if (allDay) {
    const match = /^(\d{4})(\d{2})(\d{2})/.exec(value);
    if (!match) return null;
    return {
      ms: zonedToMs(Number(match[1]), Number(match[2]), Number(match[3]), 0, 0, zone),
      allDay: true,
      timeZone: zone,
    };
  }
  const match = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  if (match[7] === "Z" || !params?.TZID) {
    if (match[7] === "Z") {
      return { ms: Date.UTC(year, month - 1, day, hour, minute, 0), allDay: false, timeZone: "UTC" };
    }
    return { ms: zonedToMs(year, month, day, hour, minute, CAMPUS_ZONE), allDay: false, timeZone: CAMPUS_ZONE };
  }
  return { ms: zonedToMs(year, month, day, hour, minute, zone), allDay: false, timeZone: zone };
}

export function icsToNormalized(
  source: CalendarSource,
  raw: string,
  windowStart: number,
  windowEnd: number,
): { events: NormalizedEvent[]; skipped: number } {
  const events: NormalizedEvent[] = [];
  let skipped = 0;
  for (const item of parseIcsEvents(raw)) {
    const status = (item.fields.STATUS || "").toUpperCase();
    const klass = (item.fields.CLASS || "").toUpperCase();
    if (klass === "PRIVATE") {
      skipped += 1;
      continue;
    }
    const title = clip(item.fields.SUMMARY, 300);
    const start = parseIcsStamp(item.fields.DTSTART || "", item.params.DTSTART);
    if (!title || !start) {
      skipped += 1;
      continue;
    }
    const end = item.fields.DTEND ? parseIcsStamp(item.fields.DTEND, item.params.DTEND) : null;
    const endMs = end?.ms ?? (start.allDay ? start.ms + 24 * 60 * 60 * 1000 : null);
    if (!acceptableSpan(start.ms, endMs, start.allDay, windowStart, windowEnd)) {
      skipped += 1;
      continue;
    }
    const category = clip((item.fields.CATEGORIES || "").split(",")[0], 80);
    const url = item.fields.URL || source.url;
    const descriptionHtml = item.fields.DESCRIPTION || "";
    events.push({
      schoolId: source.schoolId,
      sourceId: source.id,
      sourcePriority: source.priority,
      externalId: clip(item.fields.UID, 400) || `${source.id}:${title}:${start.ms}`,
      title,
      startMs: start.ms,
      endMs,
      allDay: start.allDay,
      timeZone: start.timeZone === "UTC" ? CAMPUS_ZONE : start.timeZone,
      location: cleanLocation(item.fields.LOCATION),
      description: clip(stripTags(descriptionHtml), 5000),
      url,
      registrationUrl: null,
      imageUrl: bestImageUrl(item.fields.ATTACH) || imagesFromHtml(descriptionHtml, url),
      videoUrl: videoFromText(descriptionHtml),
      online: /\bonline\b|\bvirtual\b|\bzoom\b|\bwebinar\b/i.test(`${item.fields.LOCATION || ""} ${descriptionHtml}`),
      category,
      status: status || null,
    });
  }
  return { events, skipped };
}
