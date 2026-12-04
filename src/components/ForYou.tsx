"use client";

import Link from "next/link";
import { useState } from "react";
import type { Poster } from "@/lib/poster";
import { Interest } from "./Interest";
import { Photo } from "./Photo";
import { VideoFrame } from "./VideoFrame";

export function ForYou({ events, signedIn }: { events: Poster[]; signedIn: boolean }) {
  const [openId, setOpenId] = useState<number | null>(null);
  const open = events.find((event) => event.id === openId) ?? null;
  if (events.length === 0) return <p className="empty-note">For You fills in after the calendars load.</p>;
  return (
    <div>
      <div className="foryou" role="list">
        {events.map((event) => (
          <button
            key={event.id}
            type="button"
            role="listitem"
            className={openId === event.id ? "foryou-card on" : "foryou-card"}
            aria-expanded={openId === event.id}
            onClick={() => setOpenId(openId === event.id ? null : event.id)}
          >
            <Photo url={event.imageUrl} title={event.title} sizes="8.33vw" display={160} />
            <span className="sr-only">{event.title}</span>
            {event.credit ? <span className="ig-credit">{event.credit}</span> : null}
          </button>
        ))}
      </div>
      {open ? (
        <article className="expand">
          <div className="expand-media">
            {open.videoUrl ? (
              <VideoFrame url={open.videoUrl} title={open.title} />
            ) : (
              <Photo url={open.imageUrl} title={open.title} kicker={open.schoolShort} sizes="(max-width: 800px) 100vw, 50vw" />
            )}
          </div>
          <div className="expand-copy">
            <p className="eyebrow">{open.schoolName}</p>
            <h3>{open.title}</h3>
            <p>{open.when}</p>
            <p>{open.location || "Location not listed on the calendar."}</p>
            <p className="quiet">{open.description || "The calendar listing did not include a description."}</p>
            <Interest eventId={open.id} saved={open.saved} going={open.going} signedIn={signedIn} next={`/#for-you`} />
            <p>
              <Link href={`/events/${open.id}`}>Full listing</Link>
              {" · "}
              <button type="button" className="text-button" onClick={() => setOpenId(null)}>
                Close
              </button>
            </p>
          </div>
        </article>
      ) : null}
    </div>
  );
}
