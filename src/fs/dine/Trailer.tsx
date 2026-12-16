"use client";
/* Official trailer / teaser, muted autoplay loop (YouTube embed, no controls). The parent owns mute state and shows the mute icon.
   The poster stays visible until the player really reports "playing" and its own controls have faded, so there is never a black,
   half-loaded or greyed-out frame. If playback pauses, buffers or ends, the sharp poster comes back.
   The reveal is instant (no opacity fade). mode "cover" fills the box (scaled past it so the player title bar is cropped out); "fit" letterboxes at 16:9. */
import { useEffect, useRef, useState } from "react";

export function Trailer({ id, muted, start = 32, mode = "cover" }: { id: string; muted: boolean; start?: number; mode?: "cover" | "fit" }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [on, setOn] = useState(false);
  const tm = useRef<number>(0);
  const post = (msg: object) => { try { ref.current?.contentWindow?.postMessage(JSON.stringify(msg), "*"); } catch {} };
  useEffect(() => {
    const h = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow || typeof e.data !== "string") return;
      try {
        const j = JSON.parse(e.data);
        const st = j.event === "onStateChange" ? j.info : j.info && typeof j.info.playerState === "number" ? j.info.playerState : undefined;
        if (st === 1) { if (!tm.current) tm.current = window.setTimeout(() => { tm.current = 0; setOn(true); }, 4200); }
        else if (st === 0 || st === 2 || st === 3 || st === 5) { if (tm.current) { clearTimeout(tm.current); tm.current = 0; } setOn(false); }
      } catch {}
    };
    window.addEventListener("message", h);
    return () => { window.removeEventListener("message", h); if (tm.current) clearTimeout(tm.current); };
  }, []);
  useEffect(() => { if (on) post({ event: "command", func: muted ? "mute" : "unMute", args: "" }); }, [muted, on]);
  const src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&mute=1&controls=0&playsinline=1&loop=1&playlist=" + id + "&modestbranding=1&rel=0&iv_load_policy=3&disablekb=1&fs=0&start=" + start + "&enablejsapi=1";
  const hello = () => { for (const t of [0, 400, 1200, 2500]) setTimeout(() => post({ event: "listening", id: 1, channel: "widget" }), t); };
  return (
    <div className={"dd-trailer " + mode + (on ? " on" : "")} aria-hidden>
      <iframe ref={ref} src={src} title="Trailer" allow="autoplay; encrypted-media" tabIndex={-1} onLoad={hello} />
    </div>
  );
}
