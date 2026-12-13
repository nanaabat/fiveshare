"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Poster } from "@/lib/poster";
import { Photo } from "./Photo";
import { VideoFrame } from "./VideoFrame";

export function HeroSlideshow({ slides }: { slides: Poster[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    setReduce(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  useEffect(() => {
    if (paused || slides.length < 2) return;
    const timer = setInterval(() => setIndex((current) => (current + 1) % slides.length), 7000);
    return () => clearInterval(timer);
  }, [paused, slides.length]);

  if (slides.length === 0) {
    return (
      <div className="hero-empty">
        <p>No recommended events with a photo in this window yet.</p>
      </div>
    );
  }

  return (
    <div className="hero-stage">
      {slides.map((slide, slideIndex) => {
        const active = slideIndex === index;
        return (
          <div className={active ? "hero-slide on" : "hero-slide"} key={slide.id} aria-hidden={!active}>
            {active && slide.videoUrl && !reduce ? (
              <VideoFrame url={slide.videoUrl} autoplay title={slide.title} />
            ) : (
              <Photo url={slide.imageUrl} title={slide.title} kicker={slide.schoolShort} sizes="100vw" />
            )}
            <div className="hero-copy">
              <p>{slide.schoolName}</p>
              <h2>
                <Link href={`/events/${slide.id}`}>{slide.title}</Link>
              </h2>
              <p>
                {slide.when}
                {slide.location ? ` · ${slide.location}` : ""}
              </p>
            </div>
          </div>
        );
      })}
      <div className="hero-controls">
        <button type="button" onClick={() => setPaused((value) => !value)}>
          {paused ? "Play slideshow" : "Pause slideshow"}
        </button>
        <span>
          {index + 1} / {slides.length}
        </span>
      </div>
    </div>
  );
}
