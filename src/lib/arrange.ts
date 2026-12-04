import { getDb } from "./db";
import type { Poster } from "./poster";
import { eventTypeId } from "./poster";
import type { ImageKind } from "./photo-kind";

export type Cover = {
  schoolId: string;
  imageUrl: string;
  pageUrl: string;
  credit: string | null;
  source: string;
  category: string | null;
  embedHtml?: string | null;
  focalX?: number | null;
  focalY?: number | null;
  luma?: number | null;
  widthPx?: number | null;
  energy?: number | null;
};

export function loadKinds(): Map<string, ImageKind> {
  const rows = getDb().prepare("SELECT image_url, kind FROM image_kinds").all() as { image_url: string; kind: ImageKind }[];
  return new Map(rows.map((row) => [row.image_url, row.kind]));
}

export function loadCovers(): Cover[] {
  return getDb()
    .prepare(
      `SELECT school_id AS schoolId, image_url AS imageUrl, page_url AS pageUrl, credit, source, category,
              focal_x AS focalX, focal_y AS focalY, luma, width_px AS widthPx, energy
       FROM school_covers`,
    )
    .all() as Cover[];
}

export function tagKinds(events: Poster[], kinds: Map<string, ImageKind>): Poster[] {
  return events.map((event) => ({
    ...event,
    imageKind: event.imageUrl ? (kinds.get(event.imageUrl) ?? "excluded") : "excluded",
  }));
}

function takeCover(covers: Cover[], schoolId: string, category: string | null, used: Set<string>, cursor: Map<string, number>): Cover | null {
  const pool = covers.filter((cover) => cover.schoolId === schoolId && !used.has(cover.imageUrl));
  if (pool.length === 0) return null;
  const ranked = [...pool].sort((a, b) => Number(b.category && category && b.category === category) - Number(a.category && category && a.category === category));
  const index = cursor.get(schoolId) ?? 0;
  const cover = ranked[index % ranked.length];
  cursor.set(schoolId, index + 1);
  if (cover) used.add(cover.imageUrl);
  return cover ?? null;
}

function positionOf(cover: Cover): string {
  return `${cover.focalX ?? 50}% ${cover.focalY ?? 34}%`;
}

function applyCover(event: Poster, cover: Cover): Poster {
  const instagram = cover.source === "instagram" && Boolean(cover.embedHtml);
  return {
    ...event,
    imageUrl: instagram ? cover.pageUrl : cover.imageUrl,
    imageKind: "photo",
    credit: instagram ? cover.credit : null,
    creditUrl: instagram ? cover.pageUrl : cover.pageUrl,
    embedHtml: instagram ? cover.embedHtml ?? null : null,
    objectPosition: positionOf(cover),
    category: event.category ?? cover.category,
  };
}

function canon(url: string): string {
  return url.split("?")[0].replace(/\/+$/, "");
}

/** Map a listing onto the hand-checked cover categories. */
export function categoryOf(event: Poster | undefined): string {
  if (!event) return "campus";
  const hay = `${event.category ?? ""} ${event.title} ${event.description ?? ""}`;
  if (/\b(sport|athletic|soccer|basketball|football|hockey|lacrosse|volleyball|game|match|intramural)\b/i.test(hay)) return "sports";
  const type = eventTypeId(event);
  if (type === "art" || type === "music" || type === "dance" || type === "fashion") return "arts/performance";
  if (/\b(concert|recital|theatre|theater|performance|gallery|museum|exhibit|film|cinema)\b/i.test(hay)) return "arts/performance";
  if (type === "academics" || /\b(lecture|seminar|colloquium|symposium|research|professor|academic)\b/i.test(hay)) return "academic";
  if (type === "party" || type === "food" || type === "networking" || type === "chill") return "social";
  if (/\b(party|social|festival|mixer|community|celebration|friends)\b/i.test(hay)) return "social";
  if (/\bcampus\b/i.test(hay)) return "campus";
  if (event.category && ["campus", "social", "academic", "other", "sports", "arts/performance"].includes(event.category)) return event.category;
  return "other";
}

/**
 * Next cover for this school. An event that already names one of the posts wins.
 * Otherwise the earliest remaining post in the same category, then any other post.
 * The previous card's post is never chosen, so neighbors do not repeat.
 */
function chooseCover(pool: Cover[], category: string, previous: string | null, uses: Map<string, number>, _schoolId: string, event?: Poster): Cover | null {
  if (pool.length === 0) return null;
  const keyOf = (cover: Cover) => canon(cover.imageUrl || cover.pageUrl);
  const prev = previous ? canon(previous) : null;
  if (event) {
    const hay = `${event.url}\n${event.registrationUrl ?? ""}\n${event.description ?? ""}`;
    const named = pool.find((cover) => hay.includes(canon(cover.pageUrl)) && canon(cover.pageUrl) !== prev);
    if (named) {
      uses.set(keyOf(named), (uses.get(keyOf(named)) ?? 0) + 1);
      return named;
    }
  }
  const options = pool.filter((cover) => keyOf(cover) !== prev);
  if (options.length === 0) return null;
  const rank = (cover: Cover) => {
    const same = cover.category === category ? 0 : 1;
    const used = uses.get(keyOf(cover)) ?? 0;
    return same * 1000 + used * 100 - (cover.energy ?? 0);
  };
  options.sort((a, b) => rank(a) - rank(b));
  const cover = options[0];
  uses.set(keyOf(cover), (uses.get(keyOf(cover)) ?? 0) + 1);
  return cover;
}

function blankPoster(cover: Cover, index: number): Poster {
  return {
    id: -3000 - index,
    title: cover.credit || cover.schoolId,
    imageUrl: null,
    videoUrl: null,
    schoolId: cover.schoolId,
    schoolName: cover.credit || cover.schoolId,
    schoolShort: cover.schoolId,
    region: "pioneer-valley",
    when: "",
    startMs: 0,
    location: null,
    description: null,
    category: cover.category,
    url: cover.pageUrl,
    registrationUrl: null,
    online: false,
  };
}

function uniquePhotos(events: Poster[], used: Set<string>): Poster[] {
  const photos: Poster[] = [];
  for (const event of events) {
    if (!event.imageUrl || event.imageKind !== "photo" || used.has(event.imageUrl)) continue;
    used.add(event.imageUrl);
    photos.push(event);
  }
  return photos;
}

function coverIsPhoto(cover: Cover, kinds: Map<string, ImageKind>): boolean {
  return kinds.get(cover.imageUrl) === "photo";
}

const VALLEY = ["amherst", "mtholyoke", "smith", "hampshire", "umass"];
const BOSTON = ["mit", "harvard", "bu", "northeastern"];

function pagePhotos(covers: Cover[], schoolId?: string): Cover[] {
  return covers.filter((cover) => cover.source !== "instagram" && cover.imageUrl && (!schoolId || cover.schoolId === schoolId));
}

function instagramPool(covers: Cover[], schoolId?: string): Cover[] {
  return covers.filter((cover) => cover.source === "instagram" && cover.embedHtml && (!schoolId || cover.schoolId === schoolId));
}

/** For You and Trending: 12 people/scene covers, edge to edge, no neighbor repeats. */
export function photosOnly(preferred: Poster[], backup: Poster[], covers: Cover[], kinds: Map<string, ImageKind>, offset = 0): Poster[] {
  const region = preferred[0]?.region || backup[0]?.region || "pioneer-valley";
  const schools = region === "boston" ? BOSTON : VALLEY;
  const pages = pagePhotos(covers)
    .filter((cover) => schools.includes(cover.schoolId))
    .sort((a, b) => (b.energy ?? 0) - (a.energy ?? 0));
  const ig = (pages.length >= 8 ? pages : instagramPool(covers).filter((cover) => schools.includes(cover.schoolId)));
  const hints = [...preferred, ...backup];
  const cursors = new Map<string, number>();
  const chosen: Poster[] = [];
  let previous: string | null = null;
  let guard = 0;
  while (chosen.length < 13 && guard < 48) {
    guard += 1;
    let added = false;
    for (let index = 0; index < schools.length; index++) {
      const schoolId = schools[(index + offset) % schools.length];
      const hint = hints[chosen.length % Math.max(hints.length, 1)];
      const cover = chooseCover(ig.filter((item) => item.schoolId === schoolId), categoryOf(hint), previous, cursors, schoolId, hint);
      if (!cover || !hint) continue;
      chosen.push(applyCover({ ...hint, schoolId }, cover));
      previous = cover.imageUrl || cover.pageUrl;
      added = true;
      if (chosen.length >= 13) break;
    }
    if (!added) break;
  }
  if (chosen.length < 13) {
    const used = new Set(chosen.map((event) => event.imageUrl).filter(Boolean) as string[]);
    for (const event of uniquePhotos([...preferred, ...backup], used)) {
      if (chosen.length >= 13) break;
      if (event.imageUrl && canon(event.imageUrl) === (previous ? canon(previous) : "")) continue;
      chosen.push(event);
      previous = event.imageUrl;
    }
    for (const cover of covers) {
      if (chosen.length >= 13) break;
      if (cover.source === "instagram" || !coverIsPhoto(cover, kinds)) continue;
      if (!schools.includes(cover.schoolId) || (previous && canon(cover.imageUrl) === canon(previous))) continue;
      const hint = hints[0];
      if (!hint) break;
      chosen.push(applyCover({ ...hint, schoolId: cover.schoolId }, cover));
      previous = cover.imageUrl;
    }
  }
  if (chosen.length === 0) return [];
  const filled = [...chosen];
  while (filled.length < 13) {
    const last = filled[filled.length - 1];
    const next = chosen.find((event) => (event.creditUrl || event.imageUrl) !== (last?.creditUrl || last?.imageUrl)) ?? chosen[filled.length % chosen.length];
    filled.push(next);
  }
  return filled.slice(0, 13);
}

/**
 * School rows use a post that matches the event when one is named, otherwise
 * that school's next photo in a similar category. A flyer is used only when
 * the row would still have fewer than 8 pictures.
 */
export function photosFirst(events: Poster[], covers: Cover[], kinds: Map<string, ImageKind>, schoolId?: string): Poster[] {
  const pages = pagePhotos(covers, schoolId).sort((a, b) => (b.energy ?? 0) - (a.energy ?? 0));
  const pool = pages.length ? pages : instagramPool(covers, schoolId);
  const cursors = new Map<string, number>();
  const row: Poster[] = [];
  let previous: string | null = null;
  const push = (cover: Cover, event: Poster | undefined) => {
    const base = event ?? blankPoster(cover, row.length);
    row.push(applyCover({ ...base, schoolId: cover.schoolId }, cover));
    previous = cover.imageUrl || cover.pageUrl;
  };
  if (events.length === 0 && schoolId) {
    const count = Math.max(8, Math.min(12, pool.length));
    for (let index = 0; index < count; index++) {
      const cover = chooseCover(pool, index % 2 === 0 ? "campus" : "social", previous, cursors, schoolId);
      if (!cover) break;
      push(cover, undefined);
    }
  } else {
    for (const event of events) {
      if (row.length >= 12) break;
      const schoolPool = pool.filter((cover) => cover.schoolId === event.schoolId);
      const cover = chooseCover(schoolPool, categoryOf(event), previous, cursors, event.schoolId, event);
      if (cover) push(cover, event);
    }
  }
  const fillerSchool = schoolId ?? events[0]?.schoolId;
  while (row.length < 8 && fillerSchool) {
    const cover = chooseCover(pool.filter((item) => item.schoolId === fillerSchool), "campus", previous, cursors, fillerSchool);
    if (!cover) break;
    push(cover, events[0]);
  }
  if (row.length < 8 && events[0]) {
    for (const cover of covers) {
      if (row.length >= 8) break;
      if (cover.source === "instagram" || cover.schoolId !== fillerSchool || !coverIsPhoto(cover, kinds)) continue;
      if (previous && canon(cover.imageUrl) === canon(previous)) continue;
      row.push(applyCover(events[0], cover));
      previous = cover.imageUrl;
    }
    const seen = new Set<string>();
    for (const event of events) {
      if (row.length >= 8) break;
      if (event.imageKind !== "flyer" || !event.imageUrl || seen.has(event.imageUrl)) continue;
      if (previous && canon(event.imageUrl) === canon(previous)) continue;
      seen.add(event.imageUrl);
      row.push(event);
      previous = event.imageUrl;
    }
  }
  return row;
}

export function coverPosters(schoolId: string, schoolName: string, covers: Cover[]): Poster[] {
  return photosFirst([], covers, new Map(), schoolId).map((event) => ({ ...event, schoolName, title: event.credit || schoolName }));
}
