import { TILES, minCropPixels, mosaicTile, type Box, type TileSpec } from "./slots";

export type MeasuredImage = {
  schoolId: string;
  imageUrl: string;
  pageUrl: string;
  credit: string | null;
  category: string | null;
  width: number;
  height: number;
  laplacian: number;
  blockiness: number;
  luma: number;
  saturation: number;
  faces: Box[];
  people: Box[];
  reject?: string | null;
  /** 64-bit difference hash, hex. Near-duplicates share a small Hamming distance. */
  hash?: string | null;
};

export type Crop = Box & { score: number };

export const LAPLACIAN_MIN = 70;
export const BLOCKINESS_MAX = 1.55;

/**
 * Colorfulness from the measured saturation and how close the frame sits to a mid, warm luma.
 * Grey, dim, and blown-out frames score low. This is the Hasler shape (chroma, pulled down off mid-grey)
 * using the two values the fit file stores.
 */
export function colorfulness(image: { saturation: number; luma: number }): number {
  const sat = Math.max(0, image.saturation);
  const mid = 1 - Math.min(1, Math.abs(image.luma - 118) / 118);
  return sat * (0.4 + 0.6 * mid);
}

/** Posters, book and magazine covers, collages, and other graphics. These never fill a slot. */
export function isPublication(image: { imageUrl: string; pageUrl?: string | null; reject?: string | null }): boolean {
  const hay = `${image.imageUrl} ${image.pageUrl ?? ""}`;
  return (
    image.reject === "collage" ||
    image.reject === "graphic" ||
    /magazine|alummag|collage|montage|commencementposter|yearbook|[_-]cover\b|bookcover|book-cover|book_cover|novel\b|isbn|coverart|sepia|vintage|archiv|flyer|publishes-book|insta\.png|gratitude(?:[\s_%]|%20)+cards|book(?:[\s_%]|%20)+sign|boom[-_]?\d|32688741390/i.test(hay)
  );
}

const HARD_REJECT = new Set(["soft", "blocky", "small", "graphic", "collage"]);

/** Too small, too blurry, or a poster, cover, collage, or graphic. Everything else may fill a slot. */
export function passesHard(image: MeasuredImage): boolean {
  if (image.reject && HARD_REJECT.has(image.reject)) return false;
  if (image.width < 500 || image.height < 400) return false;
  if (image.laplacian > 0 && image.laplacian < LAPLACIAN_MIN) return false;
  if (image.blockiness > 0 && image.blockiness > BLOCKINESS_MAX) return false;
  return !isPublication(image);
}

/** A center crop used when a tighter face crop is not available. Soft taste does not apply here. */
export function fillCrop(image: MeasuredImage, tile: TileSpec): Crop | null {
  if (!passesHard(image)) return null;
  const box = windowFor(image, tile, 0.5, 0.42, 0.42, image.width * 0.92, image.height * 0.92, false);
  if (!box) return null;
  return { ...box, score: candidScore(image) };
}

/** One person, large in the frame and centered: a posed portrait rather than a candid. */
export function isPosedPortrait(image: MeasuredImage): boolean {
  if (image.faces.length === 0) return false;
  const faces = [...image.faces].sort((a, b) => area(b) - area(a));
  const face = faces[0];
  if (area(face) < 0.012) return false;
  if (faces[1] && area(faces[1]) > area(face) * 0.45) return false;
  const centerX = face.x + face.w / 2;
  return centerX > 0.28 && centerX < 0.72;
}

export function candidScore(image: MeasuredImage): number {
  const hay = `${image.category ?? ""} ${image.imageUrl} ${image.pageUrl}`;
  const multi = image.people.length >= 2 || image.faces.length >= 2 ? 3.2 : 0;
  const empty = image.faces.length === 0 && image.people.length === 0 ? -4 : 0;
  const posed = isPosedPortrait(image) || isPlainHeadshot(image) ? -4.5 : 0;
  const life = /party|food|concert|dance|festival|friend|perform|graduat|stage|crowd|celebrat|outdoor|quad/i.test(hay) ? 2.8 : 0;
  const dull = /lab\b|conference|lecture|headshot|portrait|dining|office|symposium|meeting|seminar/i.test(hay) ? -3.4 : 0;
  return multi + posed + life + dull + empty + colorfulness(image) / 22;
}

/** One face on a dull backdrop: a staff portrait, not a student mid-moment. */
export function isPlainHeadshot(image: MeasuredImage): boolean {
  if (image.faces.length !== 1 || image.people.length > 1) return false;
  if (image.saturation >= 88) return false;
  const face = image.faces[0];
  return face.h >= 0.055 && face.w >= 0.045;
}

/**
 * Someone is actually in the frame. A still life, a logo-sized false face, or a body box
 * with no face (a sculpture, a cake, a wind chime) does not count.
 */
export function hasPeople(image: MeasuredImage): boolean {
  if (image.faces.length >= 2) return true;
  const face = [...image.faces].sort((a, b) => area(b) - area(a))[0];
  if (!face) return false;
  if (image.people.length >= 1 && area(face) >= 0.01) return true;
  return area(face) >= 0.035;
}

/** A face big enough to be a person, or a group the people detector agreed on. Drops poster false-faces. */
function hasPerson(image: MeasuredImage): boolean {
  const face = [...image.faces].sort((a, b) => b.w * b.h - a.w * a.h)[0];
  if (face && face.w * face.h >= 0.008) return true;
  if (image.people.length >= 2) return true;
  if (
    image.people.length >= 1 &&
    image.saturation >= 80 &&
    !/drone|aerial|housing|campus-beauty|guide|callout|founders|mindfulness/i.test(image.imageUrl)
  ) {
    return true;
  }
  return false;
}

export function passesQuality(image: Pick<MeasuredImage, "width" | "height" | "laplacian" | "blockiness" | "reject">): boolean {
  if (image.reject) return false;
  if (image.width < 500 || image.height < 400) return false;
  if (image.laplacian < LAPLACIAN_MIN) return false;
  if (image.blockiness > BLOCKINESS_MAX) return false;
  return true;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function area(box: Box): number {
  return Math.max(0, box.w) * Math.max(0, box.h);
}

function center(box: Box): { x: number; y: number } {
  return { x: box.x + box.w / 2, y: box.y + box.h / 2 };
}

function union(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  const x1 = Math.min(...boxes.map((box) => box.x));
  const y1 = Math.min(...boxes.map((box) => box.y));
  const x2 = Math.max(...boxes.map((box) => box.x + box.w));
  const y2 = Math.max(...boxes.map((box) => box.y + box.h));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

function contains(outer: Box, inner: Box, pad = 0): boolean {
  return inner.x >= outer.x + pad && inner.y >= outer.y + pad && inner.x + inner.w <= outer.x + outer.w - pad && inner.y + inner.h <= outer.y + outer.h - pad;
}

function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** A standing body estimated from a face, used when the person detector missed. */
function bodyFromFace(face: Box): Box {
  const w = clamp(face.w * 2.5, face.w, 0.98);
  const h = clamp(face.h * 6.4, face.h, 0.98);
  const x = clamp(face.x + face.w / 2 - w / 2, 0, 1 - w);
  const y = clamp(face.y - face.h * 0.4, 0, 1 - h);
  return { x, y, w, h };
}

function subjects(image: MeasuredImage): Box[] {
  if (image.people.length > 0) return image.people;
  return image.faces.map(bodyFromFace);
}

/**
 * Largest window of the tile's pixel aspect that fits in the photo,
 * anchored so `focus` (normalized) sits at `anchorY` of the window.
 * Returns null when that window is below the resolution gate.
 */
function windowFor(
  image: MeasuredImage,
  tile: TileSpec,
  focusX: number,
  focusY: number,
  anchorY: number,
  wantW: number,
  wantH: number,
  enforceMin = true,
  gate = 1,
): Box | null {
  const min = minCropPixels(tile);
  let pw = Math.max(wantW, enforceMin ? min.w * gate : 1);
  let ph = pw / tile.aspect;
  const floorH = enforceMin ? Math.max(wantH, min.h * gate) : wantH;
  if (ph < floorH) {
    ph = floorH;
    pw = ph * tile.aspect;
  }
  const fit = Math.min(image.width / pw, image.height / ph, 1);
  pw *= fit;
  ph *= fit;
  if (enforceMin && (pw < min.w * gate - 0.5 || ph < min.h * gate - 0.5)) return null;
  if (pw < 32 || ph < 32) return null;
  const fx = clamp(focusX, 0, 1) * image.width;
  const fy = clamp(focusY, 0, 1) * image.height;
  const left = clamp(fx - pw / 2, 0, image.width - pw);
  const top = clamp(fy - ph * anchorY, 0, image.height - ph);
  return { x: left / image.width, y: top / image.height, w: pw / image.width, h: ph / image.height };
}

/** Extra room around a face so hair and the sides of the head stay inside the tile. */
function paddedFace(face: Box): Box {
  const x = Math.max(0, face.x - face.w * 0.3);
  const y = Math.max(0, face.y - face.h * 0.55);
  const right = Math.min(1, face.x + face.w * 1.3);
  const bottom = Math.min(1, face.y + face.h * 1.2);
  return { x, y, w: Math.max(0.01, right - x), h: Math.max(0.01, bottom - y) };
}

function finish(crop: Box | null, score: number): Crop | null {
  if (!crop) return null;
  return { ...crop, score };
}

/**
 * Tight vertical crop of one or two people, waist-up, face in the upper third.
 * Returns null when the crop would cut a head, leave the person tiny, or be too soft to print.
 */
export function portraitCrop(image: MeasuredImage, tile: TileSpec = TILES.portrait, loose = false): Crop | null {
  if (!passesHard(image) || !hasPeople(image)) return null;
  const faces = [...image.faces].sort((a, b) => area(b) - area(a));
  if (faces.length === 0 || area(faces[0]) < 0.012) return fillCrop(image, tile);
  const primary = [faces[0]];
  if (faces[1]) {
    const gap = Math.hypot(center(faces[0]).x - center(faces[1]).x, center(faces[0]).y - center(faces[1]).y);
    if (area(faces[1]) > area(faces[0]) * 0.35 && gap < 0.42) primary.push(faces[1]);
  }
  const group = union(primary);
  if (!group) return fillCrop(image, tile);

  const focus = center(group);
  const facePxH = group.h * image.height;
  const facePxW = group.w * image.width;
  const wantH = facePxH / 0.18;
  const wantW = Math.max(wantH * tile.aspect, facePxW * 1.15);
  const candidate = windowFor(image, tile, focus.x, focus.y, 0.3, wantW, wantH, !loose);
  if (!candidate || !contains(candidate, group)) return fillCrop(image, tile);
  if (!loose && group.y - candidate.y < 0.03 * candidate.h) return fillCrop(image, tile);
  const cut = faces.filter((face) => !primary.includes(face) && intersects(candidate, face) && !contains(candidate, face));
  if (cut.length > 0) return fillCrop(image, tile);
  const shown = (group.h * image.height) / (candidate.h * image.height);
  if (shown < (loose ? 0.04 : 0.08) || shown > 0.42) return fillCrop(image, tile);
  const balance = 1 - Math.abs(shown - 0.18) / 0.18;
  const score = balance * 3 + candidScore(image) + (primary.length === 2 ? 0.7 : 0);
  return finish(candidate, score) ?? fillCrop(image, tile);
}

/**
 * Medium-wide crop of a crowd, performance, or gathering.
 * A single headshot and a frame where the people are a small speck are rejected.
 */
export function landscapeCrop(image: MeasuredImage, tile: TileSpec = TILES.landscape): Crop | null {
  if (!passesQuality(image)) return null;
  if (!hasPerson(image)) return null;
  const people = subjects(image);
  const faces = image.faces;
  if (people.length === 0 && faces.length === 0) return null;
  const headshot = faces.length === 1 && people.length <= 1 && area(faces[0]) > 0.035;
  if (headshot) return null;
  const cluster = union(people.length ? people : faces);
  if (!cluster) return null;
  const clusterPxW = cluster.w * image.width;
  const clusterPxH = cluster.h * image.height;
  if (clusterPxW < image.width * 0.22 && clusterPxH < image.height * 0.18) return null;
  const focus = center(cluster);
  const wantW = clusterPxW / 0.72;
  const wantH = Math.max(clusterPxH / 0.7, wantW / tile.aspect);
  const candidate = windowFor(image, tile, focus.x, focus.y, 0.46, wantW, wantH);
  if (!candidate) return null;
  const cut = faces.filter((face) => intersects(candidate, face) && !contains(candidate, face));
  if (cut.length > 0) return null;
  const span = clusterPxW / (candidate.w * image.width);
  const fill = clusterPxH / (candidate.h * image.height);
  if (span < 0.32 || fill < 0.2) return null;
  const score =
    Math.min(people.length + faces.length, 8) * 0.55 +
    span * 2 +
    fill +
    colorfulness(image) / 22 +
    (image.saturation < 40 ? -3 : 0) +
    (image.luma > 75 && image.luma < 165 ? 0.6 : 0);
  return finish(candidate, score);
}

/**
 * A 3:2 window of a real scene used only to finish a short school row.
 * Skips plain staff headshots. Keeps a person who is part of an event.
 */
export function sceneCrop(image: MeasuredImage, tile: TileSpec = TILES.landscape): Crop | null {
  if (!passesQuality(image) || isPlainHeadshot(image) || !hasPerson(image)) return null;
  if (image.faces.length + image.people.length < 1) return null;
  if (image.faces.length === 1 && image.people.length <= 1 && area(image.faces[0]) > 0.05) return null;
  const cluster = union(subjects(image));
  if (!cluster) return null;
  const focus = center(cluster);
  const candidate = windowFor(image, tile, focus.x, focus.y, 0.46, image.width * 0.9, image.height * 0.9);
  if (!candidate) return null;
  const cut = image.faces.filter((face) => intersects(candidate, face) && !contains(candidate, face));
  if (cut.length > 0) return null;
  return finish(candidate, 0.2 + colorfulness(image) / 80);
}

/** Wide bright crop with people spread across the frame. */
export function heroCrop(image: MeasuredImage, tile: TileSpec = TILES.hero, enforceMin = true): Crop | null {
  if (!passesQuality(image) || isPublication(image)) return null;
  if (image.luma < 85 || image.saturation < 18) return null;
  if (image.faces.length < 3 && image.people.length < 4) return null;
  const people = subjects(image);
  const cluster = union(people.length ? people : image.faces);
  if (!cluster) return null;
  const count = image.faces.length + image.people.length;
  const clusterPxW = cluster.w * image.width;
  const focus = center(cluster);
  const candidate = windowFor(image, tile, focus.x, focus.y, 0.55, image.width, image.height, enforceMin);
  if (!candidate) return null;
  const highest = Math.min(...image.faces.map((face) => face.y));
  if (highest < candidate.y) candidate.y = Math.max(0, highest - candidate.h * 0.08);
  const cut = image.faces.filter((face) => intersects(candidate, face) && face.y < candidate.y);
  if (cut.length > 0) return null;
  const span = clusterPxW / (candidate.w * image.width);
  if (span < 0.34) return null;
  const score = span * 3 + Math.min(count, 10) * 0.45 + colorfulness(image) / 25 + (image.luma > 90 ? 0.4 : 0);
  return finish(candidate, score);
}

/**
 * Tall crop with one person or performer filling the height, centered.
 * `widthPercent` and `heightPercent` are the slot's size inside the mosaic panel.
 */
export function mosaicCrop(image: MeasuredImage, widthPercent: number, heightPercent: number): Crop | null {
  const tile = mosaicTile(widthPercent, heightPercent);
  if (!passesHard(image) || !hasPeople(image)) return null;
  if (/sepia|vintage|archiv|histor/i.test(`${image.imageUrl} ${image.pageUrl}`)) return null;
  const bodies = subjects(image);
  const ranked = (bodies.length ? bodies : image.faces.map(bodyFromFace)).sort((a, b) => area(b) - area(a));
  const subject = ranked[0];
  if (!subject) return fillCrop(image, tile);
  const subjectPxH = subject.h * image.height;
  const face = [...image.faces].sort((a, b) => area(b) - area(a))[0];
  const focus = face ? center(face) : center(subject);
  const wantH = Math.max(subjectPxH / 0.72, image.height * 0.5);
  const candidate = windowFor(image, tile, focus.x, focus.y, face ? 0.32 : 0.46, wantH * tile.aspect, wantH, false);
  if (!candidate) return fillCrop(image, tile);
  const hay = `${image.imageUrl} ${image.pageUrl} ${image.category ?? ""}`;
  const sports = /soccer|basket|hockey|lacrosse|track|athlet|xc_|wbb|mbb|swim|tennis|dugout/i.test(hay) ? -6 : 0;
  const group = image.people.length >= 1 || image.faces.length >= 2;
  const life = /dance|concert|perform|party|graduat|festival|stage|recital|celebrat|commencement|holi|homecoming/i.test(hay) && group ? 5 : 0;
  const posed = isPosedPortrait(image) ? -3 : 0;
  const fill = subjectPxH / (candidate.h * image.height);
  const score = fill * 2 + colorfulness(image) / 16 + sports + life + posed + (1 - Math.abs(focus.x - (candidate.x + candidate.w / 2)));
  return finish(candidate, score) ?? fillCrop(image, tile);
}
