import Link from "next/link";
import { Armchair, Glasses, GraduationCap, Guitar, Headphones, Lightbulb, Music, Palette, Paperclip, ShoppingCart, Smartphone, Sun } from "lucide-react";
import { MOSAIC_TILE_WIDTH, type PlacedSlot } from "@/lib/mosaic-layout";
import type { Poster } from "@/lib/poster";
import { InstagramFrame } from "./InstagramFrame";
import { Photo } from "./Photo";

const MARKS = [Headphones, Smartphone, Sun, Guitar, GraduationCap, ShoppingCart, Paperclip, Lightbulb, Glasses, Music, Palette, Armchair];

/** Icon box as a percentage of the mosaic panel. 4.6vw wide, and the panel is 81.2vw tall. */
const ICON_W = 4.6;
const ICON_H = (4.6 / 81.2) * 100;
/** Black cell must be tall enough for an icon. The title band is smaller than this, so icons stay out of it. */
const MIN_CELL = 11;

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
    const x = left + Math.max(0, (slotWidth(ordered[0]) - ICON_W) / 2);
    let cursor = 0;
    for (const slot of ordered) {
      if (slot.top - cursor >= MIN_CELL) spots.push({ left: x, top: cursor + (slot.top - cursor - ICON_H) / 2 });
      cursor = slot.top + slot.height;
    }
    if (100 - cursor >= MIN_CELL) spots.push({ left: x, top: cursor + (100 - cursor - ICON_H) / 2 });
  }
  return spots.filter((spot) => spot.left >= 0 && spot.top >= 0 && !hitsPhoto(spot.left, spot.top, slots)).slice(0, MARKS.length);
}

function slotWidth(slot: PlacedSlot | undefined): number {
  return slot?.width ?? MOSAIC_TILE_WIDTH;
}

export function Mosaic({ events, slots }: { events: Poster[]; slots: PlacedSlot[] }) {
  const photos = events.filter((event) => event.embedHtml || event.imageUrl).slice(0, slots.length);
  if (photos.length === 0) return null;
  const placed = slots.slice(0, photos.length);
  const icons = iconSpots(placed);
  return (
    <section className="sheet mosaic-sheet">
      <div className="mosaic">
        <h2>By Fiveshare</h2>
        {photos.map((event, index) => {
          const slot = placed[index];
          const href = event.creditUrl || `/events/${event.id}`;
          const style = { left: `${slot.left}%`, top: `${slot.top}%`, width: `${slot.width}%`, height: `${slot.height}%` };
          const media = event.embedHtml ? (
            <InstagramFrame html={event.embedHtml} title={event.credit || event.title} shape="port" />
          ) : (
            <Photo url={event.imageUrl} title={event.title} sizes="12vw" display={480} crop={event.crop} />
          );
          const credit = event.credit ? <span className="ig-credit">{event.credit}</span> : null;
          if (href.startsWith("http")) {
            return (
              <a key={`${href}-${index}`} href={href} className="mosaic-card" style={style} target="_blank" rel="noreferrer">
                {media}
                {credit}
              </a>
            );
          }
          return (
            <Link key={`${href}-${index}`} href={href} className="mosaic-card" style={style}>
              {media}
              {credit}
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
