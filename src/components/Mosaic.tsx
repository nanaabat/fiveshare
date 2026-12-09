import Link from "next/link";
import { Armchair, GraduationCap, Guitar, Headphones, Lightbulb, Music, Palette, Paperclip, ShoppingCart, Smartphone, Sun } from "lucide-react";
import type { PlacedSlot } from "@/lib/mosaic-layout";
import type { Poster } from "@/lib/poster";
import { InstagramFrame } from "./InstagramFrame";
import { Photo } from "./Photo";

const MARKS = [Headphones, Smartphone, Sun, Guitar, GraduationCap, ShoppingCart, Paperclip, Lightbulb, Music, Palette, Armchair];

/** Icon box as a percentage of the mosaic panel. 3.7vw wide, and the panel is 62vw tall. */
const ICON_W = 3.7;
const ICON_H = (3.7 / 62) * 100;

function hitsPhoto(left: number, top: number, slots: PlacedSlot[]): boolean {
  const right = left + ICON_W;
  const bottom = top + ICON_H;
  return slots.some((slot) => left < slot.left + slot.width && right > slot.left && top < slot.top + slot.height && bottom > slot.top);
}

function iconSpots(slots: PlacedSlot[]): { left: number; top: number }[] {
  const spots: { left: number; top: number }[] = [];
  const columns = new Map<number, PlacedSlot[]>();
  for (const slot of slots) {
    const list = columns.get(slot.left) ?? [];
    list.push(slot);
    columns.set(slot.left, list);
  }
  for (const [left, column] of columns) {
    const ordered = [...column].sort((a, b) => a.top - b.top);
    const width = ordered[0]?.width ?? 10;
    const x = left + Math.max(0, (width - ICON_W) / 2);
    let cursor = 0;
    for (const slot of ordered) {
      if (slot.top - cursor >= ICON_H + 1) spots.push({ left: x, top: cursor + (slot.top - cursor - ICON_H) / 2 });
      cursor = slot.top + slot.height;
    }
    if (100 - cursor >= ICON_H + 1) spots.push({ left: x, top: cursor + Math.min(4, (100 - cursor - ICON_H) / 2) });
  }
  return spots.filter((spot) => spot.left >= 0 && spot.top >= 0 && !hitsPhoto(spot.left, spot.top, slots));
}

export function Mosaic({ events, slots }: { events: Poster[]; slots: PlacedSlot[] }) {
  const photos = events.filter((event) => event.embedHtml || event.imageUrl).slice(0, slots.length);
  if (photos.length === 0) return null;
  const placed = slots.slice(0, photos.length);
  const icons = iconSpots(placed);
  return (
    <section className="sheet mosaic-sheet">
      <h2>By Fiveshare</h2>
      <div className="mosaic">
        {photos.map((event, index) => {
          const slot = placed[index];
          return (
            <Link
              key={`${event.creditUrl || event.imageUrl}-${index}`}
              href={event.creditUrl || `/events/${event.id}`}
              className="mosaic-card"
              style={{ left: `${slot.left}%`, top: `${slot.top}%`, width: `${slot.width}%`, height: `${slot.height}%` }}
            >
              {event.embedHtml ? (
                <InstagramFrame html={event.embedHtml} title={event.credit || event.title} shape="port" />
              ) : (
                <Photo url={event.imageUrl} title={event.title} sizes="12vw" display={480} crop={event.crop} />
              )}
            </Link>
          );
        })}
        <div className="mosaic-icons" aria-hidden="true">
          {icons.map((spot, index) => {
            const Icon = MARKS[index % MARKS.length];
            return <Icon key={`${spot.left}-${spot.top}`} strokeWidth={3.2} style={{ left: `${spot.left}%`, top: `${spot.top}%` }} />;
          })}
        </div>
      </div>
    </section>
  );
}
