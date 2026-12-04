import Link from "next/link";
import { Armchair, GraduationCap, Guitar, Headphones, Lightbulb, Music, Palette, Paperclip, ShoppingCart, Smartphone, Sun } from "lucide-react";
import type { Poster } from "@/lib/poster";
import { InstagramFrame } from "./InstagramFrame";
import { Photo } from "./Photo";

/** Positions measured against the first-draft mosaic panel (page 5), as percentages of that panel. */
/** Tall columns measured off the first-draft mosaic. Most run most of the panel height. */
/** Columns leave gutters wider than an icon so the marks sit on black. */
const SLOTS: { left: string; top: string; width: string; height: string }[] = [
  { left: "0%", top: "24%", width: "12%", height: "76%" },
  { left: "17.5%", top: "0%", width: "12%", height: "42%" },
  { left: "17.5%", top: "50%", width: "12%", height: "50%" },
  { left: "35%", top: "8%", width: "12%", height: "78%" },
  { left: "52.5%", top: "4%", width: "12%", height: "68%" },
  { left: "70%", top: "16%", width: "12%", height: "62%" },
  { left: "87.5%", top: "0%", width: "12.5%", height: "44%" },
  { left: "87.5%", top: "52%", width: "12.5%", height: "48%" },
];

const ICONS: { Icon: typeof Headphones; left: string; top: string }[] = [
  { Icon: Headphones, left: "1%", top: "4%" },
  { Icon: Smartphone, left: "13.2%", top: "8%" },
  { Icon: Sun, left: "30.4%", top: "2%" },
  { Icon: Guitar, left: "47.8%", top: "2%" },
  { Icon: GraduationCap, left: "65.2%", top: "2%" },
  { Icon: ShoppingCart, left: "82.6%", top: "8%" },
  { Icon: Paperclip, left: "13.2%", top: "78%" },
  { Icon: Lightbulb, left: "30.4%", top: "88%" },
  { Icon: Music, left: "65.2%", top: "84%" },
  { Icon: Palette, left: "82.6%", top: "78%" },
  { Icon: Armchair, left: "13.2%", top: "90%" },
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
            <Icon key={index} strokeWidth={3.2} style={{ left, top, width: "3.7vw", height: "3.7vw" }} />
          ))}
          <svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.6" style={{ left: "47.6%", top: "86%", width: "3.7vw", height: "3.7vw" }}>
            <rect x="2" y="9" width="8" height="6" rx="3" />
            <rect x="14" y="9" width="8" height="6" rx="3" />
          </svg>
        </div>
      </div>
    </section>
  );
}
