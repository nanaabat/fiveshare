"use client";

import { videoEmbed } from "@/lib/poster";

export function VideoFrame({ url, autoplay = false, title }: { url: string; autoplay?: boolean; title: string }) {
  const embed = videoEmbed(url);
  if (!embed) return null;
  if (embed.kind === "file") {
    return <video className="video-frame" src={embed.src} controls autoPlay={autoplay} muted={autoplay} playsInline />;
  }
  const src = autoplay ? `${embed.src}${embed.src.includes("?") ? "&" : "?"}autoplay=1&mute=1` : embed.src;
  return <iframe className="video-frame" src={src} title={title} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />;
}
