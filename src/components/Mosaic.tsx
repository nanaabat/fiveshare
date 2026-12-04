import Link from "next/link";
import { Armchair, GraduationCap, Guitar, Headphones, Lightbulb, Music, Palette, Paperclip, ShoppingCart, Smartphone, Sun } from "lucide-react";
import type { Poster } from "@/lib/poster";
import { InstagramFrame } from "./InstagramFrame";
import { Photo } from "./Photo";

/** Positions measured against the first-draft mosaic panel (page 5), as percentages of that panel. */
const SLOTS: { left: string; top: string; width: string; height: string }[] = [
  { left: "0%", top: "30%", width: "14%", height: "52%" },
  { left: "12%", top: "4%", width: "13%", height: "46%" },
  { left: "13%", top: "42%", width: "14%", height: "40%" },
  { left: "26%", top: "50%", width: "13%", height: "46%" },
  { left: "38%", top: "16%", width: "13%", height: "58%" },
  { left: "50%", top: "26%", width: "13%", height: "55%" },
  { left: "62%", top: "20%", width: "12%", height: "46%" },
  { left: "73%", top: "40%", width: "14%", height: "52%" },
  { left: "87%", top: "6%", width: "13%", height: "62%" },
];

const ICONS: { Icon: typeof Headphones; left: string; top: string }[] = [
  { Icon: Headphones, left: "3%", top: "18%" },
  { Icon: Smartphone, left: "30%", top: "28%" },
  { Icon: Sun, left: "43%", top: "8%" },
  { Icon: Guitar, left: "56%", top: "16%" },
  { Icon: GraduationCap, left: "69%", top: "8%" },
  { Icon: ShoppingCart, left: "80%", top: "26%" },
  { Icon: Paperclip, left: "8%", top: "62%" },
  { Icon: Lightbulb, left: "34%", top: "72%" },
  { Icon: Music, left: "70%", top: "78%" },
  { Icon: Palette, left: "94%", top: "70%" },
  { Icon: Armchair, left: "4%", top: "88%" },
];

export function Mosaic({ events }: { events: Poster[] }) {
  const photos = events.filter((event) => event.embedHtml || (event.imageUrl && event.imageKind === "photo")).slice(0, SLOTS.length);
  if (photos.length === 0) return null;
  return (
    <section className="sheet mosaic-sheet">
      <h2>By Fiveshare</h2>
      <div className="mosaic">
        {photos.map((event, index) => (
          <Link key={`${event.creditUrl || event.imageUrl}-${index}`} href={event.creditUrl || `/events/${event.id}`} className="mosaic-card" style={SLOTS[index]}>
            {event.embedHtml ? (
              <InstagramFrame html={event.embedHtml} title={event.credit || event.title} shape="port" />
            ) : (
              <Photo url={event.imageUrl} title={event.title} sizes="16vw" display={320} position={event.objectPosition} />
            )}
            {event.credit ? <span className="ig-credit">{event.credit}</span> : null}
          </Link>
        ))}
        <div className="mosaic-icons" aria-hidden="true">
          {ICONS.map(({ Icon, left, top }, index) => (
            <Icon key={index} strokeWidth={1.75} style={{ left, top }} />
          ))}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" style={{ left: "54%", top: "90%" }}>
            <rect x="2" y="9" width="8" height="6" rx="3" />
            <rect x="14" y="9" width="8" height="6" rx="3" />
          </svg>
        </div>
      </div>
    </section>
  );
}
