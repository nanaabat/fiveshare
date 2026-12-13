import Link from "next/link";
import type { EventRow } from "@/lib/db";
import { present } from "@/lib/present";
import { Photo } from "./Photo";

export function EventCard({ event }: { event: EventRow & { saved?: boolean; going?: boolean } }) {
  const poster = present(event);
  return (
    <Link href={`/events/${poster.id}`} className="poster">
      <Photo url={poster.imageUrl} title={poster.title} kicker={poster.schoolShort} sizes="(max-width: 700px) 90vw, 280px" />
      <span className="poster-meta">
        <strong>{poster.title}</strong>
        <em>
          {poster.schoolShort} · {poster.when}
          {event.saved ? " · Saved" : ""}
          {event.going ? " · Going" : ""}
        </em>
      </span>
    </Link>
  );
}
