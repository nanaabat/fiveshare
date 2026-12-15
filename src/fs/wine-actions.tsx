"use client";
/* Wine per-post action sheets (the glass sheet in wine-join-sheet.tsx, one set of rows per post type). Opened from the post's action button / pill, whose label
   is contextual: Join (music, game, books) / Watch (film) / Reserve (restaurant) / Tickets (party, trip).
   Links: anything that is NOT a verified real page is built from the post's EXAMPLE handle and is flagged example: true -> the row subtitle says "example" and the code says EXAMPLE.
   Verified real: none for these example posts (the restaurants, events and the Dune watch-on provider are fake / unverified), so every link below is an example search link,
   except Directions which is a plain maps query and Share which is the browser's native share sheet (fallback: copy link). Calendar files are generated locally (.ics). */
import type { WinePost } from "./wine-feed";
import type { SheetRow, ActionCtx } from "./wine-join-sheet";
import { UploadI, NoteI } from "./wine-music";

const I = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true } as const;
const S = { stroke: "#fff", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" } as const;
export const TicketI = () => <svg {...I}><path d="M3.8 8.6A1.6 1.6 0 0 1 5.4 7h13.2a1.6 1.6 0 0 1 1.6 1.6v2a2 2 0 0 0 0 2.8v2a1.6 1.6 0 0 1-1.6 1.6H5.4a1.6 1.6 0 0 1-1.6-1.6v-2a2 2 0 0 0 0-2.8v-2Z" {...S} /><path d="M14.2 7.4v9.2" stroke="#fff" strokeWidth="1.7" strokeDasharray="1.7 2.3" /></svg>;
export const CalI = () => <svg {...I}><rect x="4" y="5.4" width="16" height="14.6" rx="3" {...S} /><path d="M4 10.2h16M8.4 3.6v3.6M15.6 3.6v3.6M12 13.4v3.4M10.3 15.1h3.4" {...S} /></svg>;
export const DirI = () => <svg {...I}><path d="M12 21s6.4-5.5 6.4-10.7a6.4 6.4 0 1 0-12.8 0C5.6 15.5 12 21 12 21Z" {...S} /><circle cx="12" cy="10.2" r="2.2" {...S} /></svg>;
export const ReserveI = () => <svg {...I}><path d="M7.4 3.4v6.6a2 2 0 0 0 2 2v8.4M11.4 3.4V10a2 2 0 0 1-2 2M16.6 3.4c-1.7 1.4-2.5 3.5-2.5 5.9 0 1.7.8 2.8 2.5 2.8v8.3" {...S} /></svg>;
export const MenuI = () => <svg {...I}><path d="M6.2 4.2h11.6a1.4 1.4 0 0 1 1.4 1.4v13a1.4 1.4 0 0 1-1.4 1.4H6.2a1.4 1.4 0 0 1-1.4-1.4v-13a1.4 1.4 0 0 1 1.4-1.4ZM8.4 9h7.2M8.4 12.4h7.2M8.4 15.8h4.4" {...S} /></svg>;
export const PlayI = () => <svg {...I}><circle cx="12" cy="12" r="8.4" {...S} /><path d="M10.2 8.9v6.2l5.1-3.1-5.1-3.1Z" {...S} /></svg>;
export const TvI = () => <svg {...I}><rect x="3.6" y="5.4" width="16.8" height="11.4" rx="2.4" {...S} /><path d="M9 20h6M12 16.8V20" {...S} /></svg>;
export const BookmarkI = () => <svg {...I}><path d="M7 4.4h10a1.2 1.2 0 0 1 1.2 1.2v14.2L12 15.9l-6.2 3.9V5.6A1.2 1.2 0 0 1 7 4.4Z" {...S} /></svg>;

export type ActionDeps = { inPlan: boolean; addPlan: () => void; togglePlan: () => void; playTrailer: () => void; notify: (m: string) => void };

/** Native share sheet when the browser has one, otherwise copy the link. Returns nothing; reports through notify. */
export async function shareLink(title: string, url: string, notify: (m: string) => void) {
  try { if (typeof navigator !== "undefined" && typeof navigator.share === "function") { await navigator.share({ title, text: title, url }); return; } } catch { return; /* cancelled */ }
  try { await navigator.clipboard.writeText(url); notify("Link copied"); } catch { notify("Couldn't copy the link"); }
}

/** "Candle Table" from the example handle "candle.table". */
export const placeName = (who: string) => who.replace(/[._]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const enc = encodeURIComponent;
/** Dates in the example titles look like "Dec 31", "Dec 19 to 21", "Dec 17". All-day events (the examples have no times). */
export function eventDates(title: string, now = new Date()): { start: Date; end: Date } | null {
  const m = title.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (\d{1,2})(?: to (\d{1,2}))?/);
  if (!m) return null;
  const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(m[1]);
  let y = now.getFullYear(); let start = new Date(y, mon, +m[2]);
  if (start.getTime() < now.getTime() - 86400000 * 2) { y += 1; start = new Date(y, mon, +m[2]); }
  const end = new Date(y, mon, +(m[3] ?? m[2]) + 1);
  return { start, end };
}
const ymd = (d: Date) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
export function icsFor(post: WinePost): string | null {
  const d = eventDates(post.title); if (!d) return null;
  const esc = (t: string) => t.replace(/([,;\\])/g, "\\$1");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//five//Wine example//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT", "UID:" + post.id + "@five.example", "DTSTAMP:" + new Date().toISOString().replace(/[-:]|\.\d{3}/g, ""),
    "DTSTART;VALUE=DATE:" + ymd(d.start), "DTEND;VALUE=DATE:" + ymd(d.end), "SUMMARY:" + esc(post.title.split(" · ")[0]), "DESCRIPTION:" + esc("Example event from five Wine (" + post.who + "). Not a real booking."), "END:VEVENT", "END:VCALENDAR"].join("\r\n") + "\r\n";
}
export function downloadIcs(post: WinePost, notify: (m: string) => void) {
  const ics = icsFor(post); if (!ics) { notify("No date on this post"); return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  a.download = post.id.replace(/[^a-z0-9-]/gi, "") + ".ics"; document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/** The contextual action label (button / pill). */
export const actionLabel = (p: WinePost): string => p.playlist ? "Join" : p.kind === "film" ? "Watch" : p.kind === "dinner" ? "Reserve" : p.kind === "party" || p.kind === "trip" ? "Tickets" : "Join";
export const postUrl = (p: WinePost) => (typeof location !== "undefined" ? location.origin + location.pathname : "") + "#wine-" + p.id;

/** Rows for a non-playlist post. (Playlist posts use the Spotify rows built inside WineJoinSheet.) */
export function buildActions(post: WinePost, d: ActionDeps): ActionCtx {
  const name = placeName(post.who);
  const share: SheetRow = { key: "share", icon: <UploadI />, title: "Share", sub: "Send this post or copy its link", on: true, act: () => void shareLink(post.title, postUrl(post), d.notify) };
  const directions: SheetRow = { key: "dir", icon: <DirI />, title: "Directions", sub: "Open " + name + " in Maps", on: true, href: "https://www.google.com/maps/search/?api=1&query=" + enc(name + (post.kind === "dinner" ? " restaurant" : "")), example: true };
  let rows: SheetRow[];
  if (post.kind === "film") {
    rows = [
      // Watch on <provider>: only with a verified title-page URL (post.watchOn); hidden otherwise (Dune is theatres-only for now).
      ...(post.watchOn ? [{ key: "watch", icon: <TvI />, title: "Watch on " + post.watchOn.label, sub: "Opens the title page", on: true, href: post.watchOn.url } as SheetRow] : []),
      { key: "trailer", icon: <PlayI />, title: "Play trailer", sub: "Plays in this post", on: true, act: d.playTrailer },
      { key: "save", icon: <BookmarkI />, title: d.inPlan ? "Saved to watch" : "Save to watch", sub: d.inPlan ? "Tap to remove it from Plans" : "Keeps it in your Plans on this device", on: true, act: d.togglePlan },
      share,
    ];
  } else if (post.kind === "dinner") {
    rows = [
      // EXAMPLE links: the restaurants are made up, so these are OpenTable / web searches for the example name, not real bookings.
      { key: "reserve", icon: <ReserveI />, title: "Reserve a table", sub: "Search " + name + " on OpenTable", on: true, href: "https://www.opentable.com/s?term=" + enc(name), example: true, act: d.addPlan },
      directions,
      { key: "menu", icon: <MenuI />, title: "Menu", sub: "Search the menu for " + name, on: true, href: "https://www.google.com/search?q=" + enc(name + " restaurant menu"), example: true },
      share,
    ];
  } else {
    const ev = post.kind === "party" || post.kind === "trip";
    rows = [
      // EXAMPLE link: Eventbrite search for the example event name.
      { key: "tickets", icon: <TicketI />, title: ev ? "Get tickets" : "Join the event", sub: "Search " + name + " on Eventbrite", on: true, href: "https://www.eventbrite.com/d/online/" + enc(name.toLowerCase()) + "/", example: true, act: d.addPlan },
      { key: "cal", icon: <CalI />, title: "Add to calendar", sub: eventDates(post.title) ? "Downloads a calendar file (.ics) for " + eventDates(post.title)!.start.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "No date on this post", on: !!eventDates(post.title), act: () => { downloadIcs(post, d.notify); d.addPlan(); } },
      directions,
      share,
    ];
  }
  return { type: "actions", title: post.title, rows };
}
export { NoteI };
