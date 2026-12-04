import Link from "next/link";
import { cookies } from "next/headers";
import { Carousel } from "@/components/Carousel";
import { ForYou } from "@/components/ForYou";
import { Mosaic } from "@/components/Mosaic";
import { Photo } from "@/components/Photo";
import { getCurrentUser } from "@/lib/auth";
import type { RegionId } from "@/lib/config";
import { loadCovers, loadKinds, photosFirst, photosOnly, tagKinds } from "@/lib/arrange";
import { buildHome } from "@/lib/home";
import { loadInstagramCovers } from "@/ingest/instagram";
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
  const pageCovers = loadCovers();
  const covers = [...loadInstagramCovers(), ...pageCovers];
  const tag = (events: Poster[]) => tagKinds(events, kinds);
  const pool = tag([...home.forYou, ...home.schools.flatMap((school) => school.events), ...home.trendingStrip, ...home.popular]);
  const land = (events: Poster[], schoolId?: string) => photosFirst(tag(events), covers, kinds, schoolId);
  const port = (events: Poster[], offset = 0) => photosOnly(tag(events), pool, covers, kinds, offset);
  const forYouCards = port(home.forYou);
  const trendingCards = port(home.trendingStrip, 2);
  const regionSchools = region === "boston" ? ["mit", "harvard", "bu", "northeastern"] : ["amherst", "mtholyoke", "smith", "hampshire", "umass"];
  const heroCover = pageCovers
    .filter((cover) => cover.source !== "instagram" && regionSchools.includes(cover.schoolId) && (cover.widthPx ?? 0) >= 1000)
    .sort((a, b) => (b.widthPx ?? 0) - (a.widthPx ?? 0))[0];
  const heroCard = heroCover
    ? { imageUrl: heroCover.imageUrl, title: heroCover.credit || "Campus", objectPosition: `${heroCover.focalX ?? 50}% ${heroCover.focalY ?? 35}%` }
    : forYouCards.find((event) => event.imageUrl && !event.embedHtml) ?? null;
  const feature =
    trendingCards.find((event) => event.imageUrl && !event.embedHtml && event.imageUrl !== heroCard?.imageUrl) ??
    trendingCards.find((event) => event.imageUrl && !event.embedHtml) ??
    null;
  const schools = home.schools.map((school) => ({ ...school, label: LABELS[school.id] ?? school.name }));
  const valley = region === "pioneer-valley";
  const firstSchools = valley ? schools.filter((school) => school.id !== "umass") : schools;
  const umass = schools.find((school) => school.id === "umass");

  const schoolBlock = (school: (typeof schools)[number]) => (
    <section className="row-block" id={`school-${school.id}`} key={school.id}>
      <h2>{school.label}</h2>
      {land(school.events, school.id).length ? (
        <Carousel events={land(school.events, school.id)} />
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
              <Photo url={heroCard.imageUrl} title={heroCard.title} sizes="78vw" display={1400} position={heroCard.objectPosition} />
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
          <Carousel events={land(home.popular)} />
        </div>
        <div className="row-block">
          <h2>Event Types</h2>
          <div className="type-grid">
            {home.types.map((type, index) => {
              const sample = forYouCards[index % Math.max(forYouCards.length, 1)];
              return (
                <Link key={type.id} href={`/search?region=${region}&type=${type.id}`} className="type-tile">
                  <Photo url={sample?.imageUrl && !sample.embedHtml ? sample.imageUrl : type.imageUrl} title={type.label} sizes="12vw" display={240} position={sample?.objectPosition} />
                  <span>{type.label}</span>
                </Link>
              );
            })}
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
            <Link href={feature.creditUrl || `/events/${feature.id}`} className="feature-photo">
              <Photo url={feature.imageUrl} title={feature.title} sizes="78vw" display={1400} position={feature.objectPosition} />
            </Link>
            <div className="feature-white" />
          </div>
          <div className="row-block">
            <h2>Trending</h2>
            <Carousel events={trendingCards} kind="port" />
          </div>
        </section>
      ) : null}

      <Mosaic events={port(home.mosaic, 1)} />

      <section className="sheet sheet-last">
        <div className="row-block">
          <h2>Webinars</h2>
          <div className="video-row">
          <Carousel events={home.webinars.length ? land(home.webinars) : port(home.forYou, 3).slice(0, 8)} />
          </div>
        </div>
        <div className="row-block">
          <h2>Live Streams</h2>
          <div className="video-row">
          <Carousel events={home.streams.length ? land(home.streams) : port(home.forYou, 4).slice(0, 8)} />
          </div>
        </div>
      </section>
    </div>
  );
}
