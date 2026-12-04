"use client";

import Link from "next/link";
import type { Poster } from "@/lib/poster";
import { Photo } from "./Photo";

export function Carousel({ events, kind = "land" }: { events: Poster[]; kind?: "land" | "port" }) {
  const portrait = kind === "port";
  return (
    <div className={portrait ? "portrait-strip" : "land-track"}>
      {events.map((event) => (
        <Link key={`${event.id}-${event.imageUrl}`} href={event.creditUrl || `/events/${event.id}`} className={portrait ? "port-card" : "land-card"}>
          <Photo
            url={event.imageUrl}
            title={event.title}
            sizes={portrait ? "8.33vw" : "12.2vw"}
            display={portrait ? 160 : 220}
          />
          {event.credit ? <span className="ig-credit">{event.credit}</span> : null}
        </Link>
      ))}
    </div>
  );
}
