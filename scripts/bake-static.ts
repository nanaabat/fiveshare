import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { arrangeBoard } from "../src/lib/board";
import type { RegionId } from "../src/lib/config";
import { REGIONS, schools } from "../src/lib/config";
import { categories, listEvents } from "../src/lib/events";
import { refreshInstagramEmbeds, loadInstagramCovers } from "../src/ingest/instagram";
import { buildHome } from "../src/lib/home";
import { loadMeasured } from "../src/lib/photos";
import type { Poster } from "../src/lib/poster";
import { present } from "../src/lib/present";
import { toApiEvent } from "../src/lib/serialize";
import { confirmScrapedEvents, readSourceTallies, writeVerificationReport } from "../src/ingest/verify";

const root = process.cwd();
const mediaDir = path.join(root, "public/media");
const dataDir = path.join(root, "public/data");
const staticDir = path.join(root, "data/static");

function walk(value: unknown, urls: Set<string>): void {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) walk(item, urls);
    return;
  }
  for (const [key, item] of Object.entries(value)) {
    if ((key === "imageUrl" || key === "image_url") && typeof item === "string" && item.startsWith("http")) urls.add(item);
    else walk(item, urls);
  }
}

async function localize(urls: string[]): Promise<Map<string, string>> {
  fs.mkdirSync(mediaDir, { recursive: true });
  const map = new Map<string, string>();
  let cursor = 0;
  async function worker() {
    while (cursor < urls.length) {
      const index = cursor;
      cursor += 1;
      const url = urls[index];
      const hash = crypto.createHash("sha256").update(url).digest("hex").slice(0, 20);
      const file = path.join(mediaDir, `${hash}.jpg`);
      const pub = `/media/${hash}.jpg`;
      if (!fs.existsSync(file)) {
        try {
          const response = await fetch(url, {
            headers: { "User-Agent": "Mozilla/5.0 (compatible; Fiveshare/1.0; static photo)", Accept: "image/*,*/*" },
            redirect: "follow",
          });
          if (!response.ok) continue;
          const buffer = Buffer.from(await response.arrayBuffer());
          await sharp(buffer, { failOn: "none" })
            .rotate()
            .resize({ width: 2400, withoutEnlargement: true })
            .jpeg({ quality: 82 })
            .toFile(file);
        } catch {
          continue;
        }
      }
      if (fs.existsSync(file)) map.set(url, pub);
    }
  }
  await Promise.all(Array.from({ length: 6 }, () => worker()));
  return map;
}

function rewrite(value: unknown, map: Map<string, string>): unknown {
  if (Array.isArray(value)) return value.map((item) => rewrite(item, map));
  if (!value || typeof value !== "object") return value;
  const next: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if ((key === "imageUrl" || key === "image_url") && typeof item === "string" && map.has(item)) next[key] = map.get(item);
    else next[key] = rewrite(item, map);
  }
  return next;
}

async function main(): Promise<void> {
  const unconfirmed = await confirmScrapedEvents();
  const report = writeVerificationReport(readSourceTallies(), unconfirmed);
  console.log(
    "verification",
    report.schools.map((school) => `${school.schoolId} ${school.verified}/${school.fetched}${school.sourceBroken ? " BROKEN" : ""}`).join(" | "),
  );
  const embeds = await refreshInstagramEmbeds();
  console.log("instagram", embeds);
  const measured = loadMeasured();
  const covers = loadInstagramCovers();
  fs.mkdirSync(staticDir, { recursive: true });
  fs.mkdirSync(path.join(dataDir, "v1/events"), { recursive: true });

  const homes: Record<string, unknown> = {};
  for (const region of ["pioneer-valley", "boston"] as RegionId[]) {
    homes[region] = { home: buildHome(region), board: arrangeBoard(measured, region, covers) };
  }
  const listed = listEvents({ region: "", school: "", category: "", q: "", from: "", to: "", page: 1 }, undefined, 5000);
  const apiEvents = listed.events.map((event) => toApiEvent(event, false));
  const search = listed.events.map((event) => {
    const poster = present(event) as Poster;
    return {
      id: poster.id,
      title: poster.title,
      schoolId: poster.schoolId,
      schoolName: poster.schoolName,
      region: poster.region,
      category: poster.category,
      when: poster.when,
      startMs: poster.startMs,
      location: poster.location,
      description: poster.description?.slice(0, 320) ?? "",
      imageUrl: poster.imageUrl,
      url: poster.url,
    };
  });

  const urls = new Set<string>();
  walk(homes, urls);
  walk(search, urls);
  walk(apiEvents, urls);
  console.log("images", urls.size);
  const local = await localize([...urls]);
  console.log("saved", local.size);

  for (const region of Object.keys(homes)) {
    fs.writeFileSync(path.join(staticDir, `home-${region}.json`), JSON.stringify(rewrite(homes[region], local)));
  }
  const searchLocal = rewrite(search, local);
  fs.writeFileSync(path.join(staticDir, "search.json"), JSON.stringify(searchLocal));
  fs.writeFileSync(path.join(dataDir, "search.json"), JSON.stringify(searchLocal));
  const eventsLocal = rewrite(apiEvents, local) as { id: number }[];
  fs.writeFileSync(
    path.join(dataDir, "v1/events.json"),
    JSON.stringify({ events: eventsLocal, page: 1, perPage: eventsLocal.length, total: eventsLocal.length, pages: 1 }),
  );
  fs.writeFileSync(path.join(dataDir, "v1/schools.json"), JSON.stringify({ regions: REGIONS, schools }));
  fs.writeFileSync(path.join(dataDir, "v1/categories.json"), JSON.stringify({ categories: categories() }));
  const ids: number[] = [];
  for (const event of eventsLocal) {
    ids.push(event.id);
    fs.writeFileSync(path.join(dataDir, "v1/events", `${event.id}.json`), JSON.stringify(event));
  }
  fs.writeFileSync(path.join(staticDir, "event-ids.json"), JSON.stringify(ids));
  console.log("events", ids.length);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
