import Link from "next/link";
import { Armchair, Glasses, GraduationCap, Guitar, Headphones, Lightbulb, Music, Palette, Paperclip, ShoppingCart, Smartphone, Sparkles } from "lucide-react";
import type { Poster } from "@/lib/poster";
import { Photo } from "./Photo";

const ICONS = [Headphones, Smartphone, Paperclip, Armchair, Sparkles, Guitar, GraduationCap, ShoppingCart, Palette, Lightbulb, Music, Glasses];

export function Mosaic({ events }: { events: Poster[] }) {
  if (events.length === 0) return null;
  return (
    <section className="band mosaic-band">
      <h2>By Fiveshare</h2>
      <div className="mosaic">
        {events.slice(0, 8).map((event) => (
          <Link key={event.id} href={`/events/${event.id}`} className="mosaic-card">
            <Photo url={event.imageUrl} title={event.title} kicker={event.schoolShort} sizes="(max-width: 700px) 45vw, 18vw" />
          </Link>
        ))}
        <div className="mosaic-icons" aria-hidden="true">
          {ICONS.map((Icon, index) => (
            <Icon key={index} strokeWidth={1.6} />
          ))}
        </div>
      </div>
    </section>
  );
}
