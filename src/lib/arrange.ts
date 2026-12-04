import { getDb } from "./db";
import type { Poster } from "./poster";
import type { ImageKind } from "./photo-kind";

export type Cover = {
  schoolId: string;
  imageUrl: string;
  pageUrl: string;
  credit: string | null;
  source: string;
  category: string | null;
};

export function loadKinds(): Map<string, ImageKind> {
  const rows = getDb().prepare("SELECT image_url, kind FROM image_kinds").all() as { image_url: string; kind: ImageKind }[];
  return new Map(rows.map((row) => [row.image_url, row.kind]));
}

export function loadCovers(): Cover[] {
  return getDb()
    .prepare("SELECT school_id AS schoolId, image_url AS imageUrl, page_url AS pageUrl, credit, source, category FROM school_covers")
    .all() as Cover[];
}

export function tagKinds(events: Poster[], kinds: Map<string, ImageKind>): Poster[] {
  return events.map((event) => ({
    ...event,
    imageKind: event.imageUrl ? (kinds.get(event.imageUrl) ?? "photo") : undefined,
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

function applyCover(event: Poster, cover: Cover): Poster {
  const instagram = cover.source === "instagram";
  return {
    ...event,
    imageUrl: cover.imageUrl,
    imageKind: "photo",
    credit: instagram ? cover.credit : cover.credit,
    creditUrl: cover.pageUrl,
    embedHtml: null,
  };
}

/** For You, Trending, and the mosaic: photographs only, borrowing a school photo when the listing is a flyer. */
export function photosOnly(events: Poster[], covers: Cover[]): Poster[] {
  const used = new Set<string>();
  const cursor = new Map<string, number>();
  const chosen: Poster[] = [];
  for (const event of events) {
    if (event.imageUrl && event.imageKind !== "flyer" && !used.has(event.imageUrl)) {
      used.add(event.imageUrl);
      chosen.push(event);
      continue;
    }
    const cover = takeCover(covers, event.schoolId, event.category, used, cursor);
    if (cover?.imageUrl) chosen.push(applyCover(event, cover));
  }
  return chosen;
}

/** School rows: real photos first. A school with only flyers borrows campus photos, rotated so neighbors differ. */
export function photosFirst(events: Poster[], covers: Cover[]): Poster[] {
  const photos = events.filter((event) => event.imageUrl && event.imageKind !== "flyer");
  const rest = events.filter((event) => !event.imageUrl || event.imageKind === "flyer");
  if (photos.length >= 6) return [...photos, ...rest];
  const schoolId = events[0]?.schoolId;
  const pool = covers.filter((cover) => cover.schoolId === schoolId);
  if (pool.length === 0) return [...photos, ...rest];
  let previous = "";
  const filled = rest.map((event, index) => {
    let cover = pool[index % pool.length];
    if (cover.imageUrl === previous && pool.length > 1) cover = pool[(index + 1) % pool.length];
    previous = cover.imageUrl;
    return applyCover(event, cover);
  });
  return [...photos, ...filled];
}

export function coverPosters(schoolId: string, schoolName: string, covers: Cover[]): Poster[] {
  const pool = covers.filter((cover) => cover.schoolId === schoolId && cover.imageUrl);
  const count = pool.length === 0 ? 0 : Math.max(8, pool.length);
  return Array.from({ length: count }, (_, index) => {
    const cover = pool[index % pool.length];
    return {
      id: -1000 - index,
      title: cover.credit || schoolName,
      imageUrl: cover.imageUrl,
      videoUrl: null,
      schoolId,
      schoolName,
      schoolShort: schoolName,
      region: "pioneer-valley",
      when: "",
      startMs: 0,
      location: null,
      description: null,
      category: cover.category,
      url: cover.pageUrl,
      registrationUrl: null,
      online: false,
      imageKind: "photo" as const,
      credit: cover.credit,
      creditUrl: cover.pageUrl,
    };
  });
}
