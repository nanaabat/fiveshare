import { decodeEntities, httpUrl, imageUrl } from "./text";

const LOW_RES_SEGMENT = /\/(tiny|small|square_50|square_100|thumb|thumbnail)\//i;

/** Feed and page URLs that are logos, chrome, or tracking pixels rather than a photo of the event. */
const JUNK =
  /placeholder-image|placeholder\.(png|jpe?g|webp|gif)|spacer|1x1|pixel\.|blank\.(gif|png)|\/logos?\b|logo\.|favicon|sprite|tassel|wordmark|content_header_image|default[-_]avatar|no-?image|no-?photo|event-default|\/icons?\/|erroricon|thumb_for_launch|\/assets\/main\/thumbs\/|zoom\.us|\.svg(?:$|\?)|discovery\/images\/events\//i;

export function bestImageUrl(value: string | null | undefined): string | null {
  const raw = httpUrl(value);
  if (!raw || JUNK.test(raw) || imageUrl(raw) == null) return null;
  let next = raw;

  next = next.replace(
    /\/photos\/(\d+)\/(?:tiny|small|medium|big|huge|square_\d+)\//i,
    "/photos/$1/original/",
  );

  try {
    const url = new URL(next);
    if (/(^|\.)campuslabs\.com$/i.test(url.hostname)) {
      url.searchParams.delete("preset");
      next = url.toString();
    }
    const hinted = Number(url.searchParams.get("w") || url.searchParams.get("width") || url.searchParams.get("maxwidth") || 0);
    if (hinted > 0 && hinted < 240) return null;
  } catch {
    return null;
  }

  const livewhale = next.match(
    /^(https?:\/\/[^/]+)\/live\/image\/(?:scale\/\dx\/)?gid\/(\d+)\/(?:width\/\d+\/height\/\d+\/(?:crop\/\d+\/)?(?:src_region\/[\d,]+\/)?)([^/?#]+\.(?:jpe?g|png|webp|gif))$/i,
  );
  if (livewhale) {
    const region = /src_region\/\d+,\d+,(\d+),(\d+)/i.exec(next);
    if (region && Math.max(Number(region[1]), Number(region[2])) < 360) return null;
    next = `${livewhale[1]}/live/image/gid/${livewhale[2]}/${livewhale[3]}`;
  }

  if (LOW_RES_SEGMENT.test(next)) return null;
  if (JUNK.test(next)) return null;
  return next;
}

export function videoFromText(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = decodeEntities(value);
  const youtube =
    /https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?[^\s"'<>]*v=[\w-]{6,}|youtu\.be\/[\w-]{6,}|youtube\.com\/embed\/[\w-]{6,})/i.exec(text);
  const vimeo = /https?:\/\/(?:www\.)?vimeo\.com\/(?:video\/)?\d{5,}/i.exec(text);
  const file = /https?:\/\/[^\s"'<>]+\.(?:mp4|webm)(?:\?[^\s"'<>]*)?/i.exec(text);
  return httpUrl(youtube?.[0] || vimeo?.[0] || file?.[0]);
}

function absoluteUrl(value: string, base: string): string | null {
  const trimmed = decodeEntities(value).trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return null;
  try {
    return new URL(trimmed, base).toString();
  } catch {
    return null;
  }
}

function metaContent(tag: string): string | null {
  return /content\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? null;
}

/** Largest useful photo in an event page: og/twitter first, then the widest srcset or img. */
export function imagesFromHtml(html: string, base: string): string | null {
  const scored: { url: string; score: number }[] = [];
  const push = (raw: string | null | undefined, score: number) => {
    if (!raw) return;
    const absolute = absoluteUrl(raw, base);
    const upgraded = bestImageUrl(absolute);
    if (!upgraded) return;
    scored.push({ url: upgraded, score });
  };

  for (const tag of html.matchAll(/<meta\b[^>]*>/gi)) {
    const chunk = tag[0];
    if (!/\b(?:property|name)\s*=\s*["'](?:og:image|twitter:image)(?::src)?["']/i.test(chunk)) continue;
    if (/:(?:width|height|alt|type)\b/i.test(chunk)) continue;
    push(metaContent(chunk), /twitter:image/i.test(chunk) ? 4500 : 5000);
  }

  for (const source of html.matchAll(/<source\b[^>]*>/gi)) {
    const chunk = source[0];
    const srcset = /srcset\s*=\s*["']([^"']+)["']/i.exec(chunk)?.[1];
    const declared = Number(/width\s*=\s*["'](\d+)/i.exec(chunk)?.[1] || 0);
    if (!srcset) continue;
    for (const part of srcset.split(",")) {
      const bits = part.trim().split(/\s+/);
      const width = /(\d+)w/i.exec(bits[1] || "")?.[1];
      push(bits[0], width ? Number(width) : declared || 400);
    }
  }

  for (const image of html.matchAll(/<img\b[^>]*>/gi)) {
    const chunk = image[0];
    const srcset = /srcset\s*=\s*["']([^"']+)["']/i.exec(chunk)?.[1];
    if (srcset) {
      for (const part of srcset.split(",")) {
        const bits = part.trim().split(/\s+/);
        const width = /(\d+)w/i.exec(bits[1] || "")?.[1];
        push(bits[0], width ? Number(width) : 500);
      }
    }
    const src = /src\s*=\s*["']([^"']+)["']/i.exec(chunk)?.[1];
    const width = Number(/width\s*=\s*["'](\d+)/i.exec(chunk)?.[1] || 0);
    push(src, width || 320);
  }

  scored.sort((a, b) => b.score - a.score);
  const best = scored.find((item) => item.score >= 240) ?? scored[0];
  return best?.url ?? null;
}

/** Best guess at the source pixel width, from URL patterns we have measured. */
export function estimatedWidth(url: string | null | undefined): number | null {
  if (!url) return null;
  const hinted = /[?&](?:w|width|maxwidth)=(\d+)/i.exec(url);
  if (hinted) return Number(hinted[1]);
  if (/\/photos\/\d+\/original\//i.test(url)) return 2000;
  if (/\/photos\/\d+\/huge\//i.test(url)) return 750;
  if (/\/photos\/\d+\/big\//i.test(url)) return 480;
  if (/\/live\/image\/gid\/\d+\/width\/(\d+)\//i.test(url)) {
    const width = Number(/width\/(\d+)/i.exec(url)?.[1]);
    return width || null;
  }
  if (/\/live\/image\/gid\/\d+\/[^/]+\.(?:jpe?g|png|webp)$/i.test(url)) return 750;
  if (/campuslabs\.com/i.test(url) && !/[?&]preset=/i.test(url)) return 1300;
  if (/[?&]preset=med-w/i.test(url)) return 600;
  if (/[?&]preset=large-w/i.test(url)) return 1000;
  return null;
}

export function dropSharedPlaceholders<T extends { imageUrl: string | null }>(events: T[]): T[] {
  const counts = new Map<string, number>();
  for (const event of events) {
    if (!event.imageUrl) continue;
    counts.set(event.imageUrl, (counts.get(event.imageUrl) ?? 0) + 1);
  }
  const banned = new Set<string>();
  for (const [url, count] of counts) {
    if (count >= 8 && count / Math.max(events.length, 1) >= 0.15) banned.add(url);
  }
  if (banned.size === 0) return events;
  return events.map((event) => (event.imageUrl && banned.has(event.imageUrl) ? { ...event, imageUrl: null } : event));
}
