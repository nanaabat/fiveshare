"use client";
/* New Dine rows: "Pull up: in store & on campus", "Drops", "Runways". Portrait cards so vertical crops stay vertical.
   Actions: Pull up / Tap in open the plan sheet; Sign up and Get it link to the official page; Remind sets a reminder.
   Already-released drops (nodate) show Get it only. No orange, no blur. */
import { useEffect, useRef, useState } from "react";
import { Poster } from "./parts";
import { Trailer } from "./Trailer";
import { useSoundOwner } from "./sound";
import { Ic } from "./parts";
import { PlanButtons, type SheetReq } from "./PlanSheet";
import { askSignIn, planMode, setReminder, usePlans } from "./plan";
import type { Pick } from "./curate";

type Extra = { until?: string | null; rsvp?: string | null; linkLabel?: string | null; status?: string | null; brand?: string | null; cityName?: string | null };

function RemindBtn({ p }: { p: Pick }) {
  const st = usePlans();
  const rem = st.rems[p.ev.id];
  if (p.nodate) return null;
  return (
    <button type="button" className={"dx-btn ghost" + (rem ? " done" : "")} onClick={async (e) => {
      e.stopPropagation();
      if (!st.signedIn) { askSignIn("Sign up to get reminders"); return; }
      if (!rem) { try { await setReminder(p); } catch { /* state shows in the sheet */ } }
    }}>{Ic.bell(Boolean(rem))}<span>{rem ? "Reminder set" : "Remind"}</span></button>
  );
}

function Actions({ p, onSheet }: { p: Pick; onSheet: (r: SheetReq) => void }) {
  const x = p.ev as typeof p.ev & Extra;
  const link = x.rsvp || p.ev.url;
  if (p.row === "drops") {
    return (
      <div className="dx-acts">
        {link && <a className="dx-btn" href={link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}><span>Get it</span>{Ic.out}</a>}
        <RemindBtn p={p} />
      </div>
    );
  }
  const mode = planMode(p);
  return (
    <div className="dx-acts">
      <PlanButtons p={p} cls="dx-btn" ghost="dx-btn ghost" stop={(e) => e.stopPropagation()} onSheet={onSheet} />
      {p.row === "instore" && link && mode === "go" && <a className="dx-link" href={link} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>Sign up{Ic.out}</a>}
    </div>
  );
}

function Card({ p, active, covered, open, onSheet }: { p: Pick; active: boolean; covered: boolean; open: () => void; onSheet: (r: SheetReq) => void }) {
  const x = p.ev as typeof p.ev & Extra;
  const vid = p.ev.video;
  const own = useSoundOwner("drop:" + p.ev.id, Boolean(vid) && active && !covered);
  return (
    <article className="dx-card" aria-label={p.title}>
      <div className="dx-media" role="button" tabIndex={0} onClick={open} onKeyDown={(e) => { if (e.key === "Enter") open(); }} aria-label={"Open " + p.title}>
        <Poster ev={p.ev} size="p" />
        {vid && active && <Trailer id={vid} muted={!own} start={4} role="active" paused={covered} />}
        {x.status === "soldout" && <span className="dx-badge">Sold out for now</span>}
      </div>
      <div className="dx-copy">
        <small>{[x.brand || p.host, p.ev.when].filter(Boolean).join(" · ")}</small>
        <strong>{p.title}</strong>
        <span>{p.venue}</span>
      </div>
      <Actions p={p} onSheet={onSheet} />
    </article>
  );
}

export function DropRow({ title, set, covered, open, onSheet }: { title: string; set: Pick[]; covered: boolean; open: (i: number) => void; onSheet: (r: SheetReq) => void }) {
  const sec = useRef<HTMLElement>(null);
  const sc = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [i, setI] = useState(0);
  useEffect(() => {
    const el = sec.current; if (!el) return;
    const io = new IntersectionObserver((es) => { for (const e of es) setSeen(e.intersectionRatio > 0.45); }, { threshold: [0, 0.45, 0.8] });
    io.observe(el); return () => io.disconnect();
  }, []);
  if (!set.length) return null;
  return (
    <section className="dd-row dx-row" aria-label={title} ref={sec}>
      <h2 className="dd-h">{title}</h2>
      <div className="dx-scroll" ref={sc} onScroll={() => { const el = sc.current; if (!el) return; const w = (el.firstElementChild as HTMLElement | null)?.offsetWidth || 1; setI(Math.round(el.scrollLeft / (w + 10))); }}>
        {set.map((p, n) => <Card key={p.ev.id} p={p} active={seen && n === i} covered={covered} open={() => open(n)} onSheet={onSheet} />)}
      </div>
    </section>
  );
}
