import { colorfulness, fillCrop, hasPeople, heroCrop, isPosedPortrait, isPublication, landscapeCrop, mosaicCrop, portraitCrop, sceneCrop, type Crop, type MeasuredImage } from "./crop";
import { TILES } from "./slots";
import { MOSAIC_SLOTS, placeMosaic, type PlacedSlot } from "./mosaic-layout";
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
  const flickr = Boolean(image?.credit && /on Flickr$/i.test(image.credit));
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
    credit: embedHtml || flickr ? image?.credit ?? null : null,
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
    /soccer|basket|hockey|lacrosse|volleyball|baseball|softball|tennis|swim|track|xc_|athlet|football|cheer|pom-?pom|gridiron|kickoff|touchdown|tailgate|field%20hockey|wbb|mbb|tbb|wsoc|msoc|lax|intramural|bb_|gameaction|mediaday|nakamura_action|ami_running|gosmithbears|smithpioneers|amherstathletics|athletics\.amherst|athletics\.mtholyoke|hampshireathletics|umassathletics/.test(hay)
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
): Poster[] {
  const chosen: Poster[] = [];
  let guard = 0;
  while (chosen.length < count && guard < count * 8) {
    guard += 1;
    let added = false;
    for (let index = 0; index < schools.length && chosen.length < count; index += 1) {
      const schoolId = schools[(index + offset) % schools.length];
      const pool = images.filter((image) => image.schoolId === schoolId);
      const hit = best(pool, blocked, hashes, score);
      if (!hit) continue;
      claim(hit.image, blocked, hashes);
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
  const featureHit = best(pool, blocked, hashes, (image) => {
    if (isPublication(image) || !hasPeople(image)) return null;
    const crop = relaxedHero(image) ?? fillCrop(image, TILES.hero);
    if (!crop) return null;
    const hay = `${image.category ?? ""} ${image.imageUrl} ${image.pageUrl}`;
    const festival = /holi|homecoming|commencement|festival|illumination|parade|orientation/i.test(hay)
      ? 12
      : /celebrat|ribbon|convocation/i.test(hay)
        ? 3
        : 0;
    const athletic = isAthletics(image) ? -6 : 0;
    const crowd = image.faces.length + image.people.length >= 4 ? 2.5 : 0;
    const bright = image.saturation >= 55 && image.luma >= 80 ? 1.5 : 0;
    return { ...crop, score: crop.score + festival + athletic + crowd + bright };
  });
  if (featureHit) claim(featureHit.image, blocked, hashes);
  const mosaic: Poster[] = [];
  let mosaicSlots = placeMosaic(MOSAIC_SLOTS.length);
  for (let pass = 0; pass < 2; pass += 1) {
    mosaic.length = 0;
    const local = new Set(blocked);
    const localHashes = new Set(hashes);
    for (let index = 0; index < mosaicSlots.length; index += 1) {
      const slot = mosaicSlots[index];
      const fit = (image: MeasuredImage) => {
        if (isPublication(image) || !hasPeople(image)) return null;
        const crop = mosaicCrop(image, slot.width, slot.height) ?? fillCrop(image, TILES.portrait);
        if (!crop) return null;
        const hay = `${image.category ?? ""} ${image.imageUrl} ${image.pageUrl}`;
        const life = /dance|concert|perform|party|graduat|stage|recital|celebrat|commencement|theater|theatre|holi/i.test(hay) ? 14 : 0;
        const athletic = isAthletics(image) ? -8 : 0;
        const posed = isPosedPortrait(image) ? -12 : 0;
        return { ...crop, score: crop.score + life + athletic + posed };
      };
      const hit = best(pool, local, localHashes, fit);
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
  const warmth = (image: MeasuredImage) => {
    const posed = isPosedPortrait(image) ? -80 : 0;
    const athletic = isAthletics(image) ? -60 : 0;
    const together = image.faces.length >= 2 || image.people.length >= 2 ? 16 : 0;
    const daylight = image.luma > 85 && image.luma < 165 ? 8 : 0;
    const repost = image.width <= 720 && Math.abs(image.width - image.height) < 48 ? -55 : 0;
    return colorfulness(image) + image.saturation * 0.45 + daylight + together * 0.45 + posed + athletic + repost;
  };
  const rankPortrait = (image: MeasuredImage, warm = false) => {
    if (isPublication(image) || !hasPeople(image)) return null;
    const crop = portraitCrop(image, undefined, true);
    if (!crop) return null;
    const athletic = isAthletics(image) ? -8 : 0;
    const posed = isPosedPortrait(image) ? -6 : 0;
    const glow = warm ? warmth(image) / 20 : 0;
    return { ...crop, score: crop.score + athletic + posed + glow };
  };
  const trending = takeMany(pool, blocked, hashes, 14, schools, (image) => rankPortrait(image, false), 3);
  const warmRanked = pool
    .map((image) => ({ image, crop: rankPortrait(image, true) }))
    .filter((item): item is { image: MeasuredImage; crop: Crop } => Boolean(item.crop))
    .sort((a, b) => warmth(b.image) - warmth(a.image));
  const forYouFilled: Poster[] = [];
  const perSchool = new Map<string, number>();
  for (const item of warmRanked) {
    if (forYouFilled.length >= 14) break;
    if (blocked.has(keyOf(item.image.imageUrl)) || hashesClose(item.image.hash, hashes)) continue;
    const used = perSchool.get(item.image.schoolId) ?? 0;
    if (used >= 4) continue;
    claim(item.image, blocked, hashes);
    perSchool.set(item.image.schoolId, used + 1);
    forYouFilled.push(poster(item.image, item.crop, forYouFilled.length));
  }
  const schoolRows = schools.map((schoolId) => {
    const seen = new Set(blocked);
    const seenHashes = new Set(hashes);
    const fits = pool
      .filter((image) => image.schoolId === schoolId && !isPublication(image) && hasPeople(image))
      .map((image) => {
        const crop = landscapeCrop(image) ?? sceneCrop(image) ?? fillCrop(image, TILES.landscape);
        return crop ? { image, crop } : null;
      })
      .filter((item): item is { image: MeasuredImage; crop: Crop } => Boolean(item))
      .sort((a, b) => {
        const athletic = Number(isAthletics(a.image)) - Number(isAthletics(b.image));
        if (athletic !== 0) return athletic;
        return b.crop.score - a.crop.score;
      })
      .filter((item) => {
        const key = keyOf(item.image.imageUrl);
        if (seen.has(key) || hashesClose(item.image.hash, seenHashes)) return false;
        seen.add(key);
        if (item.image.hash) seenHashes.add(item.image.hash);
        return true;
      });
    const nonAthletic = fits.filter((item) => !isAthletics(item.image));
    const athletic = fits.filter((item) => isAthletics(item.image));
    const ordered = nonAthletic.slice(0, 12);
    for (const item of athletic) {
      if (ordered.length >= 12) break;
      const sports = ordered.filter((picked) => isAthletics(picked.image)).length;
      if (sports >= 2 && ordered.length >= 10) break;
      ordered.push(item);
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
