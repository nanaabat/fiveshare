"use client";

import { useState } from "react";
import { mediaSrc, mediaWidth, palette } from "@/lib/poster";

export function TypeCard({ title, kicker }: { title: string; kicker?: string }) {
  const colors = palette(title);
  const mark = title.replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase() || "F";
  return (
    <div className="type-card" style={{ background: `linear-gradient(160deg, ${colors.wash}, #070707 78%)`, color: colors.ink }}>
      <b aria-hidden="true">{mark}</b>
      {kicker ? <span>{kicker}</span> : null}
    </div>
  );
}

function srcSetFor(url: string, display: number): string {
  const widths = [...new Set([display, display * 2, display * 3].map((value) => mediaWidth(value)))];
  return widths.map((width) => `${mediaSrc(url, width)} ${width}w`).join(", ");
}

export function Photo({
  url,
  title,
  kicker,
  sizes,
  display = 280,
  position,
  crop,
}: {
  url: string | null;
  title: string;
  kicker?: string;
  sizes: string;
  display?: number;
  position?: string | null;
  crop?: { x: number; y: number; w: number; h: number } | null;
}) {
  const [broken, setBroken] = useState(false);
  if (!url || broken || /instagram\.com/i.test(url)) return <TypeCard title={title} kicker={kicker} />;
  const retina = mediaWidth(display * 2);
  const shared = {
    alt: title,
    sizes,
    src: mediaSrc(url, retina),
    srcSet: srcSetFor(url, display),
    onError: () => setBroken(true),
  };
  if (crop && crop.w > 0 && crop.h > 0 && crop.w < 0.998) {
    return (
      <span className="fit-frame">
        <img
          {...shared}
          style={{
            width: `${100 / crop.w}%`,
            height: `${100 / crop.h}%`,
            left: `${(-crop.x / crop.w) * 100}%`,
            top: `${(-crop.y / crop.h) * 100}%`,
          }}
        />
      </span>
    );
  }
  return <img {...shared} style={{ objectPosition: position || "center 32%" }} />;
}
