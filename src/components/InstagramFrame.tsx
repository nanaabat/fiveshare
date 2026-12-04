"use client";

import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    instgrm?: { Embeds: { process: () => void } };
  }
}

function markup(html: string): string {
  return html.replace(/<script[\s\S]*?<\/script>/gi, "");
}

function mountEmbeds() {
  if (window.instgrm?.Embeds) {
    window.instgrm.Embeds.process();
    return;
  }
  if (document.querySelector("script[data-ig-embed]")) return;
  const script = document.createElement("script");
  script.src = "https://www.instagram.com/embed.js";
  script.async = true;
  script.dataset.igEmbed = "true";
  script.onload = () => window.instgrm?.Embeds.process();
  document.body.appendChild(script);
}

/** Official oEmbed HTML, mounted when the card nears the viewport. The script is loaded once. */
export function InstagramFrame({ html, title, shape }: { html: string; title: string; shape: "land" | "port" | "feature" }) {
  const frame = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setReady(true);
        observer.disconnect();
      },
      { rootMargin: "400px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (ready) mountEmbeds();
  }, [ready]);
  return (
    <div ref={frame} className={`ig-clip ig-${shape}`}>
      {ready ? <div className="ig-scale" dangerouslySetInnerHTML={{ __html: markup(html) }} /> : <span className="sr-only">{title}</span>}
    </div>
  );
}
