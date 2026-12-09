import Link from "next/link";
import { Armchair, Glasses, GraduationCap, Guitar, Headphones, Lightbulb, Music, Palette, Paperclip, ShoppingCart, Smartphone, Sun } from "lucide-react";
import { columnLeft, MOSAIC_TILE_WIDTH, type PlacedSlot } from "@/lib/mosaic-layout";
import type { Poster } from "@/lib/poster";
import { InstagramFrame } from "./InstagramFrame";
import { Photo } from "./Photo";

const MARKS = [Headphones, Smartphone, Sun, Guitar, GraduationCap, ShoppingCart, Paperclip, Lightbulb, Glasses, Music, Palette, Armchair];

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
  const gutter = columnLeft(1) - MOSAIC_TILE_WIDTH;
  for (let column = 0; column < 6; column += 1) {
    const left = columnLeft(column) + MOSAIC_TILE_WIDTH + (gutter - ICON_W) / 2;
    for (const top of [1.5, 34, 68]) {
      if (!hitsPhoto(left, top, slots)) spots.push({ left, top });
    }
  }
  const columns = new Map<number, PlacedSlot[]>();
  for (const slot of slots) {
    const list = columns.get(slot.left) ?? [];
    list.push(slot);
    columns.set(slot.left, list);
  }
  for (const [left, column] of columns) {
    const ordered = [...column].sort((a, b) => a.top - b.top);
    const x = left + Math.max(0, (MOSAIC_TILE_WIDTH - ICON_W) / 2);
    let cursor = 0;
    for (const slot of ordered) {
      if (slot.top - cursor >= ICON_H + 0.6) spots.push({ left: x, top: cursor + (slot.top - cursor - ICON_H) / 2 });
      cursor = slot.top + slot.height;
    }
    if (100 - cursor >= ICON_H + 0.6) spots.push({ left: x, top: Math.min(96, cursor + 1) });
  }
  const unique = spots.filter((spot, index) => spots.findIndex((other) => Math.abs(other.left - spot.left) < 1 && Math.abs(other.top - spot.top) < 2) === index);
  return unique.filter((spot) => spot.left >= 0 && spot.top >= 0 && spot.left < 97 && !hitsPhoto(spot.left, spot.top, slots)).slice(0, MARKS.length);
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
