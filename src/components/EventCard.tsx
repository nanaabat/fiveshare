import Link from "next/link";
import { schoolById } from "@/lib/config";
import type { EventRow } from "@/lib/db";
import { formatWhen } from "@/lib/time";

export function EventCard({ event }: { event: EventRow & { saved?: boolean; going?: boolean } }) {
  const school = schoolById(event.school_id);
  return (
    <article className="event-card" data-school={event.school_id}>
      {event.image_url ? <img className="thumb" src={event.image_url} alt="" /> : null}
      <p className="meta">
        <span className={`chip ${event.school_id}`}>{school?.short ?? event.school_id}</span>
        {event.category ? <span> · {event.category}</span> : null}
      </p>
      <h3>
        <Link href={`/events/${event.id}`}>{event.title}</Link>
      </h3>
      <p className="where">
        <time dateTime={new Date(event.start_ms).toISOString()}>
          {formatWhen(event.start_ms, event.end_ms, Boolean(event.all_day), event.time_zone)}
        </time>
      </p>
      <p className="where">{event.location || "Location not listed"}</p>
      {event.saved || event.going ? (
        <p className="quiet">{[event.saved ? "Saved" : "", event.going ? "RSVP" : ""].filter(Boolean).join(" · ")}</p>
      ) : null}
    </article>
  );
}
