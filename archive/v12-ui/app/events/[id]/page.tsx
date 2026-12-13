import fs from "node:fs";
import path from "node:path";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Interest } from "@/components/Interest";
import { Photo } from "@/components/Photo";
import { VideoFrame } from "@/components/VideoFrame";
import { getCurrentUser } from "@/lib/auth";
import { schoolById, regionName } from "@/lib/config";
import { getEvent, interestFor, sourceLabel } from "@/lib/events";
import { estimatedWidth } from "@/lib/images";
import { creditFor } from "@/lib/photos";
import { decodeEntities, isHttpUrl } from "@/lib/text";
import { registerLink } from "@/lib/serialize";
import { formatWhen } from "@/lib/time";

type StaticEvent = {
  id: number;
  title: string;
  start: string;
  location: string | null;
  description: string | null;
  url: string;
  sourceUrl: string;
  registrationUrl: string | null;
  imageUrl: string | null;
  school: { id: string; name: string; short: string };
  category: string | null;
};

export function generateStaticParams() {
  if (process.env.STATIC_EXPORT !== "1") return [];
  const file = path.join(process.cwd(), "data/static/event-ids.json");
  if (!fs.existsSync(file)) return [];
  const ids = JSON.parse(fs.readFileSync(file, "utf8")) as number[];
  return ids.map((id) => ({ id: String(id) }));
}

export const dynamicParams = process.env.STATIC_EXPORT === "1" ? false : true;

function staticEvent(id: string): StaticEvent | null {
  const file = path.join(process.cwd(), "public/data/v1/events", `${id}.json`);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8")) as StaticEvent;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (process.env.STATIC_EXPORT === "1") return { title: staticEvent(id)?.title ?? "Event" };
  const event = getEvent(Number(id));
  return { title: event?.title ?? "Event" };
}

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (process.env.STATIC_EXPORT === "1") {
    const event = staticEvent(id);
    if (!event) notFound();
    const photoCredit = creditFor(event.imageUrl);
    return (
      <article className="page">
        <p className="quiet">
          <Link href={`/events?school=${event.school.id}`}>{event.school.name}</Link>
        </p>
        <div className="detail-hero">
          <Photo url={event.imageUrl} title={event.title} sizes="(max-width: 800px) 100vw, 70vw" display={960} />
        </div>
        <h1>{event.title}</h1>
        <p className="eyebrow">{event.school.name}{event.category ? ` · ${event.category}` : ""}</p>
        <p>{event.start}</p>
        <p>{event.location || "The calendar did not list a location."}</p>
        <div className="prose">{event.description || "The calendar listing did not include a description."}</div>
        <Interest eventId={event.id} signedIn={false} next={`/events/${event.id}`} />
        {event.registrationUrl || event.url ? (
          <p style={{ marginTop: "0.8rem" }}>
            <a className="button primary" href={event.registrationUrl || event.url} target="_blank" rel="noreferrer">
              Register on the school site
            </a>
          </p>
        ) : null}
        {event.sourceUrl ? (
          <p style={{ marginTop: "0.6rem" }}>
            <a href={event.sourceUrl} target="_blank" rel="noreferrer">
              View on {event.school.short || event.school.name} calendar
            </a>
          </p>
        ) : null}
        {photoCredit ? (
          <p className="quiet" style={{ marginTop: "0.6rem" }}>
            Photo:{" "}
            <a href={photoCredit.pageUrl} target="_blank" rel="noreferrer">
              {photoCredit.credit}
            </a>
          </p>
        ) : null}
      </article>
    );
  }
  const eventId = Number(id);
  const event = getEvent(eventId);
  if (!event || !Number.isFinite(eventId)) notFound();
  const user = await getCurrentUser();
  const interest = user ? interestFor(user.id, event.id) : { saved: false, going: false };
  const school = schoolById(event.school_id);
  const when = formatWhen(event.start_ms, event.end_ms, Boolean(event.all_day), event.time_zone);
  const register = registerLink({ url: event.url, registrationUrl: event.registration_url });
  const back = `/events/${event.id}`;
  const photoCredit = creditFor(event.image_url);
  const sourcePx = estimatedWidth(event.image_url) ?? 1600;
  const maxCss = Math.max(480, Math.floor(sourcePx / 2));
  return (
    <article className="page">
      <p className="quiet">
        <Link href={school ? `/events?school=${school.id}` : "/events"}>{school ? regionName(school.region) : "Events"}</Link>
      </p>
      <div className="detail-hero" style={{ maxWidth: maxCss }}>
        {event.video_url ? (
          <VideoFrame url={event.video_url} title={event.title} />
        ) : (
          <Photo url={event.image_url} title={event.title} kicker={school?.short} sizes={`${maxCss}px`} display={maxCss} />
        )}
      </div>
      <div className="detail-grid">
        <div>
          <h1>{event.title}</h1>
          <p className="eyebrow" style={{ marginTop: "0.4rem" }}>
            {school?.name ?? event.school_id}
            {event.category ? ` · ${decodeEntities(event.category)}` : ""}
          </p>
          <p style={{ marginTop: "0.6rem" }}>
            <time dateTime={new Date(event.start_ms).toISOString()}>{when}</time>
          </p>
          <p>{event.location || "The calendar did not list a location."}</p>
          <div className="prose">{event.description || "The calendar listing did not include a description."}</div>
          <p className="quiet">Source: {sourceLabel(event.source_id)}. Fiveshare copied this from the public calendar.</p>
          {isHttpUrl(register) ? (
            <p style={{ marginTop: "0.8rem" }}>
              <a className="button primary" href={register} target="_blank" rel="noreferrer">
                Register on the school site
              </a>
            </p>
          ) : null}
          <p style={{ marginTop: "0.6rem" }}>
            <a href={event.source_url || event.url} target="_blank" rel="noreferrer">
              View on {school?.short ?? "school"} calendar
            </a>
          </p>
          {photoCredit ? (
            <p className="quiet" style={{ marginTop: "0.6rem" }}>
              Photo:{" "}
              <a href={photoCredit.pageUrl} target="_blank" rel="noreferrer">
                {photoCredit.credit}
              </a>
            </p>
          ) : null}
        </div>
        <aside className="panel">
          <h2>On Fiveshare</h2>
          <p className="quiet">Saving or marking that you are going stays on your account. It does not register you with the school.</p>
          <Interest eventId={event.id} saved={interest.saved} going={interest.going} signedIn={Boolean(user)} next={back} />
          <p>
            <Link href="/events">Back to events</Link>
          </p>
        </aside>
      </div>
    </article>
  );
}
