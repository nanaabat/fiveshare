export function decodeEntities(value: string): string {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#0*39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num: string) => String.fromCodePoint(Number(num)));
}

export function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

export function clip(value: string | null | undefined, max: number): string | null {
  if (!value) return null;
  const clean = value.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return clean.length > max ? `${clean.slice(0, max - 1).trim()}…` : clean;
}

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\bthe\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function dedupeKey(schoolId: string, title: string, startMs: number): string {
  const minute = Math.floor(startMs / 60000);
  const normalized = normalizeTitle(title);
  // A long shared title at the same minute is one event posted on two campus calendars.
  if (normalized.length >= 24) return `x|${normalized}|${minute}`;
  return `${schoolId}|${normalized}|${minute}`;
}

export function cleanLocation(value: string | null | undefined): string | null {
  const text = clip(value, 300);
  if (!text) return null;
  if (/sign in to (download|view) the location/i.test(text)) return null;
  if (/^[-–—.\s]+$/.test(text)) return null;
  return text;
}

export function httpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = decodeEntities(value).replace(/\s+/g, "").trim();
  return isHttpUrl(trimmed) ? trimmed : null;
}

export function imageUrl(value: string | null | undefined): string | null {
  const url = httpUrl(value);
  if (!url) return null;
  if (/placeholder-image|spacer|1x1|blank\.(gif|png)|logo|favicon|sprite/i.test(url)) return null;
  return url;
}

export function isHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
