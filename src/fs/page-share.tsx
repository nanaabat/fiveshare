"use client";
/**
 * Share any page of five: a small share icon in the page header opens the same share sheet with a card that stands for the page
 * (a feed gets a Pinterest-style collage of what is on it right now; detail pages reuse their item card).
 * Views register what they are showing with setPageItems(); the header button reads it when tapped.
 * Privacy: only public things are registered here (no followers-only Lines, nothing personal such as your plans, Friends or Followers lists).
 */
import { openShare } from "./share-sheet";
import { pickTiles, type PageItem } from "./share-card";

export type PageKey = "wine" | "line" | "pine" | "dine";
const items: Partial<Record<PageKey, PageItem[]>> = {};
export const setPageItems = (k: PageKey, list: PageItem[]) => { items[k] = list; };

export { pickTiles };

const PAGES: Record<PageKey, { tab: string; title: string; tagline: string; kicker: string; fallback: PageItem[] }> = {
  wine: { tab: "wine", title: "Dine", tagline: "What’s on near you", kicker: "see what’s on near you, on five", fallback: [{ imageUrl: null, label: "What’s on near you", sub: "Campus events, Tap Ins and more" }] },
  line: { tab: "line", title: "Line", tagline: "Lines from people near you", kicker: "see the line on five", fallback: [{ imageUrl: null, label: "The Line", sub: "Short posts, chains and seals" }] },
  pine: { tab: "pine", title: "Pine", tagline: "Find your people", kicker: "find your people on five", fallback: [{ imageUrl: null, label: "Find your people", sub: "Groups, friends and followers" }] },
  dine: { tab: "dine", title: "Wine", tagline: "Plans, spots and trips", kicker: "make plans on five", fallback: [{ imageUrl: null, label: "Plans, spots and trips", sub: "Eat, go out and get there" }] },
};

export function sharePage(k: PageKey, site: string, from?: string | null) {
  const d = PAGES[k]; const f = (from || "").replace(/^@+/, "").toLowerCase();
  const list = pickTiles(items[k] || []);
  openShare({ kind: "page", url: site.replace(/\/+$/, "") + "/?tab=" + d.tab + (f ? "&from=" + encodeURIComponent(f) : ""), title: d.title, tagline: d.tagline, kicker: d.kicker, items: list.length ? list : d.fallback });
}
