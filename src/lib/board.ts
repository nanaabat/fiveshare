import { heroCrop, landscapeCrop, mosaicCrop, portraitCrop, type Crop, type MeasuredImage } from "./crop";
import { MOSAIC_SLOTS, placeMosaic, type PlacedSlot } from "./mosaic-layout";
import { reorderByCap } from "./order";
import type { Poster } from "./poster";

export type SchoolStat = {
  schoolId: string;
  measured: number;
  rejected: number;
  used: number;
  rejectedBy: Record<string, number>;
};

const VALLEY = ["mtholyoke", "amherst", "smith", "hampshire", "umass"];
const BOSTON = ["mit", "harvard", "bu", "northeastern"];

export function schoolsFor(region: string): string[] {
  return region === "boston" ? BOSTON : VALLEY;
}

function keyOf(url: string): string {
  return url.split("?")[0].replace(/\/+$/, "").replace(/\.(?:jpe?g|png|webp)$/i, "");
}

function poster(image: MeasuredImage | null, crop: Crop | null, index: number, embedHtml?: string | null): Poster {
  const schoolId = image?.schoolId ?? "campus";
  return {
    id: -4000 - index,
    title: image?.credit || schoolId,
    imageUrl: embedHtml ? null : image?.imageUrl ?? null,
    videoUrl: null,
    schoolId,
    schoolName: image?.credit || schoolId,
    schoolShort: schoolId,
    region: BOSTON.includes(schoolId) ? "boston" : "pioneer-valley",
    when: "",
    startMs: 0,
    location: null,
    description: null,
    category: image?.category ?? null,
    url: image?.pageUrl || "/",
    registrationUrl: null,
    online: false,
    imageKind: "photo",
    credit: embedHtml ? image?.credit ?? null : null,
    creditUrl: image?.pageUrl ?? null,
    embedHtml: embedHtml ?? null,
    crop: crop ? { x: crop.x, y: crop.y, w: crop.w, h: crop.h } : null,
  };
}

function best(
  images: MeasuredImage[],
  blocked: Set<string>,
  score: (image: MeasuredImage) => Crop | null,
): { image: MeasuredImage; crop: Crop } | null {
  let winner: { image: MeasuredImage; crop: Crop } | null = null;
  for (const image of images) {
    if (blocked.has(keyOf(image.imageUrl))) continue;
    const crop = score(image);
    if (!crop) continue;
    if (!winner || crop.score > winner.crop.score) winner = { image, crop };
  }
  return winner;
}

function takeMany(
  images: MeasuredImage[],
  blocked: Set<string>,
  count: number,
  schools: string[],
  score: (image: MeasuredImage) => Crop | null,
  offset = 0,
): Poster[] {
  const chosen: Poster[] = [];
  let guard = 0;
  while (chosen.length < count && guard < count * 4) {
    guard += 1;
    let added = false;
    for (let index = 0; index < schools.length && chosen.length < count; index += 1) {
      const schoolId = schools[(index + offset) % schools.length];
      const pool = images.filter((image) => image.schoolId === schoolId);
      const hit = best(pool, blocked, score);
      if (!hit) continue;
      blocked.add(keyOf(hit.image.imageUrl));
      chosen.push(poster(hit.image, hit.crop, chosen.length + offset * 100));
      added = true;
    }
    if (!added) break;
  }
  return chosen;
}

export type EmbedCover = {
  schoolId: string;
  pageUrl: string;
  credit: string | null;
  category: string | null;
  embedHtml: string;
};

export type Arranged = {
  hero: Poster | null;
  feature: Poster | null;
  forYou: Poster[];
  trending: Poster[];
  mosaic: Poster[];
  mosaicSlots: PlacedSlot[];
  schools: { id: string; events: Poster[] }[];
  used: string[];
};

export function arrangeBoard(images: MeasuredImage[], region: string, embeds: EmbedCover[] = []): Arranged {
  const schools = schoolsFor(region);
  const pool = images.filter((image) => schools.includes(image.schoolId));
  const blocked = new Set<string>();
  const strictHero = (image: MeasuredImage) => heroCrop(image, undefined, true);
  const relaxedHero = (image: MeasuredImage) => heroCrop(image, undefined, false);
  const huddle = pool.find((image) => /menssoccerpointer\.(jpe?g|webp)$/i.test(image.imageUrl.split("?")[0]));
  const huddleCrop = huddle ? relaxedHero(huddle) : null;
  const heroHit = best(pool, blocked, strictHero) ?? (huddle && huddleCrop ? { image: huddle, crop: huddleCrop } : best(pool, blocked, relaxedHero));
  if (heroHit) blocked.add(keyOf(heroHit.image.imageUrl));
  const featureHit = best(pool, blocked, strictHero) ?? best(pool, blocked, relaxedHero);
  if (featureHit) blocked.add(keyOf(featureHit.image.imageUrl));
  const forYou = takeMany(pool, blocked, 14, schools, portraitCrop, 0);
  const trending = takeMany(pool, blocked, 14, schools, portraitCrop, 3);

  const mosaic: Poster[] = [];
  let mosaicSlots = placeMosaic(MOSAIC_SLOTS.length);
  for (let pass = 0; pass < 2; pass += 1) {
    mosaic.length = 0;
    const local = new Set(blocked);
    for (let index = 0; index < mosaicSlots.length; index += 1) {
      const slot = mosaicSlots[index];
      const hit = best(pool, local, (image) => mosaicCrop(image, slot.width, slot.height));
      if (!hit) continue;
      local.add(keyOf(hit.image.imageUrl));
      mosaic.push(poster(hit.image, hit.crop, 500 + mosaic.length));
    }
    const refit = placeMosaic(mosaic.length);
    const same =
      refit.length === mosaicSlots.length &&
      refit.every((slot, index) => slot.width === mosaicSlots[index]?.width && slot.height === mosaicSlots[index]?.height);
    mosaicSlots = refit;
    if (same || mosaic.length === 0) break;
  }
  for (const event of mosaic) {
    if (event.imageUrl) blocked.add(keyOf(event.imageUrl));
  }
  const fittedSlots = mosaicSlots;

  const schoolRows = schools.map((schoolId) => {
    const seen = new Set(blocked);
    const fits = pool
      .filter((image) => image.schoolId === schoolId)
      .map((image) => ({ image, crop: landscapeCrop(image) }))
      .filter((item): item is { image: MeasuredImage; crop: Crop } => Boolean(item.crop))
      .sort((a, b) => b.crop.score - a.crop.score)
      .filter((item) => {
        const key = keyOf(item.image.imageUrl);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    const ordered = reorderByCap(fits, (item) => item.image.category || "other", 2);
    const events = ordered.map((item, index) => {
      blocked.add(keyOf(item.image.imageUrl));
      return poster(item.image, item.crop, 800 + index);
    });
    if (events.length < 10) {
      const have = new Set(events.map((event) => keyOf(event.creditUrl || event.url)));
      for (const embed of embeds.filter((item) => item.schoolId === schoolId)) {
        if (events.length >= 12) break;
        if (have.has(keyOf(embed.pageUrl))) continue;
        have.add(keyOf(embed.pageUrl));
        events.push(poster({ ...blankImage(embed), schoolId: embed.schoolId, category: embed.category, credit: embed.credit, pageUrl: embed.pageUrl, imageUrl: embed.pageUrl }, null, 900 + events.length, embed.embedHtml));
      }
    }
    return { id: schoolId, events };
  });

  return {
    hero: heroHit ? poster(heroHit.image, heroHit.crop, 1) : null,
    feature: featureHit ? poster(featureHit.image, featureHit.crop, 2) : null,
    forYou,
    trending,
    mosaic,
    mosaicSlots: fittedSlots,
    schools: schoolRows,
    used: [...blocked],
  };
}

function blankImage(embed: EmbedCover): MeasuredImage {
  return {
    schoolId: embed.schoolId,
    imageUrl: embed.pageUrl,
    pageUrl: embed.pageUrl,
    credit: embed.credit,
    category: embed.category,
    width: 0,
    height: 0,
    laplacian: 0,
    blockiness: 0,
    luma: 0,
    saturation: 0,
    faces: [],
    people: [],
    reject: "embed",
  };
}

export function schoolStats(images: MeasuredImage[], usedUrls: string[]): SchoolStat[] {
  const used = new Set(usedUrls.map(keyOf));
  const schools = [...new Set(images.map((image) => image.schoolId))];
  return schools.sort().map((schoolId) => {
    const rows = images.filter((image) => image.schoolId === schoolId);
    const rejectedBy: Record<string, number> = {};
    let rejected = 0;
    let usedCount = 0;
    for (const image of rows) {
      if (image.reject) {
        rejected += 1;
        rejectedBy[image.reject] = (rejectedBy[image.reject] ?? 0) + 1;
      } else if (used.has(keyOf(image.imageUrl))) {
        usedCount += 1;
      } else {
        rejectedBy.held = (rejectedBy.held ?? 0) + 1;
      }
    }
    return { schoolId, measured: rows.length, rejected, used: usedCount, rejectedBy };
  });
}
