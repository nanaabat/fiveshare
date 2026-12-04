"use client";

import { useState } from "react";
import { mediaSrc, palette } from "@/lib/poster";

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

export function Photo({
  url,
  title,
  kicker,
  sizes,
}: {
  url: string | null;
  title: string;
  kicker?: string;
  sizes: string;
}) {
  const [broken, setBroken] = useState(false);
  if (!url || broken) return <TypeCard title={title} kicker={kicker} />;
  return (
    <img
      alt=""
      sizes={sizes}
      src={mediaSrc(url, 800)}
      srcSet={`${mediaSrc(url, 480)} 480w, ${mediaSrc(url, 800)} 800w, ${mediaSrc(url, 1200)} 1200w, ${mediaSrc(url, 1600)} 1600w`}
      onError={() => setBroken(true)}
    />
  );
}
