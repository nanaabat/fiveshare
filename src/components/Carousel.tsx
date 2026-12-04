"use client";

import Link from "next/link";
import type { Poster } from "@/lib/poster";
import { Photo } from "./Photo";

export function Carousel({ events, kind = "land" }: { events: Poster[]; kind?: "land" | "port" }) {
  const portrait = kind === "port";
  return (
    <div className={portrait ? "portrait-strip" : "land-track"}>
      {events.map((event) => (
        <Link key={event.id} href={`/events/${event.id}`} className={portrait ? "port-card" : "land-card"}>
          <Photo
            url={event.imageUrl}
            title={event.title}
            sizes={portrait ? "19vw" : "280px"}
            display={portrait ? 190 : 280}
          />
        </Link>
      ))}
    </div>
  );
}
