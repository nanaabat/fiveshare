"use client";
/* Wine trip sheets (v10): the glass action sheet for trip posts (Find flights, Find a stay, Tap in with a friends / public toggle, Repost so others can join,
   Split the cost, Add to cart, Share) and the in-app Split sheet. Nothing is booked in five: flights and stays are link-outs (Google Flights / Airbnb search URLs prefilled
   with the origin, destination, dates and party size). Split numbers are local state and EXAMPLES. Same glass surface (.wf-glass) as the other Wine sheets; no other blur. */
import { useEffect, useLayoutEffect, useState } from "react";
import type { WinePost } from "./wine-feed";
import type { WineCity } from "./wine-data";
import { CalI, DirI, TicketI, BookmarkI } from "./wine-actions";
import { UploadI } from "./wine-music";
import { NotesInfo } from "./wine-join-sheet";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
const I = { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true } as const;
const S = { stroke: "#fff", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const PlaneI = () => <svg {...I}><path d="M21 4.2 3.6 10.8l5.4 2.2 2.2 5.4L21 4.2ZM9 13l12-8.8" {...S} /></svg>;
const BedI = () => <svg {...I}><path d="M3.8 18.5v-9M3.8 14.2h16.4v4.3M20.2 14.2v-2.4a2.4 2.4 0 0 0-2.4-2.4h-6.4v4.8M7.4 12.2a1.6 1.6 0 1 0 0-.01" {...S} /></svg>;
const CheckPinI = () => <svg {...I}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" {...S} /><path d="m9.4 10.1 1.8 1.8 3.5-3.6" {...S} /></svg>;
const BranchI = () => <svg {...I}><circle cx="6" cy="6" r="2.25" {...S} /><circle cx="18" cy="6" r="2.25" {...S} /><circle cx="6" cy="18" r="2.25" {...S} /><path d="M6 8.25v7.5M18 8.25v1.5A5.25 5.25 0 0 1 12.75 15H6" {...S} /></svg>;
const SplitI = () => <svg {...I}><circle cx="9" cy="12" r="5.6" {...S} /><circle cx="15.4" cy="12" r="5.6" {...S} /></svg>;
const CartI = () => <svg {...I}><path d="M3.6 4.4h2.4l2 10h9.6l1.8-7.2H7M9.4 19.4h.01M16.6 19.4h.01" {...S} /></svg>;
const XI = () => <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden><path d="M3.2 3.2l11.6 11.6M14.8 3.2 3.2 14.8" stroke="#000" strokeWidth="2.1" strokeLinecap="round" /></svg>;
const enc = encodeURIComponent;
export const FRIENDS = [{ n: "Ama", a: "ama" }, { n: "Jo", a: "jo" }, { n: "Kofi", a: "kofi" }, { n: "Zoe", a: "zoe" }];
export const fmtDate = (s: string) => new Date(s + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
/** Google Flights, natural-language query prefilled: origin = the chosen city's airport (or "my city"), destination airport, dates. */
export const flightsUrl = (post: WinePost, from: WineCity | null) => { const t = post.trip!; return "https://www.google.com/travel/flights?q=" + enc("Flights from " + (from?.airport || "NYC") + " to " + t.iata + " on " + t.start + " through " + t.end); };
/** Airbnb search prefilled with the place, dates and guests. */
export const stayUrl = (post: WinePost, guests: number) => { const t = post.trip!; return "https://www.airbnb.com/s/" + enc(t.destination.replace(/, /g, "--").replace(/ /g, "-")) + "/homes?checkin=" + t.start + "&checkout=" + t.end + "&adults=" + Math.max(1, guests); };
export type TripState = { tapped: boolean; vis: "friends" | "public"; reposted: boolean };

function useDockPos() {
  const [pos, setPos] = useState<{ cx: number; cy: number; floor: number } | null>(null);
  useLayoutEffect(() => {
    const el = document.querySelector<HTMLElement>('.wf-dock [data-tab="vibe"]');
    if (el) { const r = el.getBoundingClientRect(); const d = document.querySelector<HTMLElement>(".wf-dock")?.getBoundingClientRect(); setPos({ cx: r.left + r.width / 2, cy: r.top + r.height / 2, floor: d ? d.top + d.height / 2 : r.top }); }
    else setPos({ cx: window.innerWidth - 49, cy: window.innerHeight - 120, floor: window.innerHeight - 120 });
  }, []);
  return pos;
}

export function WineTripSheet({ post, from, st, going, inCart, onTap, onVis, onRepost, onSplit, onCart, onShare, onClose }: { post: WinePost; from: WineCity | null; st: TripState; going: number; inCart: boolean; onTap: () => void; onVis: (v: "friends" | "public") => void; onRepost: () => void; onSplit: () => void; onCart: () => void; onShare: () => void; onClose: () => void }) {
  const pos = useDockPos();
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const t = post.trip!; const bottom = pos ? window.innerHeight - (pos.cy - 20 - 17) : 200;
  const n = going + (st.tapped ? 1 : 0);
  const guests = Math.max(2, (st.tapped ? 1 : 0) + 3); // the party size sent to Airbnb: you plus the 3 example friends who tapped in
  const row = (key: string, icon: React.ReactNode, title: string, sub: string, o: { href?: string; act?: () => void; pill?: string }) => {
    const body = <><span className="wjs__well">{icon}</span><span className="wjs__t"><b>{title}{o.pill && <em className="wjs__pill">{o.pill}</em>}</b><small>{sub}</small></span></>;
    return <li key={key}>{o.href ? <a className="wjs__row" href={o.href} target="_blank" rel="noopener noreferrer" onClick={onClose}>{body}</a> : <button type="button" className="wjs__row" onClick={() => o.act?.()}>{body}</button>}</li>;
  };
  return (
    <div className="wjs">
      <button type="button" className="wjs__dim" aria-label="Close" onClick={onClose} />
      {pos && <div className="wjs__floor" style={{ top: pos.floor }} aria-hidden />}
      <div className="wjs__sheet wf-glass wts" role="dialog" aria-label={post.title} style={{ bottom }}>
        <ul>
          {row("fl", <PlaneI />, "Find flights", "Google Flights · " + (from?.airport || "NYC") + " to " + t.iata + " · " + fmtDate(t.start) + " to " + fmtDate(t.end), { href: flightsUrl(post, from) })}
          {row("st", <BedI />, "Find a stay", "Airbnb · " + t.destination.split(",")[0] + " · " + fmtDate(t.start) + " to " + fmtDate(t.end) + " · " + guests + " guests", { href: stayUrl(post, guests) })}
          {row("tap", <CheckPinI />, st.tapped ? "Tapped in" : "Tap in", n + " going (example) · tap again to leave", { act: onTap, pill: st.tapped ? "Going" : undefined })}
          <li className="wts__vis"><span className="wjs__well"><CalI /></span><span className="wjs__t"><b>Who sees your tap in</b><small>{st.vis === "friends" ? "Friends only" : "Public: anyone on Wine"}</small></span>
            <span className="wts__seg" role="group" aria-label="Visibility"><button type="button" aria-pressed={st.vis === "friends"} className={st.vis === "friends" ? "is-on" : ""} onClick={() => onVis("friends")}>Friends</button><button type="button" aria-pressed={st.vis === "public"} className={st.vis === "public" ? "is-on" : ""} onClick={() => onVis("public")}>Public</button></span></li>
          {row("rp", <BranchI />, st.reposted ? "Reposted" : "Repost so others can join", "Puts this trip on your Wine so friends can tap in", { act: onRepost, pill: st.reposted ? "Done" : undefined })}
          {row("sp", <SplitI />, "Split the cost", "Estimate $" + t.estTotal.toLocaleString("en-US") + " total (example) · per-person share updates as people tap in", { act: onSplit })}
          {row("cart", <CartI />, inCart ? "In your cart" : "Add to cart", inCart ? "Tap to remove it" : "Collect it into a Trip plan list", { act: onCart })}
          {row("sh", <UploadI />, "Share", "Send this trip or copy its link", { act: onShare })}
        </ul>
        <NotesInfo notes={[{ text: "Dates and prices are examples · est. $" + t.estTotal.toLocaleString("en-US") + " total" }, ...(post.clips[0]?.credit ? [{ text: "Image by " + post.clips[0].credit.creator + " on " + post.clips[0].credit.site + (post.clips[0].credit.mood ? ", not this trip's own" : ""), url: post.clips[0].credit.pageUrl }] : []), ...post.clips.filter((c) => c.short && c.yt).map((c) => ({ text: "Video: " + (c.creator?.handle || c.yt!.channel) + " on YouTube, played in YouTube's own player", url: c.creator?.url || "https://www.youtube.com/shorts/" + c.yt!.id })), { text: "Example post" }]} />
      </div>
      {pos && <button type="button" className="wjs__x" aria-label="Close" style={{ left: pos.cx - 20, top: pos.cy - 20 }} onClick={onClose}><XI /></button>}
    </div>
  );
}

const PAID_KEY = "five.wine.paid";
export function WineSplitSheet({ post, tapped, going, onClose, notify }: { post: WinePost; tapped: boolean; going: number; onClose: () => void; notify: (m: string) => void }) {
  const t = post.trip!; const pos = useDockPos();
  const [total, setTotal] = useState(t.estTotal);
  const [paid, setPaid] = useState<Record<string, boolean>>({});
  useEffect(() => { try { const all = JSON.parse(localStorage.getItem(PAID_KEY) || "{}"); setPaid(all[post.id]?.paid || {}); if (all[post.id]?.total) setTotal(all[post.id].total); } catch { /* none */ } }, [post.id]);
  const save = (p: Record<string, boolean>, tot: number) => { try { const all = JSON.parse(localStorage.getItem(PAID_KEY) || "{}"); all[post.id] = { paid: p, total: tot }; localStorage.setItem(PAID_KEY, JSON.stringify(all)); } catch { /* private mode */ } };
  const people = [...(tapped ? [{ n: "You", a: "you" }] : []), ...FRIENDS.slice(0, Math.min(FRIENDS.length, Math.max(going, 1)))];
  const per = Math.ceil(total / Math.max(1, people.length));
  const done = people.filter((p) => paid[p.n]).length;
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const bottom = pos ? window.innerHeight - (pos.cy - 20 - 17) : 200;
  const step = (d: number) => { const v = Math.max(100, total + d); setTotal(v); save(paid, v); };
  const toggle = (n: string) => { const p = { ...paid, [n]: !paid[n] }; setPaid(p); save(p, total); if (!paid[n]) notify(n + " marked paid (example, no money moves)"); };
  return (
    <div className="wjs">
      <button type="button" className="wjs__dim" aria-label="Close" onClick={onClose} />
      {pos && <div className="wjs__floor" style={{ top: pos.floor }} aria-hidden />}
      <div className="wjs__sheet wf-glass wsp" role="dialog" aria-label="Split the cost" style={{ bottom }}>
        <div className="wsp__head"><b>Split the cost</b><small>{post.title.split(" · ")[0]}</small></div>
        <div className="wsp__total"><button type="button" aria-label="Lower the estimate by $100" onClick={() => step(-100)}>−</button><span><i>Trip total estimate (example)</i><b>${total.toLocaleString("en-US")}</b></span><button type="button" aria-label="Raise the estimate by $100" onClick={() => step(100)}>+</button></div>
        <p className="wsp__per">{people.length} {people.length === 1 ? "person" : "people"} · <b>${per.toLocaleString("en-US")}</b> each, updates as people tap in</p>
        <ul className="wsp__list">
          {people.map((p) => (
            <li key={p.n}><span className="wsp__av"><img src={BASE + "/wine-example/avatar/" + p.a + ".jpg"} alt="" draggable={false} /></span><span className="wsp__n">{p.n}{p.n !== "You" && <small>tapped in (example)</small>}</span><span className="wsp__amt">${per.toLocaleString("en-US")}</span>
              <button type="button" className={"wsp__paid" + (paid[p.n] ? " is-on" : "")} aria-pressed={!!paid[p.n]} onClick={() => toggle(p.n)}>{paid[p.n] ? "Paid" : "Mark paid"}</button></li>
          ))}
          {!tapped && <li className="wsp__hint">Tap in to add yourself to the split.</li>}
        </ul>
        <p className="wsp__foot">{done} of {people.length} paid · ${(done * per).toLocaleString("en-US")} collected. Nothing is charged or booked in five; settle up with friends however you like. Example numbers.</p>
      </div>
      {pos && <button type="button" className="wjs__x" aria-label="Close" style={{ left: pos.cx - 20, top: pos.cy - 20 }} onClick={onClose}><XI /></button>}
    </div>
  );
}
export { TicketI, DirI, BookmarkI };
