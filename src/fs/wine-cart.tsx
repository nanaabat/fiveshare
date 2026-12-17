"use client";
/* Wine Cart (v10): the creation hub. Search across the Wine catalog (films, shows, games, theater, songs and playlists, restaurants, trips, events, recipes),
   Location (built-in city list + "Use my location"), Add / Add to cart on every post and result, a cart grouped by type, and "Make a list": My movie lineup,
   My playlist, Food crawl, Trip plan or a free-form My Wine, with a title, a cover pick and Post to Everyone / Followers. A posted list becomes a local WinePost
   (kind "list", local: true), shaped like the WinePost JSON schema so it can go to POST /api/wine/posts later. Local state only (localStorage). */
import { useEffect, useMemo, useRef, useState } from "react";
import type { WinePost } from "./wine-feed";
import { CITIES, GROUP_LABEL, type WineCity } from "./wine-data";
import { CATALOG } from "./wine-music-catalog";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
export type CartType = "watch" | "game" | "theater" | "song" | "restaurant" | "trip" | "event" | "recipe" | "ingredient" | "book";
export type CartItem = { id: string; type: CartType; title: string; sub: string; poster: string; postId?: string };
export const CART_KEY = "five.wine.cart";
export const LISTS_KEY = "five.wine.lists";
export const CART_GROUPS: { type: CartType; label: string }[] = [{ type: "watch", label: "Movies and shows" }, { type: "game", label: "Games" }, { type: "theater", label: "Theater" }, { type: "song", label: "Songs and playlists" }, { type: "restaurant", label: "Restaurants" }, { type: "event", label: "Events" }, { type: "trip", label: "Trips" }, { type: "recipe", label: "Recipes" }, { type: "ingredient", label: "Ingredients" }];
const typeOf = (p: WinePost): CartType => p.group === "prime" || p.group === "kdrama" ? "watch" : p.group === "game" ? "game" : p.group === "theater" ? "theater" : p.group === "restaurant" ? "restaurant" : p.group === "trip" ? "trip" : p.group === "event" ? "event" : p.group === "recipe" ? "recipe" : p.kind === "music" ? "song" : "event";
export const titleOf = (p: WinePost) => p.title.split(" · ")[0];
export const subOf = (p: WinePost) => (p.group ? GROUP_LABEL[p.group] : "Wine") + (p.date ? " · " + new Date(p.date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "");
export const itemFromPost = (p: WinePost): CartItem => ({ id: p.id, type: typeOf(p), title: titleOf(p), sub: subOf(p), poster: p.clips[0]?.poster || "", postId: p.id });
export const ingredientItems = (p: WinePost): CartItem[] => (p.recipe?.ingredients || []).map((x, i) => ({ id: "ing:" + p.id + ":" + i, type: "ingredient", title: x, sub: "For " + titleOf(p), poster: p.clips[0]?.poster || "", postId: p.id }));
const SONGS: CartItem[] = Object.entries(CATALOG).map(([k, c]) => ({ id: "song:" + k, type: "song", title: c.title, sub: c.artist + " · Song", poster: c.art }));

export type ListType = "movie" | "playlist" | "crawl" | "trip" | "wine";
export const LIST_TYPES: { id: ListType; label: string; ph: string; accepts: CartType[] | null }[] = [
  { id: "movie", label: "My movie lineup", ph: "Holiday movie lineup", accepts: ["watch", "game", "theater"] },
  { id: "playlist", label: "My playlist", ph: "Friday night playlist", accepts: ["song"] },
  { id: "crawl", label: "Food crawl", ph: "Weekend food crawl", accepts: ["restaurant", "recipe"] },
  { id: "trip", label: "Trip plan", ph: "Spring break plan", accepts: ["trip", "event"] },
  { id: "wine", label: "My Wine", ph: "My Wine", accepts: null },
];
export const itemsFor = (cart: CartItem[], t: ListType) => { const a = LIST_TYPES.find((x) => x.id === t)!.accepts; return a ? cart.filter((i) => a.includes(i.type)) : cart; };
export function makeListPost(o: { type: ListType; title: string; items: CartItem[]; cover: string; audience: "everyone" | "followers"; today: string }): WinePost {
  return { id: "list-" + Date.now().toString(36), kind: "list", category: "unwind", group: "list", date: o.today, city: null, who: "you", title: o.title + " · " + o.items.length + (o.items.length === 1 ? " item" : " items"), cta: "list", loves: 0, sends: 0, local: true,
    clips: [{ id: "list-cover", poster: o.cover, video: "", label: "", platform: "instagram", creatorHandle: "you", profileUrl: "", postUrl: "", source: "example", example: true }],
    engagement: { tapins: 0, going: 0, chain: 0, loves: 0, sends: 0, example: false }, list: { type: o.type, items: o.items, audience: o.audience, cover: o.cover }, sources: [], tags: ["list", o.type] };
}

const MiniCheck = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const PlusMini = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>;
const PinSm = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 1 0-13 0C5.5 15.4 12 21 12 21Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><circle cx="12" cy="10" r="2.3" stroke="currentColor" strokeWidth="1.6" /></svg>;
const Arrow = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M12 3v3M12 18v3M3 12h3M18 12h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /><circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.6" /></svg>;
const SearchSm = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.7" /><path d="m16 16 4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>;

function Row({ it, on, onToggle, extra }: { it: CartItem; on: boolean; onToggle: () => void; extra?: React.ReactNode }) {
  return (
    <li className="wc-row">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <span className="wc-th">{it.poster ? <img src={it.poster} alt="" draggable={false} /> : null}</span>
      <span className="wc-t"><b>{it.title}</b><small>{it.sub}</small></span>{extra}
      <button type="button" className={"wc-add" + (on ? " is-on" : "")} aria-pressed={on} onClick={onToggle}>{on ? <><MiniCheck /> Added</> : <><PlusMini /> Add</>}</button>
    </li>
  );
}

export type CartTheme = "dark" | "light";
export const CART_THEME_KEY = "five.wine.theme";
const ThemeI = ({ light }: { light: boolean }) => light
  ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M20 14.2A8 8 0 0 1 9.8 4a8 8 0 1 0 10.2 10.2Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>
  : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden><circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.7" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>;
export function WineCartPanel({ theme, onTheme, posts, query, setQuery, cart, inCart, toggle, remove, city, onPickCity, onUseMyLocation, locLabel, onMakeList, onShareList, onClose, inputRef }: {
  theme: CartTheme; onTheme: (t: CartTheme) => void; posts: WinePost[]; query: string; setQuery: (q: string) => void; cart: CartItem[]; inCart: (id: string) => boolean; toggle: (it: CartItem) => void; remove: (id: string) => void;
  city: WineCity | null; onPickCity: (c: WineCity) => void; onUseMyLocation: () => void; locLabel: string; onMakeList: () => void; onShareList: () => void; onClose: () => void; inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const [view, setView] = useState<"main" | "cities">("main");
  const [cq, setCq] = useState("");
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const hay = (p: WinePost) => [p.title, p.who, p.group, p.kind, p.address, ...(p.tags || []), p.group ? GROUP_LABEL[p.group] : "", p.recipe?.author].join(" ").toLowerCase();
  const results = useMemo<CartItem[]>(() => {
    if (!terms.length) return [];
    const fromPosts = posts.filter((p) => !p.local && terms.every((t) => hay(p).includes(t))).slice(0, 24).map(itemFromPost);
    const songs = SONGS.filter((s) => terms.every((t) => (s.title + " " + s.sub).toLowerCase().includes(t)));
    return [...fromPosts, ...songs].slice(0, 30);
  }, [posts, query]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (view === "main") inputRef.current?.focus({ preventScroll: true }); }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  const cityList = CITIES.filter((c) => !cq.trim() || (c.name + " " + c.region).toLowerCase().includes(cq.trim().toLowerCase()));
  return (
    <>
      <button type="button" className="wf-search-scrim" aria-label="Close cart" onClick={onClose} />
      <div className={"wf-search wf-search--cart wf-glass" + (theme === "light" ? " wf-glass--light wc-light" : "")} data-cart-theme={theme} role="dialog" aria-label="Cart">
        {view === "cities" ? (
          <>
            <div className="wf-search__row">
              <label className="wf-search__field"><span className="wf-search__ic"><SearchSm /></span><input type="search" value={cq} onChange={(e) => setCq(e.target.value)} placeholder="Search cities" aria-label="Search cities" autoComplete="off" autoCorrect="off" spellCheck={false} /></label>
              <button type="button" className="wf-search__done" onClick={() => setView("main")}>Back</button>
            </div>
            <ul className="wc-cities">
              <li><button type="button" className="wf-search__loc" onClick={() => { onUseMyLocation(); setView("main"); }}><span className="wf-search__ic"><Arrow /></span><span className="wf-search__loc-t"><b>Use my location</b><small>Asks your browser once; stays on this device</small></span><i aria-hidden>›</i></button></li>
              {cityList.map((c) => (
                <li key={c.id}><button type="button" className={"wc-city" + (city?.id === c.id ? " is-on" : "")} onClick={() => { onPickCity(c); }}><span className="wf-search__ic"><PinSm /></span><span className="wc-city__t"><b>{c.name}</b><small>{c.region}</small></span>{city?.id === c.id && <MiniCheck />}</button></li>
              ))}
              {cityList.length === 0 && <li className="wc-empty">No city matches “{cq}”.</li>}
            </ul>
          </>
        ) : (
          <>
            <div className="wf-search__row">
              <label className="wf-search__field">
                <span className="wf-search__ic"><SearchSm /></span>
                <input ref={inputRef} type="search" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }} placeholder="Search films, songs, food, trips" aria-label="Search Wine" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} />
                {query && <button type="button" className="wf-search__clear" aria-label="Clear" onClick={() => { setQuery(""); inputRef.current?.focus(); }}>×</button>}
              </label>
              <button type="button" className="wc-theme" aria-label={theme === "light" ? "Switch Wine to the dark theme" : "Switch Wine to the light theme"} title={theme === "light" ? "Dark theme" : "Light theme"} onClick={() => onTheme(theme === "light" ? "dark" : "light")}><ThemeI light={theme === "light"} /></button>
              <button type="button" className="wf-search__done" onClick={onClose}>Done</button>
            </div>
            <button type="button" className="wf-search__loc" onClick={() => setView("cities")}>
              <span className="wf-search__ic"><PinSm /></span><span className="wf-search__loc-t"><b>{locLabel}</b><small>Change location</small></span><i aria-hidden>›</i>
            </button>
            <div className="wc-scroll">
              {terms.length > 0 ? (
                <>
                  <p className="wf-search__count" aria-live="polite">{results.length} {results.length === 1 ? "result" : "results"}</p>
                  <ul className="wc-list">{results.map((it) => <Row key={it.id} it={it} on={inCart(it.id)} onToggle={() => toggle(it)} />)}</ul>
                </>
              ) : cart.length === 0 ? (
                <><p className="wc-empty">Your cart is empty. Search above, or tap Add on any post, then turn what you collect into a list.</p>
                <button type="button" className="wc-make" onClick={onMakeList}>Create a playlist or list</button></>
              ) : (
                <>
                  {CART_GROUPS.map((g) => { const its = cart.filter((i) => i.type === g.type); return its.length ? (
                    <section key={g.type} className="wc-group"><h3>{g.label} <small>{its.length}</small></h3><ul className="wc-list">{its.map((it) => <Row key={it.id} it={it} on onToggle={() => remove(it.id)} />)}</ul></section>
                  ) : null; })}
                  <button type="button" className="wc-make" onClick={onMakeList}>Create a playlist or list</button>
                </>
              )}
              <button type="button" className="wf-search__loc" onClick={onShareList}><span className="wf-search__ic"><SearchSm /></span><span className="wf-search__loc-t"><b>Share a playlist</b><small>Paste a Spotify playlist, Blend or Jam link</small></span><i aria-hidden>›</i></button>
            </div>
          </>
        )}
      </div>
    </>
  );
}

export function WineCreateListSheet({ theme = "dark", cart, today, onClose, onPost }: { theme?: CartTheme; cart: CartItem[]; today: string; onClose: () => void; onPost: (p: WinePost) => void }) {
  const [type, setType] = useState<ListType>("wine");
  const [title, setTitle] = useState("");
  const [aud, setAud] = useState<"everyone" | "followers">("everyone");
  const [cover, setCover] = useState(0);
  const items = itemsFor(cart, type); const spec = LIST_TYPES.find((x) => x.id === type)!;
  const covers = items.filter((i) => i.poster).slice(0, 8);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  useEffect(() => { setCover(0); }, [type]);
  const name = (title.trim() || spec.label);
  return (
    <div className="wjs wjs--top">
      <button type="button" className="wjs__dim" aria-label="Close" onClick={onClose} />
      <div className={"wjs__sheet wf-glass wcl" + (theme === "light" ? " wf-glass--light wcl--light" : "")} data-cart-theme={theme} role="dialog" aria-label="Make a list" style={{ bottom: 26 }}>
        <div className="wcl__head"><b>Make a list</b><button type="button" className="wcl__x" aria-label="Close" onClick={onClose}>×</button></div>
        <div className="wcl__chips" role="group" aria-label="List type">{LIST_TYPES.map((t) => <button key={t.id} type="button" aria-pressed={type === t.id} className={type === t.id ? "is-on" : ""} onClick={() => setType(t.id)}>{t.label}</button>)}</div>
        <input className="wcl__title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={spec.ph} maxLength={48} aria-label="List title" />
        <p className="wcl__lab">Cover</p>
        <div className="wcl__covers">{covers.length ? covers.map((c, i) => (
          <button key={c.id} type="button" className={i === cover ? "is-on" : ""} aria-pressed={i === cover} aria-label={"Cover: " + c.title} onClick={() => setCover(i)}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={c.poster} alt="" draggable={false} /></button>
        )) : <span className="wcl__none">Add something to your cart to pick a cover.</span>}</div>
        <p className="wcl__lab">{items.length} {items.length === 1 ? "item" : "items"}{items.length ? " · " + items.slice(0, 3).map((i) => i.title).join(", ") + (items.length > 3 ? "…" : "") : ""}</p>
        <p className="wcl__lab">Post to</p>
        <div className="wcl__seg" role="group" aria-label="Post to"><button type="button" aria-pressed={aud === "everyone"} className={aud === "everyone" ? "is-on" : ""} onClick={() => setAud("everyone")}>Everyone</button><button type="button" aria-pressed={aud === "followers"} className={aud === "followers" ? "is-on" : ""} onClick={() => setAud("followers")}>Followers</button></div>
        <button type="button" className="wcl__post" disabled={items.length === 0} onClick={() => onPost(makeListPost({ type, title: name, items, cover: covers[cover]?.poster || items[0].poster, audience: aud, today }))}>Post {name}</button>
        <p className="wcl__fine">Posts to your Wine on this device for now (local). Everyone / Followers is saved with the list for when posting goes live.</p>
      </div>
    </div>
  );
}
export const ingToItems = ingredientItems;
export const POSTER = (p: string) => (/^https?:/.test(p) ? p : BASE + p);
