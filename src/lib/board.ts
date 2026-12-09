import { heroCrop, isPlainHeadshot, isPosedPortrait, isPublication, landscapeCrop, mosaicCrop, portraitCrop, sceneCrop, type Crop, type MeasuredImage } from "./crop";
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

function hamming(a: string, b: string): number {
  if (a.length !== b.length) return 64;
  let bits = 0;
  for (let i = 0; i < a.length; i += 1) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      bits += x & 1;
      x >>= 1;
    }
  }
  return bits;
}

function hashesClose(hash: string | null | undefined, seen: Set<string>): boolean {
  if (!hash) return false;
  for (const other of seen) {
    if (hamming(hash, other) <= 8) return true;
  }
  return false;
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
  hashes: Set<string>,
  score: (image: MeasuredImage) => Crop | null,
): { image: MeasuredImage; crop: Crop } | null {
  let winner: { image: MeasuredImage; crop: Crop } | null = null;
  for (const image of images) {
    if (blocked.has(keyOf(image.imageUrl)) || hashesClose(image.hash, hashes)) continue;
    const crop = score(image);
    if (!crop) continue;
    if (!winner || crop.score > winner.crop.score) winner = { image, crop };
  }
  return winner;
}

function claim(image: MeasuredImage, blocked: Set<string>, hashes: Set<string>) {
  blocked.add(keyOf(image.imageUrl));
  if (image.hash) hashes.add(image.hash);
}

function isAthletics(image: MeasuredImage): boolean {
  const hay = `${image.category ?? ""} ${image.imageUrl} ${image.pageUrl}`.toLowerCase();
  return (
    image.category === "sports" ||
    /soccer|basket|hockey|lacrosse|volleyball|baseball|softball|tennis|swim|track|xc_|athlet|field%20hockey|wbb|mbb|tbb|wsoc|msoc|lax|intramural|bb_|gameaction|mediaday|nakamura_action|ami_running|gosmithbears|smithpioneers|amherstathletics|athletics\.amherst|athletics\.mtholyoke|hampshireathletics|umassathletics/.test(hay)
  );
}

function takeMany(
  images: MeasuredImage[],
  blocked: Set<string>,
  hashes: Set<string>,
  count: number,
  schools: string[],
  score: (image: MeasuredImage) => Crop | null,
  offset = 0,
  plainCap = 1,
  athleticCap = 3,
): Poster[] {
  const chosen: Poster[] = [];
  let plain = 0;
  let athletic = 0;
  let guard = 0;
  while (chosen.length < count && guard < count * 6) {
    guard += 1;
    let added = false;
    for (let index = 0; index < schools.length && chosen.length < count; index += 1) {
      const schoolId = schools[(index + offset) % schools.length];
      const pool = images.filter((image) => image.schoolId === schoolId);
      const hit = best(pool, blocked, hashes, (image) => {
        if (plain >= plainCap && (isPlainHeadshot(image) || isPosedPortrait(image))) return null;
        if (athletic >= athleticCap && isAthletics(image)) return null;
        return score(image);
      });
      if (!hit) continue;
      claim(hit.image, blocked, hashes);
      if (isPlainHeadshot(hit.image) || isPosedPortrait(hit.image)) plain += 1;
      if (isAthletics(hit.image)) athletic += 1;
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

export function arrangeBoard(images: MeasuredImage[], region: string, _embeds: EmbedCover[] = []): Arranged {
  const schools = schoolsFor(region);
  const pool = images.filter((image) => schools.includes(image.schoolId));
  const blocked = new Set<string>();
  const hashes = new Set<string>();
  const strictHero = (image: MeasuredImage) => heroCrop(image, undefined, true);
  const relaxedHero = (image: MeasuredImage) => heroCrop(image, undefined, false);
  const huddle = pool.find((image) => /menssoccerpointer\.(jpe?g|webp)$/i.test(image.imageUrl.split("?")[0]));
  const huddleCrop = huddle ? relaxedHero(huddle) : null;
  const heroHit =
    huddle && huddleCrop
      ? { image: huddle, crop: huddleCrop }
      : (best(pool, blocked, hashes, strictHero) ?? best(pool, blocked, hashes, relaxedHero));
  if (heroHit) claim(heroHit.image, blocked, hashes);
  const featureHit =
    best(pool, blocked, hashes, (image) => (isPublication(image) || isAthletics(image) ? null : relaxedHero(image))) ??
    best(pool, blocked, hashes, (image) => (isPublication(image) ? null : relaxedHero(image)));
  if (featureHit) claim(featureHit.image, blocked, hashes);
  const mosaic: Poster[] = [];
  let mosaicSlots = placeMosaic(MOSAIC_SLOTS.length);
  for (let pass = 0; pass < 2; pass += 1) {
    mosaic.length = 0;
    const local = new Set(blocked);
    const localHashes = new Set(hashes);
    for (let index = 0; index < mosaicSlots.length; index += 1) {
      const slot = mosaicSlots[index];
      const fit = (image: MeasuredImage) => mosaicCrop(image, slot.width, slot.height);
      const performance = (image: MeasuredImage) =>
        /dance|concert|perform|party|graduat|festival|stage|recital|celebrat|commencement|theater|theatre|boom|crowd/i.test(
          `${image.category ?? ""} ${image.imageUrl} ${image.pageUrl}`,
        );
      const eligible = (image: MeasuredImage) => !isAthletics(image) && !isPosedPortrait(image) && !isPublication(image);
      const hit =
        best(pool, local, localHashes, (image) => (eligible(image) && performance(image) ? fit(image) : null)) ??
        best(pool, local, localHashes, (image) =>
          eligible(image) && (image.people.length >= 2 || image.faces.length >= 2) ? fit(image) : null,
        );
      if (!hit) continue;
      claim(hit.image, local, localHashes);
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
    const source = pool.find((image) => event.imageUrl && keyOf(image.imageUrl) === keyOf(event.imageUrl));
    if (source?.hash) hashes.add(source.hash);
  }
  const fittedSlots = mosaicSlots;
  const reserved = new Set<string>();
  for (const schoolId of schools) {
    const scenes = pool.filter((image) => image.schoolId === schoolId && (landscapeCrop(image) || sceneCrop(image)));
    if (scenes.length < 6) {
      for (const image of scenes) {
        if (portraitCrop(image) || portraitCrop(image, undefined, true)) continue;
        reserved.add(keyOf(image.imageUrl));
      }
    }
  }
  const portraitOnly = (image: MeasuredImage) => {
    if (reserved.has(keyOf(image.imageUrl)) || isPublication(image)) return null;
    if (/dining|conference|symposium|laboratory|headshot/i.test(`${image.imageUrl} ${image.pageUrl}`)) return null;
    return portraitCrop(image);
  };
  const loosePortrait = (image: MeasuredImage) => {
    if (isAthletics(image) || reserved.has(keyOf(image.imageUrl)) || isPublication(image) || isPosedPortrait(image)) return null;
    if (/sepia|vintage|archiv|histor|fitch|18\d\d|housing|campus-beauty|aerial|drone|dining|conference|symposium|laboratory/i.test(image.imageUrl)) return null;
    return portraitCrop(image, undefined, true);
  };
  const strictTrending = takeMany(pool, blocked, hashes, 14, schools, portraitOnly, 3, 2, 0);
  const trending =
    strictTrending.length >= 14
      ? strictTrending
      : [...strictTrending, ...takeMany(pool, blocked, hashes, 14 - strictTrending.length, schools, loosePortrait, 1, 0, 0)];
  const forYou = takeMany(pool, blocked, hashes, 14, schools, portraitOnly, 0, 2, 0);
  const forYouFilled =
    forYou.length >= 14 ? forYou : [...forYou, ...takeMany(pool, blocked, hashes, 14 - forYou.length, schools, loosePortrait, 2, 0, 0)];
  const preferScene = (a: { image: MeasuredImage; crop: Crop }, b: { image: MeasuredImage; crop: Crop }) => {
    const ap = portraitCrop(a.image) ? 1 : 0;
    const bp = portraitCrop(b.image) ? 1 : 0;
    if (ap !== bp) return ap - bp;
    return b.crop.score - a.crop.score;
  };
  const schoolRows = schools.map((schoolId) => {
    const seen = new Set(blocked);
    const seenHashes = new Set(hashes);
    const fits = pool
      .filter((image) => image.schoolId === schoolId)
      .map((image) => ({ image, crop: landscapeCrop(image) }))
      .filter((item): item is { image: MeasuredImage; crop: Crop } => Boolean(item.crop) && !isPublication(item.image))
      .sort(preferScene)
      .filter((item) => {
        const key = keyOf(item.image.imageUrl);
        if (seen.has(key) || hashesClose(item.image.hash, seenHashes)) return false;
        seen.add(key);
        if (item.image.hash) seenHashes.add(item.image.hash);
        return true;
      });
    const ranked = reorderByCap(fits, (item) => item.image.category || "other", 2);
    const scenes = ranked.filter((item) => !isAthletics(item.image));
    const sports = ranked.filter((item) => isAthletics(item.image)).slice(0, 2);
    const ordered = [...scenes, ...sports];
    if (ordered.length < 10) {
      const extra = pool
        .filter((image) => image.schoolId === schoolId)
        .map((image) => ({ image, crop: sceneCrop(image) }))
        .filter((item): item is { image: MeasuredImage; crop: Crop } => Boolean(item.crop) && !isPublication(item.image))
        .sort(preferScene);
      for (const item of extra) {
        if (ordered.length >= 12) break;
        const athleticCount = ordered.filter((picked) => isAthletics(picked.image)).length;
        if (isAthletics(item.image) && athleticCount >= 2) continue;
        if (isPublication(item.image)) continue;
        const key = keyOf(item.image.imageUrl);
        if (seen.has(key) || hashesClose(item.image.hash, seenHashes)) continue;
        seen.add(key);
        if (item.image.hash) seenHashes.add(item.image.hash);
        ordered.push(item);
      }
    }
    const events = ordered.map((item, index) => {
      claim(item.image, blocked, hashes);
      return poster(item.image, item.crop, 800 + index);
    });
    return { id: schoolId, events };
  });
  return {
    hero: heroHit ? poster(heroHit.image, heroHit.crop, 1) : null,
    feature: featureHit ? poster(featureHit.image, featureHit.crop, 2) : null,
    forYou: forYouFilled,
    trending,
    mosaic,
    mosaicSlots: fittedSlots,
    schools: schoolRows,
    used: [...blocked],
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
