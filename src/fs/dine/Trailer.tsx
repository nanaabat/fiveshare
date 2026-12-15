"use client";
/* Official trailer / aftermovie, muted autoplay (YouTube embed, no controls). The parent owns the mute state and shows the mute icon top-right. */
import { useEffect, useRef, useState } from "react";

export function Trailer({ id, muted }: { id: string; muted: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [on, setOn] = useState(false);
  const post = (func: string) => { try { ref.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args: "" }), "*"); } catch {} };
  useEffect(() => { if (!on) return; post(muted ? "mute" : "unMute"); }, [muted, on]);
  const src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&mute=1&controls=0&playsinline=1&loop=1&playlist=" + id + "&modestbranding=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&start=28&enablejsapi=1";
  return (
    <div className={"dd-trailer" + (on ? " on" : "")} aria-hidden>
      <iframe ref={ref} src={src} title="Trailer" allow="autoplay; encrypted-media" tabIndex={-1} onLoad={() => setTimeout(() => setOn(true), 1600)} />
    </div>
  );
}
