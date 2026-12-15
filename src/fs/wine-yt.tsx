"use client";
/* YouTube player for Wine: official trailers (film posts) and official music videos (music profile).
   It is YouTube's own embedded player (youtube-nocookie.com), shown INSIDE our card, but never before the person taps OUR play button: until then it is
   just the poster. The tap swaps the poster for the iframe with autoplay, so nothing loads from YouTube until then. It never links out on its own.
   The box is 16:9 at the card's width (height adapts), so there is no letterboxing. No blur. */
import { useState } from "react";

export const ytEmbedUrl = (id: string) => "https://www.youtube-nocookie.com/embed/" + id + "?playsinline=1&modestbranding=1&rel=0&autoplay=1";
/** YouTube serves a 4:3 hqdefault with black bars baked in; object-fit: cover into the 16:9 box crops them away exactly. */
export const ytPoster = (id: string) => "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
export const ytWatchUrl = (id: string) => "https://www.youtube.com/watch?v=" + id;

const PlayGlyph = () => <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden><path d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.6-6.8c.6-.4.6-1.3 0-1.7L9.6 4.3C8.9 3.9 8 4.4 8 5.2Z" fill="currentColor" /></svg>;

export function YtPlayer({ id, title, poster, autoStart = false, className = "" }: { id: string; title: string; poster?: string; autoStart?: boolean; className?: string }) {
  const [on, setOn] = useState(autoStart);
  return (
    <div className={"wyt " + className + (on ? " is-on" : "")}>
      {on ? (
        <iframe className="wyt__frame" src={ytEmbedUrl(id)} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <button type="button" className="wyt__poster" aria-label={"Play " + title} onClick={() => setOn(true)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={poster ?? ytPoster(id)} alt="" draggable={false} />
          <span className="wyt__play" aria-hidden><PlayGlyph /></span>
        </button>
      )}
    </div>
  );
}
