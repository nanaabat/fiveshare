import { acceptableSpan, CAMPUS_ZONE } from "@/lib/time";
import { bestImageUrl, imagesFromHtml, videoFromText } from "@/lib/images";
import { cleanLocation, clip, decodeEntities, stripTags } from "@/lib/text";
import type { CalendarSource } from "@/lib/config";
import type { NormalizedEvent } from "./types";

function items(xml: string): string[] {
  return xml.split(/<item\b[^>]*>/i).slice(1).map((part) => part.split(/<\/item>/i)[0] ?? "");
}

function tag(item: string, name: string): string {
  const match = new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, "i").exec(item);
  return match ? decodeEntities(match[1].trim()) : "";
}

function attr(item: string, className: string): string {
  const match = new RegExp(`<time[^>]*class="[^"]*${className}[^"]*"[^>]*datetime="([^"]+)"`, "i").exec(item);
  return match?.[1] ?? "";
}

function rssImage(item: string, descriptionHtml: string, base: string): string | null {
  const scored: { url: string; width: number }[] = [];
  const consider = (raw: string | undefined, width: number) => {
    const best = bestImageUrl(raw);
    if (best) scored.push({ url: best, width });
  };
  for (const tag of item.matchAll(/<(?:enclosure|media:content|media:thumbnail)\b[^>]*>/gi)) {
    const chunk = tag[0];
    const type = /type="([^"]+)"/i.exec(chunk)?.[1] ?? "";
    const medium = /medium="([^"]+)"/i.exec(chunk)?.[1] ?? "";
    if (type && !type.startsWith("image/")) continue;
    if (medium && medium !== "image") continue;
    consider(/url="([^"]+)"/i.exec(chunk)?.[1], Number(/width="(\d+)"/i.exec(chunk)?.[1] || 800));
  }
  const fromHtml = imagesFromHtml(descriptionHtml, base || "https://thehub.amherst.edu/");
  if (fromHtml) scored.push({ url: fromHtml, width: 1000 });
  scored.sort((a, b) => b.width - a.width);
  return scored[0]?.url ?? null;
}

function locationOf(item: string): string {
  const match = /<span[^>]*class="[^"]*p-location[^"]*"[^>]*>([\s\S]*?)<\/span>/i.exec(item);
  return match ? stripTags(match[1]) : "";
}

export function rssToNormalized(
  source: CalendarSource,
  xml: string,
  windowStart: number,
  windowEnd: number,
): { events: NormalizedEvent[]; skipped: number } {
  const events: NormalizedEvent[] = [];
  let skipped = 0;
  for (const item of items(xml)) {
    const title = clip(stripTags(tag(item, "title")), 300);
    const link = tag(item, "link") || tag(item, "guid");
    const descriptionHtml = tag(item, "description");
    const startRaw = attr(descriptionHtml, "dt-start") || attr(descriptionHtml, "dtstart");
    const endRaw = attr(descriptionHtml, "dt-end") || attr(descriptionHtml, "dtend");
    const startMs = startRaw ? Date.parse(startRaw) : NaN;
    if (!title || !Number.isFinite(startMs)) {
      skipped += 1;
      continue;
    }
    const parsedEnd = endRaw ? Date.parse(endRaw) : NaN;
    const endMs = Number.isFinite(parsedEnd) ? parsedEnd : null;
    if (!acceptableSpan(startMs, endMs, false, windowStart, windowEnd)) {
      skipped += 1;
      continue;
    }
    const guid = tag(item, "guid") || link || `${title}:${startMs}`;
    events.push({
      schoolId: source.schoolId,
      sourceId: source.id,
      sourcePriority: source.priority,
      externalId: clip(guid, 400) || `${source.id}:${startMs}`,
      title,
      startMs,
      endMs,
      allDay: false,
      timeZone: CAMPUS_ZONE,
      location: cleanLocation(locationOf(descriptionHtml)),
      description: clip(stripTags(descriptionHtml), 5000),
      url: link || source.url,
      registrationUrl: null,
      imageUrl: rssImage(item, descriptionHtml, link || source.url),
      videoUrl: videoFromText(descriptionHtml),
      online: /\bonline\b|\bvirtual\b|\bzoom\b/i.test(`${title} ${descriptionHtml}`),
      category: clip(stripTags(tag(item, "category")), 80),
    });
  }
  return { events, skipped };
}
