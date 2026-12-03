import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { schoolById, regionName } from "@/lib/config";
import { getEvent, interestFor, sourceLabel } from "@/lib/events";
import { isHttpUrl } from "@/lib/text";
import { registerLink } from "@/lib/serialize";
import { formatWhen } from "@/lib/time";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const event = getEvent(Number(id));
  return { title: event?.title ?? "Event" };
}

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const eventId = Number(id);
  const user = await requireUser(`/events/${eventId}`);
  const event = getEvent(eventId);
  if (!event || !Number.isFinite(eventId)) notFound();
  const school = schoolById(event.school_id);
  const interest = interestFor(user.id, event.id);
  const back = `/events/${event.id}`;
  return (
    <div className="wrap detail">
      <article>
        <p className="kicker">{school ? regionName(school.region) : ""}</p>
        <h1>{event.title}</h1>
        <p className="meta">
          <span className={`chip ${event.school_id}`}>{school?.name ?? event.school_id}</span>
          {event.category ? <span> · {event.category}</span> : null}
        </p>
        <p>
          <time dateTime={new Date(event.start_ms).toISOString()}>
            {formatWhen(event.start_ms, event.end_ms, Boolean(event.all_day), event.time_zone)}
          </time>
        </p>
        {event.image_url ? (
          <img className="event-photo" src={event.image_url} alt="" />
        ) : null}
        <p>{event.location || "The calendar did not list a location."}</p>
        <div className="prose">{event.description || "The calendar listing did not include a description."}</div>
        <p className="quiet">Source: {sourceLabel(event.source_id)}. Fiveshare copied this from the public feed and did not write it.</p>
        {isHttpUrl(registerLink({ url: event.url, registrationUrl: event.registration_url })) ? (
          <p>
            <a className="button primary" href={registerLink({ url: event.url, registrationUrl: event.registration_url })} target="_blank" rel="noreferrer">
              Register on the school site
            </a>
          </p>
        ) : null}
        <p>
          <Link href="/events">Back to events</Link>
        </p>
      </article>
      <aside className="panel stack">
        <h2>On Fiveshare</h2>
        <p className="quiet">Saving or marking that you are going stays on this account. It does not register you. Use “Register on the school site” for the official page.</p>
        <form method="post" action={`/api/events/${event.id}/interest`}>
          <input type="hidden" name="next" value={back} />
          <input type="hidden" name="intent" value={interest.saved ? "unsave" : "save"} />
          <button className="button ghost" type="submit">
            {interest.saved ? "Remove from saved" : "Save"}
          </button>
        </form>
        <form method="post" action={`/api/events/${event.id}/interest`}>
          <input type="hidden" name="next" value={back} />
          <input type="hidden" name="intent" value={interest.going ? "unrsvp" : "rsvp"} />
          <button className="button primary" type="submit">
            {interest.going ? "Remove reminder" : "I'm going"}
          </button>
        </form>
      </aside>
    </div>
  );
}
