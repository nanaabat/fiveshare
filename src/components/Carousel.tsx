"use client";

import Link from "next/link";
import { useRef } from "react";
import type { Poster } from "@/lib/poster";
import { Photo } from "./Photo";

export function Carousel({ events, labeled = false }: { events: Poster[]; labeled?: boolean }) {
  const scroller = useRef<HTMLDivElement>(null);
  const move = (direction: number) => {
    const node = scroller.current;
    if (!node) return;
    node.scrollBy({ left: direction * Math.max(280, node.clientWidth * 0.8), behavior: "smooth" });
  };
  return (
    <div className="carousel">
      <div className="carousel-track" ref={scroller}>
        {events.map((event) => (
          <Link key={event.id} href={`/events/${event.id}`} className="poster">
            <Photo url={event.imageUrl} title={event.title} kicker={event.schoolShort} sizes="(max-width: 700px) 70vw, 280px" />
            <span className="poster-meta">
              <strong>{labeled ? event.title : event.schoolShort}</strong>
              <em>{labeled ? event.when : event.title}</em>
            </span>
          </Link>
        ))}
      </div>
      <div className="arrows">
        <button type="button" aria-label="Scroll back" onClick={() => move(-1)}>
          ‹
        </button>
        <button type="button" aria-label="Scroll forward" onClick={() => move(1)}>
          ›
        </button>
      </div>
    </div>
  );
}
