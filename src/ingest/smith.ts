import { acceptableSpan, CAMPUS_ZONE, zonedToMs } from "@/lib/time";
import { imagesFromHtml, videoFromText } from "@/lib/images";
import { cleanLocation, clip, decodeEntities, stripTags } from "@/lib/text";
import type { CalendarSource } from "@/lib/config";
import type { NormalizedEvent } from "./types";
import { fetchText, sleep } from "./http";
import { saveLookup } from "./page-cache";

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

function clock(hourText: string, minuteText: string | undefined, marker: string | undefined): { hour: number; minute: number } | null {
  let hour = Number(hourText);
  const minute = minuteText ? Number(minuteText) : 0;
  if (!Number.isFinite(hour) || hour > 24 || minute > 59) return null;
  const mark = (marker || "").toLowerCase().replace(/\./g, "");
  if (mark === "pm" && hour < 12) hour += 12;
  if (mark === "am" && hour === 12) hour = 0;
  if (!mark && hour > 23) return null;
  return { hour, minute };
}

export function parseSmithWhen(subheading: string): { startMs: number; endMs: number | null; allDay: boolean } | null {
  const text = decodeEntities(subheading).replace(/\s+/g, " ").trim();
  const date = /([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/.exec(text);
  if (!date) return null;
  const month = MONTHS[date[1].toLowerCase()];
  const day = Number(date[2]);
  const year = Number(date[3]);
  if (!month) return null;
  const times = /(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:-|–|—|to)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/i.exec(text);
  if (!times) {
    const startMs = zonedToMs(year, month, day, 0, 0, CAMPUS_ZONE);
    return { startMs, endMs: startMs + 24 * 60 * 60 * 1000, allDay: true };
  }
  const endMark = times[6];
  const startMark = times[3] || endMark;
  const start = clock(times[1], times[2], startMark);
  const end = clock(times[4], times[5], endMark || startMark);
  if (!start) return null;
  const startMs = zonedToMs(year, month, day, start.hour, start.minute, CAMPUS_ZONE);
  const endMs = end ? zonedToMs(year, month, day, end.hour, end.minute, CAMPUS_ZONE) : null;
  return { startMs, endMs: endMs && endMs > startMs ? endMs : null, allDay: false };
}

function teasers(html: string): { href: string; title: string; when: string; summary: string }[] {
  const chunks = html.split(/<article\b[^>]*class="[^"]*teaser/i).slice(1);
  const found = [];
  for (const chunk of chunks) {
    const body = chunk.split("</article>")[0] ?? chunk;
    const link = /<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(body);
    if (!link) continue;
    const heading = /teaser__subheading[^>]*>([\s\S]*?)<\/p>/i.exec(body);
    const summary = /teaser__text[^>]*>([\s\S]*?)<\/p>/i.exec(body);
    found.push({
      href: decodeEntities(link[1]),
      title: stripTags(link[2]),
      when: heading ? stripTags(heading[1]) : "",
      summary: summary ? stripTags(summary[1]) : "",
    });
  }
  return found;
}

function lastPage(html: string): number {
  const pages = [...html.matchAll(/[?&]page=(\d+)/g)].map((match) => Number(match[1]));
  return pages.length ? Math.max(...pages) : 0;
}

function smithImage(html: string, pageUrl: string): string | null {
  return imagesFromHtml(html, pageUrl);
}

async function detailFromPage(url: string): Promise<{ location: string | null; imageUrl: string | null }> {
  const html = await fetchText(url, 20000);
  const match = /<strong>\s*Location:\s*<\/strong>[\s\S]{0,400}?<div>([\s\S]*?)<\/div>/i.exec(html);
  const photo = smithImage(html, url);
  const video = videoFromText(html);
  saveLookup(url, photo, video, photo ? "found" : "empty");
  return {
    location: match ? clip(stripTags(match[1]), 300) : null,
    imageUrl: photo,
  };
}

export async function fetchSmith(
  source: CalendarSource,
  windowStart: number,
  windowEnd: number,
): Promise<{ events: NormalizedEvent[]; skipped: number }> {
  const firstHtml = await fetchText(source.url);
  const maxPage = Math.min(lastPage(firstHtml), 20);
  const pages = [firstHtml];
  for (let page = 1; page <= maxPage; page += 1) {
    await sleep(400);
    const glue = source.url.includes("?") ? "&" : "?";
    try {
      pages.push(await fetchText(`${source.url}${glue}page=${page}`));
    } catch {
      break;
    }
  }

  const seen = new Set<string>();
  const drafts: { href: string; title: string; when: string; summary: string }[] = [];
  for (const html of pages) {
    for (const teaser of teasers(html)) {
      if (!teaser.href || seen.has(teaser.href)) continue;
      seen.add(teaser.href);
      drafts.push(teaser);
    }
  }

  const events: NormalizedEvent[] = [];
  let skipped = 0;
  let details = 0;
  for (const draft of drafts) {
    const title = clip(draft.title, 300);
    const when = parseSmithWhen(draft.when);
    if (!title || !when) {
      skipped += 1;
      continue;
    }
    if (!acceptableSpan(when.startMs, when.endMs, when.allDay, windowStart, windowEnd)) {
      skipped += 1;
      continue;
    }
    const url = new URL(draft.href, source.url).toString();
    let location: string | null = null;
    let photo: string | null = null;
    if (details < 80) {
      try {
        await sleep(250);
        const detail = await detailFromPage(url);
        location = detail.location;
        photo = detail.imageUrl;
        details += 1;
      } catch {
        location = null;
      }
    }
    events.push({
      schoolId: source.schoolId,
      sourceId: source.id,
      sourcePriority: source.priority,
      externalId: url,
      title,
      startMs: when.startMs,
      endMs: when.endMs,
      allDay: when.allDay,
      timeZone: CAMPUS_ZONE,
      location: cleanLocation(location),
      description: clip(draft.summary, 5000),
      url,
      registrationUrl: null,
      imageUrl: photo,
      videoUrl: videoFromText(draft.summary),
      online: /\bonline\b|\bvirtual\b|\bzoom\b/i.test(`${title} ${draft.summary}`),
      category: null,
    });
  }
  return { events, skipped };
}
