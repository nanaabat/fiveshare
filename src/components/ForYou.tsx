"use client";

import Link from "next/link";
import { useState } from "react";
import type { Poster } from "@/lib/poster";
import { InstagramFrame } from "./InstagramFrame";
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
        {events.map((event, index) =>
          event.embedHtml ? (
            <a key={`${event.creditUrl}-${index}`} href={event.creditUrl || event.url} className="foryou-card" role="listitem" target="_blank" rel="noreferrer">
              <InstagramFrame html={event.embedHtml} title={event.credit || event.title} shape="port" />
              {event.credit ? <span className="ig-credit">{event.credit}</span> : null}
            </a>
          ) : event.credit && /on Flickr$/i.test(event.credit) ? (
            <a key={`${event.creditUrl}-${index}`} href={event.creditUrl || event.url} className="foryou-card" role="listitem" target="_blank" rel="noreferrer">
              <Photo url={event.imageUrl} title={event.title} sizes="9vw" display={420} position={event.objectPosition} crop={event.crop} />
              <span className="ig-credit">{event.credit}</span>
            </a>
          ) : (
            <button
              key={`${event.id}-${index}`}
              type="button"
              role="listitem"
              className={openId === event.id ? "foryou-card on" : "foryou-card"}
              aria-expanded={openId === event.id}
              onClick={() => setOpenId(openId === event.id ? null : event.id)}
            >
              <Photo url={event.imageUrl} title={event.title} sizes="9vw" display={420} position={event.objectPosition} crop={event.crop} />
              <span className="sr-only">{event.title}</span>
              {event.credit ? <span className="ig-credit">{event.credit}</span> : null}
            </button>
          ),
        )}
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
            {open.credit ? (
              <p className="quiet">
                Photo:{" "}
                {open.creditUrl ? (
                  <a href={open.creditUrl} target="_blank" rel="noreferrer">
                    {open.credit}
                  </a>
                ) : (
                  open.credit
                )}
              </p>
            ) : null}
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
