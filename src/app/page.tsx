import fs from "node:fs";
import path from "node:path";
import Link from "next/link";
import { cookies } from "next/headers";
import { Carousel } from "@/components/Carousel";
import { ForYou } from "@/components/ForYou";
import { Mosaic } from "@/components/Mosaic";
import { Photo } from "@/components/Photo";
import { getCurrentUser } from "@/lib/auth";
import type { RegionId } from "@/lib/config";
import { arrangeBoard, type Arranged } from "@/lib/board";
import { buildHome, type HomeModel } from "@/lib/home";
import { loadInstagramCovers } from "@/ingest/instagram";
import { loadMeasured } from "@/lib/photos";
import type { Poster } from "@/lib/poster";

function fillGraphics(events: Poster[]): Poster[] {
  const seen = new Set<string>();
  const unique = events.filter((event) => {
    if (!event.imageUrl || seen.has(event.imageUrl)) return false;
    seen.add(event.imageUrl);
    return true;
  });
  if (unique.length === 0) return [];
  const row = [...unique];
  while (row.length < 8) {
    const next = unique.find((event) => event.imageUrl !== row[row.length - 1]?.imageUrl) ?? unique[0];
    row.push(next);
  }
  return row;
}

const LABELS: Record<string, string> = {
  mtholyoke: "Mount Holyoke College",
  amherst: "Amherst College",
  smith: "Smith College",
  hampshire: "Hampshire College",
  umass: "UMASS",
  mit: "MIT",
  harvard: "Harvard College",
  bu: "Boston University",
  northeastern: "Northeastern",
};

export const dynamic = process.env.STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";

function model(region: RegionId, userId?: number): { home: HomeModel; board: Arranged } {
  if (process.env.STATIC_EXPORT === "1") {
    const file = path.join(process.cwd(), "data/static", `home-${region}.json`);
    return JSON.parse(fs.readFileSync(file, "utf8")) as { home: HomeModel; board: Arranged };
  }
  return { home: buildHome(region, userId), board: arrangeBoard(loadMeasured(), region, loadInstagramCovers()) };
}

export async function renderHome(region: RegionId, user: { id: number } | null) {
  const { home, board } = model(region, user?.id);
  const forYouCards = board.forYou;
  const trendingCards = board.trending;
  const heroCard = board.hero;
  const feature = board.feature;
  const schools = board.schools.map((school) => ({
    ...school,
    name: LABELS[school.id] ?? school.id,
    label: LABELS[school.id] ?? school.id,
  }));
  const valley = region === "pioneer-valley";
  const firstSchools = valley ? schools.filter((school) => school.id !== "umass") : schools;
  const umass = schools.find((school) => school.id === "umass");

  const schoolBlock = (school: (typeof schools)[number]) => (
    <section className="row-block" id={`school-${school.id}`} key={school.id}>
      <h2>{school.label}</h2>
      {school.events.length ? (
        <Carousel events={school.events} />
      ) : (
        <p className="empty-note">No public events in this window.</p>
      )}
    </section>
  );

  return (
    <div className="board">
      <section className="sheet hero-sheet">
        {heroCard ? (
          <div className="feature-split">
            <div className="feature-photo">
              <Photo url={heroCard.imageUrl} title={heroCard.title} sizes="78vw" display={1600} crop={heroCard.crop} />
            </div>
            <div className="feature-white" />
          </div>
        ) : (
          <div className="hero-black" />
        )}
        <div className="stage-foot" id="for-you">
          <h2>For You</h2>
          <ForYou events={forYouCards} signedIn={Boolean(user)} />
        </div>
      </section>

      <section className="sheet">{firstSchools.map(schoolBlock)}</section>

      <section className="sheet">
        {umass ? schoolBlock(umass) : null}
        <div className="row-block">
          <h2>Popular on your campus</h2>
          <Carousel events={home.popular.filter((event) => event.imageUrl)} />
        </div>
        <div className="row-block">
          <h2>Event Types</h2>
          <div className="type-grid">
            {home.types.map((type, index) => {
              const sample = forYouCards[index % Math.max(forYouCards.length, 1)];
              return (
                <Link key={type.id} href={`/search?region=${region}&type=${type.id}`} className="type-tile">
                  <Photo url={sample?.imageUrl && !sample.embedHtml ? sample.imageUrl : type.imageUrl} title={type.label} sizes="12vw" display={240} crop={sample?.crop} />
                  <span>{type.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
        {home.online.length ? (
          <div className="row-block">
            <h2>Online Events</h2>
            <Carousel events={home.online} />
          </div>
        ) : null}
      </section>

      {feature ? (
        <section className="sheet">
          <div className="feature-split">
            <Link href={feature.creditUrl || `/events/${feature.id}`} className="feature-photo">
              <Photo url={feature.imageUrl} title={feature.title} sizes="78vw" display={1600} crop={feature.crop} />
            </Link>
            <div className="feature-white" />
          </div>
          <div className="row-block">
            <h2>Trending</h2>
            <Carousel events={trendingCards} kind="port" />
          </div>
        </section>
      ) : null}

      <Mosaic events={board.mosaic} slots={board.mosaicSlots} />

      <section className="sheet sheet-last">
        <div className="row-block">
          <h2>Webinars</h2>
          <Carousel events={fillGraphics(home.online.filter((_, index) => index % 2 === 0))} />
        </div>
        <div className="row-block">
          <h2>Live Streams</h2>
          <Carousel events={fillGraphics(home.online.filter((_, index) => index % 2 === 1))} />
        </div>
      </section>
    </div>
  );
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ region?: string }>;
}) {
  if (process.env.STATIC_EXPORT === "1") return renderHome("pioneer-valley", null);
  const query = await searchParams;
  const stored = (await cookies()).get("fs_region")?.value;
  const region: RegionId =
    query.region === "boston" || query.region === "pioneer-valley" ? query.region : stored === "boston" ? "boston" : "pioneer-valley";
  const user = await getCurrentUser();
  return renderHome(region, user);
}
