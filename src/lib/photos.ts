import fs from "node:fs";
import path from "node:path";
import type { MeasuredImage } from "./crop";

type FitFile = { counts?: unknown; images?: MeasuredImage[] };

export function loadMeasured(): MeasuredImage[] {
  const file = path.join(process.cwd(), "config/photo-fit.json");
  if (!fs.existsSync(file)) return [];
  const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as FitFile | MeasuredImage[];
  const images = Array.isArray(parsed) ? parsed : parsed.images ?? [];
  const best = new Map<string, MeasuredImage>();
  for (const image of images) {
    if (!image.imageUrl || image.width <= 0) continue;
    if (/flyer|screenshot|adobestock|placeholder|logo|icon|wordmark|polar[-_ ]?bear|all[-_ ]region|cover-photo|graphic|poster\b|headshot|maxresdefault|four-generations|writing-the-world|jjk_1200|nescac_potw|duncant|bioinformatics|commencementposter|picsart|lzz-aff/i.test(image.imageUrl)) continue;
    const key = `${image.schoolId}:${image.imageUrl.split("?")[0].replace(/\/+$/, "")}`;
    const previous = best.get(key);
    if (!previous || image.width * image.height > previous.width * previous.height) best.set(key, image);
  }
  return [...best.values()];
}
