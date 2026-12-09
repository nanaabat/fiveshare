import fs from "node:fs";
import path from "node:path";
import type { MeasuredImage } from "./crop";

type FitFile = { counts?: unknown; images?: MeasuredImage[] };

function hamming(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let bits = 0;
  for (let index = 0; index < a.length; index += 1) {
    let value = parseInt(a[index], 16) ^ parseInt(b[index], 16);
    while (value) {
      bits += value & 1;
      value >>= 1;
    }
  }
  return bits;
}

const JUNK =
  /flyer|screenshot|adobestock|placeholder|logo|icon|wordmark|polar[-_ ]?bear|all[-_ ]region|cover-photo|graphic|poster\b|headshot|maxresdefault|four-generations|writing-the-world|jjk_1200|nescac_potw|duncant|bioinformatics|commencementposter|picsart|lzz-aff|institute|callout|r2r_founders|giving[%20_-]*guide|campus-beauty|fitch|country.girl|moneymindfulness|magazine|alummag|collage|montage|yearbook|bookcover|book-cover|book_cover|publishes-book|insta\.png|gratitude(?:[\s_%]|%20)+cards|book(?:[\s_%]|%20)+sign|boom[-_]?\d|32688741390/i;

export function loadMeasured(): MeasuredImage[] {
  const file = path.join(process.cwd(), "config/photo-fit.json");
  if (!fs.existsSync(file)) return [];
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as FitFile | MeasuredImage[];
  const images = (Array.isArray(parsed) ? parsed : parsed.images ?? []).filter((image) => image.imageUrl && image.width > 0);
  const banned = images
    .filter((image) => image.hash && (image.reject === "graphic" || image.reject === "collage" || JUNK.test(image.imageUrl)))
    .map((image) => image.hash as string);
  const best = new Map<string, MeasuredImage>();
  for (const image of images) {
    const graphic = image.reject === "graphic" || image.reject === "collage" || JUNK.test(image.imageUrl);
    const nearBanned = Boolean(image.hash && banned.some((hash) => hamming(image.hash as string, hash) <= 8));
    if (graphic || nearBanned) continue;
    const key = `${image.schoolId}:${image.imageUrl.split("?")[0].replace(/\/+$/, "")}`;
    const previous = best.get(key);
    if (!previous || image.width * image.height > previous.width * previous.height) best.set(key, image);
  }
  return [...best.values()];
}

let creditIndex: Map<string, { credit: string; pageUrl: string }> | null = null;

/** Credit for a photo the board already measured, matched on the URL without its query. */
export function creditFor(url: string | null | undefined): { credit: string; pageUrl: string } | null {
  if (!url) return null;
  if (!creditIndex) {
    creditIndex = new Map();
    for (const image of loadMeasured()) {
      if (!image.credit) continue;
      creditIndex.set(image.imageUrl.split("?")[0].replace(/\/+$/, ""), { credit: image.credit, pageUrl: image.pageUrl });
    }
  }
  return creditIndex.get(url.split("?")[0].replace(/\/+$/, "")) ?? null;
}
