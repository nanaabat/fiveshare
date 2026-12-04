import Link from "next/link";
import { Armchair, GraduationCap, Guitar, Headphones, Lightbulb, Music, Palette, Paperclip, ShoppingCart, Smartphone, Sun } from "lucide-react";
import type { Poster } from "@/lib/poster";
import { Photo } from "./Photo";

const ICONS = [Headphones, Smartphone, Sun, Guitar, GraduationCap, ShoppingCart, Paperclip, Lightbulb, Music, Palette, Armchair];

export function Mosaic({ events }: { events: Poster[] }) {
  const columns = [0, 1, 2, 3, 4, 5].map((index) => events.filter((_, eventIndex) => eventIndex % 6 === index));
  if (events.length === 0) return null;
  return (
    <section className="sheet mosaic-sheet">
      <h2>By Fiveshare</h2>
      <div className="mosaic">
        {columns.map((column, index) => (
          <div className={`mosaic-col col-${index}`} key={index}>
            {column.map((event) => (
              <Link key={event.id} href={`/events/${event.id}`} className="mosaic-card">
                <Photo url={event.imageUrl} title={event.title} sizes="16vw" display={240} />
              </Link>
            ))}
          </div>
        ))}
        <div className="mosaic-icons" aria-hidden="true">
          {ICONS.map((Icon, index) => (
            <Icon key={index} strokeWidth={1.75} />
          ))}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
            <path d="M3 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0" />
            <rect x="2" y="8" width="8" height="6" rx="3" />
            <rect x="14" y="8" width="8" height="6" rx="3" />
          </svg>
        </div>
      </div>
    </section>
  );
}
