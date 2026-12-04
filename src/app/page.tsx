import Link from "next/link";
import { cookies } from "next/headers";
import { Carousel } from "@/components/Carousel";
import { ForYou } from "@/components/ForYou";
import { Mosaic } from "@/components/Mosaic";
import { Photo } from "@/components/Photo";
import { getCurrentUser } from "@/lib/auth";
import type { RegionId } from "@/lib/config";
import { coverPosters, loadCovers, loadKinds, photosFirst, photosOnly, tagKinds } from "@/lib/arrange";
import { buildHome } from "@/lib/home";
import { estimatedWidth } from "@/lib/images";
import type { Poster } from "@/lib/poster";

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

function sharpEnough(event: Poster, cssPx: number): boolean {
  const width = estimatedWidth(event.imageUrl);
  return width == null || width >= cssPx * 2;
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ region?: string }>;
}) {
  const query = await searchParams;
  const stored = (await cookies()).get("fs_region")?.value;
  const region: RegionId =
    query.region === "boston" || query.region === "pioneer-valley" ? query.region : stored === "boston" ? "boston" : "pioneer-valley";
  const user = await getCurrentUser();
  const home = buildHome(region, user?.id);
  const kinds = loadKinds();
  const covers = loadCovers();
  const tag = (events: Poster[]) => tagKinds(events, kinds);
  const land = (events: Poster[]) => photosFirst(tag(events), covers).filter((event) => sharpEnough(event, 190));
  const port = (events: Poster[]) => photosOnly(tag(events), covers).filter((event) => sharpEnough(event, 130));
  const feature = [home.trending, ...home.trendingStrip].find((event) => event && (estimatedWidth(event.imageUrl) ?? 0) >= 1600) ?? home.trending;
  const schools = home.schools.map((school) => ({ ...school, label: LABELS[school.id] ?? school.name }));
  const valley = region === "pioneer-valley";
  const firstSchools = valley ? schools.filter((school) => school.id !== "umass") : schools;
  const umass = schools.find((school) => school.id === "umass");

  const schoolBlock = (school: (typeof schools)[number]) => (
    <section className="row-block" id={`school-${school.id}`} key={school.id}>
      <h2>{school.label}</h2>
      {school.events.length === 0 ? (
        coverPosters(school.id, school.label, covers).length ? (
          <Carousel events={coverPosters(school.id, school.label, covers)} />
        ) : (
          <p className="empty-note">No public events in this window.</p>
        )
      ) : (
        <Carousel events={land(school.events)} />
      )}
    </section>
  );

  return (
    <div className="board">
      <section className="sheet hero-sheet">
        <div className="hero-black" />
        <div className="stage-foot" id="for-you">
          <h2>For You</h2>
          <ForYou events={port(home.forYou)} signedIn={Boolean(user)} />
        </div>
      </section>

      <section className="sheet">{firstSchools.map(schoolBlock)}</section>

      <section className="sheet">
        {umass ? schoolBlock(umass) : null}
        <div className="row-block">
          <h2>Popular on your campus</h2>
          <Carousel events={land(home.popular)} />
        </div>
        <div className="row-block">
          <h2>Event Types</h2>
          <div className="type-grid">
            {home.types.map((type) => (
              <Link key={type.id} href={`/search?region=${region}&type=${type.id}`} className="type-tile">
                <Photo url={type.imageUrl} title={type.label} sizes="140px" display={140} />
                <span>{type.label}</span>
              </Link>
            ))}
          </div>
        </div>
        {home.online.length ? (
          <div className="row-block">
            <h2>Online Events</h2>
            <Carousel events={land(home.online)} />
          </div>
        ) : null}
      </section>

      {feature ? (
        <section className="sheet">
          <div className="feature-split">
            <Link href={`/events/${feature.id}`} className="feature-photo">
              <Photo url={feature.imageUrl} title={feature.title} sizes="70vw" display={1000} />
            </Link>
            <div className="feature-white" />
          </div>
          <div className="row-block">
            <h2>Trending</h2>
            <Carousel events={port(home.trendingStrip)} kind="port" />
          </div>
        </section>
      ) : null}

      <Mosaic events={port(home.mosaic)} />

      <section className="sheet sheet-last">
        {home.webinars.length ? (
          <div className="row-block">
            <h2>Webinars</h2>
            <Carousel events={land(home.webinars)} />
          </div>
        ) : null}
        {home.streams.length ? (
          <div className="row-block">
            <h2>Live Streams</h2>
            <Carousel events={land(home.streams)} />
          </div>
        ) : null}
      </section>
    </div>
  );
}
