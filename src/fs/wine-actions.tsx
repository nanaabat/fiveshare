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

export type ActionDeps = { inCart?: boolean; toggleCart?: () => void; addIngredients?: () => void; inPlan: boolean; addPlan: () => void; togglePlan: () => void; playTrailer: () => void; notify: (m: string) => void };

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
/** v10: dated catalog posts carry post.date ("2026-12-16", all day); older example posts fall back to the date in the title. */
export const postDates = (post: WinePost): { start: Date; end: Date } | null => { if (post.date) { const s = new Date(post.date + "T12:00:00"); const e = new Date(s); e.setDate(e.getDate() + 1); return { start: s, end: e }; } return eventDates(post.title); };
const ymd = (d: Date) => d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
export function icsFor(post: WinePost): string | null {
  const d = postDates(post); if (!d) return null;
  const esc = (t: string) => t.replace(/([,;\\])/g, "\\$1");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//five//Wine example//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT", "UID:" + post.id + "@five.example", "DTSTAMP:" + new Date().toISOString().replace(/[-:]|\.\d{3}/g, ""),
    "DTSTART;VALUE=DATE:" + ymd(d.start), "DTEND;VALUE=DATE:" + ymd(d.end), "SUMMARY:" + esc(post.title.split(" · ")[0]), "DESCRIPTION:" + esc("From five Wine (" + post.who + "). A reminder, not a booking."), "END:VEVENT", "END:VCALENDAR"].join("\r\n") + "\r\n";
}
export function downloadIcs(post: WinePost, notify: (m: string) => void) {
  const ics = icsFor(post); if (!ics) { notify("No date on this post"); return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
  a.download = post.id.replace(/[^a-z0-9-]/gi, "") + ".ics"; document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const CartI = () => <svg {...I}><path d="M3.6 4.4h2.4l2 10h9.6l1.8-7.2H7M9.4 19.4h.01M16.6 19.4h.01" {...S} /></svg>;
const BookI = () => <svg {...I}><path d="M5 5.4A1.4 1.4 0 0 1 6.4 4H12v15.4H6.4A1.4 1.4 0 0 0 5 20.8V5.4ZM19 5.4A1.4 1.4 0 0 0 17.6 4H12v15.4h5.6a1.4 1.4 0 0 1 1.4 1.4V5.4Z" {...S} /></svg>;
const LinkI = () => <svg {...I}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1" {...S} /></svg>;

/** The contextual action label (button / pill), by v10 content group. */
export const actionLabel = (p: WinePost): string => p.playlist ? "Join" : p.group === "prime" || p.group === "kdrama" ? "Watch" : p.group === "game" ? "Play" : p.group === "theater" ? "Tickets" : p.group === "restaurant" ? "Reserve" : p.group === "event" ? (p.links?.tickets ? "Tickets" : "Details") : p.group === "trip" ? "Trip" : p.group === "recipe" ? "Cook" : p.kind === "film" ? "Watch" : p.kind === "dinner" ? "Reserve" : p.kind === "party" || p.kind === "trip" ? "Tickets" : "Join";
export const postUrl = (p: WinePost) => (typeof location !== "undefined" ? location.origin + location.pathname : "") + "#wine-" + p.id;
const dayLabel = (p: WinePost) => p.date ? new Date(p.date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";

/** Rows for a non-playlist post. Links are used only when verified (post.links, checked when the catalog was built); otherwise the row is an EXAMPLE search link and says so, or is left out. */
export function buildActions(post: WinePost, d: ActionDeps): ActionCtx {
  const L = post.links || {}; const g = post.group; const name = post.title.split(" · ")[0];
  const share: SheetRow = { key: "share", icon: <UploadI />, title: "Share", sub: "Send this post or copy its link", on: true, act: () => void shareLink(post.title, postUrl(post), d.notify) };
  const cart: SheetRow = { key: "cart", icon: <CartI />, title: d.inCart ? "In your cart" : "Add to cart", sub: d.inCart ? "Tap to remove it" : "Collect it, then make a list from your cart", on: true, act: d.toggleCart };
  const save: SheetRow = { key: "save", icon: <BookmarkI />, title: d.inPlan ? "Saved" : "Save", sub: d.inPlan ? "Tap to remove it from Plans" : "Keeps it in your Plans on this device", on: true, act: d.togglePlan };
  const cal: SheetRow = { key: "cal", icon: <CalI />, title: "Add to calendar", sub: postDates(post) ? "Downloads a calendar file (.ics) for " + (dayLabel(post) || postDates(post)!.start.toLocaleDateString("en-US", { month: "short", day: "numeric" })) : "No date on this post", on: !!postDates(post), act: () => { downloadIcs(post, d.notify); d.addPlan(); } };
  const trailer: SheetRow = { key: "trailer", icon: <PlayI />, title: "Play trailer", sub: "Plays in this post", on: true, act: d.playTrailer };
  const dir: SheetRow = { key: "dir", icon: <DirI />, title: "Directions", sub: post.address ? "Open " + post.address.split(",").slice(0, 2).join(",") + " in Maps" : "Search " + name + " in Maps", on: true, href: "https://www.google.com/maps/search/?api=1&query=" + enc(post.address || name + " " + (post.city || "")), example: !post.address };
  let rows: SheetRow[];
  if (g === "prime" || g === "kdrama") {
    rows = [...(L.watchOn ? [{ key: "watch", icon: <TvI />, title: "Watch on " + L.watchOn.label, sub: "Opens the title page", on: true, href: L.watchOn.url } as SheetRow] : []), ...(post.clips[0]?.yt ? [trailer] : []), cal, save, cart, share];
  } else if (g === "game") {
    rows = [...(post.clips[0]?.yt ? [trailer] : []), cal, save, cart, share];
  } else if (g === "theater") {
    rows = [...(L.tickets ? [{ key: "tickets", icon: <TicketI />, title: "Get tickets", sub: "Broadway.com schedule and seats", on: true, href: L.tickets } as SheetRow] : []), ...(post.clips[0]?.yt ? [trailer] : []), cal, save, cart, share];
  } else if (g === "restaurant") {
    rows = [
      L.reserve ? { key: "reserve", icon: <ReserveI />, title: "Reserve a table", sub: "Opens " + (/resy/.test(L.reserve) ? "Resy" : /opentable/.test(L.reserve) ? "OpenTable" : "the booking page"), on: true, href: L.reserve, act: d.addPlan } : { key: "reserve", icon: <ReserveI />, title: "Find a table", sub: "Search " + name + " on OpenTable", on: true, href: "https://www.opentable.com/s?term=" + enc(name), example: true, act: d.addPlan },
      dir,
      L.menu ? { key: "menu", icon: <MenuI />, title: "Menu", sub: "Opens the restaurant's menu", on: true, href: L.menu } : L.site ? { key: "menu", icon: <MenuI />, title: "Website", sub: "Opens the restaurant's site", on: true, href: L.site } : { key: "menu", icon: <MenuI />, title: "Menu", sub: "Search the menu for " + name, on: true, href: "https://www.google.com/search?q=" + enc(name + " " + (post.address?.split(",")[1] || "") + " menu"), example: true },
      save, cart, share,
    ];
  } else if (g === "event") {
    rows = [...(L.tickets ? [{ key: "tickets", icon: <TicketI />, title: "Get tickets", sub: "Opens the organizer's page", on: true, href: L.tickets, act: d.addPlan } as SheetRow] : []), ...(L.site ? [{ key: "site", icon: <LinkI />, title: "Event page", sub: "Opens the organizer's page", on: true, href: L.site } as SheetRow] : []), cal, ...(post.address ? [dir] : []), cart, share];
  } else if (g === "recipe") {
    rows = [
      { key: "recipe", icon: <BookI />, title: "View recipe", sub: "Opens " + (post.recipe?.author || "the author") + "'s page", on: !!(L.source || post.recipe?.url), href: L.source || post.recipe?.url },
      { key: "ing", icon: <CartI />, title: "Add ingredients to cart", sub: (post.recipe?.ingredients.length || 0) + " ingredients from the recipe", on: !!post.recipe?.ingredients.length, act: d.addIngredients },
      save, cart, share,
    ];
  } else if (post.kind === "film") {
    rows = [...(post.watchOn ? [{ key: "watch", icon: <TvI />, title: "Watch on " + post.watchOn.label, sub: "Opens the title page", on: true, href: post.watchOn.url } as SheetRow] : []), trailer, save, cart, share];
  } else {
    rows = [save, cart, share];
  }
  return { type: "actions", title: post.title, rows };
}
export { NoteI };
