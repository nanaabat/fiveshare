import Link from "next/link";
import { cookies } from "next/headers";
import { Carousel } from "@/components/Carousel";
import { ForYou } from "@/components/ForYou";
import { HeroSlideshow } from "@/components/HeroSlideshow";
import { Mosaic } from "@/components/Mosaic";
import { Photo } from "@/components/Photo";
import { getCurrentUser } from "@/lib/auth";
import type { RegionId } from "@/lib/config";
import { buildHome } from "@/lib/home";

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
  const regionName = region === "boston" ? "Boston" : "the Pioneer Valley";
  const row = (title: string, events: typeof home.popular, href?: string) =>
    events.length === 0 ? null : (
      <section className="band">
        <div className="band-head">
          <h2>{title}</h2>
          {href ? <Link href={href}>See all</Link> : null}
        </div>
        <Carousel events={events} labeled />
      </section>
    );

  return (
    <>
      <section className="stage">
        <HeroSlideshow slides={home.hero} />
        <div className="stage-foot" id="for-you">
          <h2>For You</h2>
          <ForYou events={home.forYou} signedIn={Boolean(user)} />
        </div>
      </section>

      {home.schools.map((school) => (
        <section className="band" id={`school-${school.id}`} key={school.id}>
          <div className="band-head">
            <h2>{school.name}</h2>
            {school.events.length ? <Link href={`/events?school=${school.id}`}>See all</Link> : null}
          </div>
          {school.events.length === 0 ? (
            <p className="empty-note">
              {school.id === "hampshire"
                ? "Hampshire’s public Engage feed is connected. It had no events in this window."
                : "Nothing from this calendar is in the current window."}
            </p>
          ) : (
            <Carousel events={school.events} labeled />
          )}
        </section>
      ))}

      <section className="band">
        <div className="band-head">
          <h2>Popular on your campus</h2>
          <span className="quiet" style={{ paddingRight: "1.4rem" }}>
            {regionName}
          </span>
        </div>
        {home.popular.length ? <Carousel events={home.popular} labeled /> : <p className="empty-note">No listings in this region yet.</p>}
      </section>

      <section className="band">
        <h2>Event Types</h2>
        <div className="type-grid">
          {home.types.map((type) => (
            <Link key={type.id} href={`/search?region=${region}&type=${type.id}`} className="type-tile">
              <Photo url={type.imageUrl} title={type.sampleTitle || type.label} kicker={type.label} sizes="140px" />
              <span>
                {type.label}
                {type.count ? ` · ${type.count}` : ""}
              </span>
            </Link>
          ))}
        </div>
      </section>

      {row("Online Events", home.online, `/search?region=${region}&channel=online`)}
      {home.trending ? (
        <section className="band">
          <h2>Trending</h2>
          <Link href={`/events/${home.trending.id}`} className="feature">
            <Photo url={home.trending.imageUrl} title={home.trending.title} kicker={home.trending.schoolShort} sizes="100vw" />
            <div className="feature-copy">
              <p>{home.trending.schoolName}</p>
              <h3>{home.trending.title}</h3>
              <p>{home.trending.when}</p>
            </div>
          </Link>
          <Carousel events={home.trendingStrip} />
        </section>
      ) : null}
      <Mosaic events={home.mosaic} />
      {row("Webinars", home.webinars, `/search?region=${region}&channel=webinar`)}
      {row("Live Streams", home.streams, `/search?region=${region}&channel=stream`)}
    </>
  );
}
