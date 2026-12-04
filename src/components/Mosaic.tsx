import Link from "next/link";
import { Armchair, GraduationCap, Guitar, Headphones, Lightbulb, Music, Palette, Paperclip, ShoppingCart, Smartphone, Sun } from "lucide-react";
import type { Poster } from "@/lib/poster";
import { InstagramFrame } from "./InstagramFrame";
import { Photo } from "./Photo";

/** Positions measured against the first-draft mosaic panel (page 5), as percentages of that panel. */
/** Tall columns measured off the first-draft mosaic. Most run most of the panel height. */
const SLOTS: { left: string; top: string; width: string; height: string }[] = [
  { left: "0%", top: "34%", width: "15%", height: "66%" },
  { left: "13%", top: "0%", width: "14%", height: "46%" },
  { left: "13%", top: "48%", width: "15%", height: "52%" },
  { left: "27%", top: "12%", width: "13%", height: "88%" },
  { left: "39%", top: "6%", width: "13%", height: "84%" },
  { left: "51%", top: "18%", width: "13%", height: "82%" },
  { left: "63%", top: "8%", width: "13%", height: "78%" },
  { left: "75%", top: "22%", width: "13%", height: "78%" },
  { left: "87%", top: "0%", width: "13%", height: "90%" },
];

const ICONS: { Icon: typeof Headphones; left: string; top: string }[] = [
  { Icon: Headphones, left: "1.5%", top: "16%" },
  { Icon: Smartphone, left: "29%", top: "26%" },
  { Icon: Sun, left: "41%", top: "6%" },
  { Icon: Guitar, left: "55%", top: "10%" },
  { Icon: GraduationCap, left: "66%", top: "4%" },
  { Icon: ShoppingCart, left: "79%", top: "14%" },
  { Icon: Paperclip, left: "2%", top: "78%" },
  { Icon: Lightbulb, left: "32%", top: "84%" },
  { Icon: Music, left: "68%", top: "82%" },
  { Icon: Palette, left: "90%", top: "78%" },
  { Icon: Armchair, left: "1%", top: "90%" },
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
          <svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.6" style={{ left: "52%", top: "88%", width: "3.6vw", height: "3.6vw" }}>
            <rect x="2" y="9" width="8" height="6" rx="3" />
            <rect x="14" y="9" width="8" height="6" rx="3" />
          </svg>
        </div>
      </div>
    </section>
  );
}
