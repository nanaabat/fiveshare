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
  const port = (events: Poster[], offset = 0, blocked?: Set<string>) => photosOnly(tag(events), pool, covers, kinds, offset, blocked);
  const seen = new Set<string>();
  const regionSchools = region === "boston" ? ["mit", "harvard", "bu", "northeastern"] : ["amherst", "mtholyoke", "smith", "hampshire", "umass"];
  const heroScore = (cover: (typeof pageCovers)[number]) => {
    const luma = cover.luma ?? 100;
    const url = cover.imageUrl.toLowerCase();
    const outdoor = /soccer|canoe|field|lawn|huddle|pointer|outdoor|campus/.test(url) ? 5 : 0;
    const bright = luma >= 90 ? 6 : luma < 55 ? -10 : 0;
    return (cover.energy ?? 0) + bright + outdoor;
  };
  const heroCover = pageCovers
    .filter((cover) => cover.source !== "instagram" && regionSchools.includes(cover.schoolId) && (cover.widthPx ?? 0) >= 800)
    .sort((a, b) => heroScore(b) - heroScore(a))[0];
  if (heroCover) seen.add(heroCover.imageUrl.split("?")[0].replace(/\/+$/, ""));
  const forYouCards = port(home.forYou, 0, seen);
  const featureCover = pageCovers
    .filter((cover) => cover.source !== "instagram" && regionSchools.includes(cover.schoolId) && (cover.widthPx ?? 0) >= 800 && !seen.has(cover.imageUrl.split("?")[0].replace(/\/+$/, "")))
    .sort((a, b) => heroScore(b) - heroScore(a))[0];
  if (featureCover) seen.add(featureCover.imageUrl.split("?")[0].replace(/\/+$/, ""));
  const trendingCards = port(home.trendingStrip, 2, seen);
  const mosaicCards = port(home.mosaic, 1, seen);
  const heroCard = heroCover
    ? { imageUrl: heroCover.imageUrl, title: heroCover.credit || "Campus", objectPosition: `${heroCover.focalX ?? 50}% ${heroCover.focalY ?? 35}%` }
    : null;
  const feature = featureCover
    ? { id: -2, imageUrl: featureCover.imageUrl, title: featureCover.credit || "Campus", creditUrl: featureCover.pageUrl, objectPosition: `${featureCover.focalX ?? 50}% ${featureCover.focalY ?? 35}%` }
    : null;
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

      <Mosaic events={mosaicCards} />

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
