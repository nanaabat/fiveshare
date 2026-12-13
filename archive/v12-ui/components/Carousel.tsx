"use client";

import Link from "next/link";
import type { Poster } from "@/lib/poster";
import { InstagramFrame } from "./InstagramFrame";
import { Photo } from "./Photo";

export function Carousel({ events, kind = "land" }: { events: Poster[]; kind?: "land" | "port" }) {
  const portrait = kind === "port";
  return (
    <div className={portrait ? "portrait-strip" : "land-track"}>
      {events.map((event, index) => {
        const href = event.embedHtml ? event.creditUrl || event.url : event.creditUrl || `/events/${event.id}`;
        const className = portrait ? "port-card" : "land-card";
        const media = event.embedHtml ? (
          <InstagramFrame html={event.embedHtml} title={event.credit || event.title} shape={portrait ? "port" : "land"} />
        ) : (
          <Photo url={event.imageUrl} title={event.title} sizes={portrait ? "9vw" : "18vw"} display={portrait ? 420 : 640} position={event.objectPosition} crop={event.crop} />
        );
        const credit = event.credit ? <span className="ig-credit">{event.credit}</span> : null;
        if (event.embedHtml || href.startsWith("http")) {
          return (
            <a key={`${event.creditUrl}-${index}`} href={href} className={className} target="_blank" rel="noreferrer">
              {media}
              {credit}
            </a>
          );
        }
        return (
          <Link key={`${event.id}-${event.imageUrl}-${index}`} href={href} className={className}>
            {media}
            {credit}
          </Link>
        );
      })}
    </div>
  );
}
