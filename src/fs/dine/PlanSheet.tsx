"use client";
/* Dine plan sheets.
   Pull up (go): pick a day / start, the nearest theater or venue (links out for tickets), friends pulling up, create or join a chain.
   Tap in (watch): where it airs, a countdown, a watch party at a place or online with friends who tapped in, which becomes a chain.
   Remind: confirms what happens next and carries a CTA to join the plan.
   After choosing, a follow-up builds the plan: who's in, where, when, share / invite. Solid surfaces only, no blur. */
import { useEffect, useMemo, useState } from "react";
import { Poster, Ic } from "./parts";
import type { Pick } from "./curate";
import { airsOf, countdown, inviteUrl, mainLabel, newChainCode, planMode, reminderFor, slotsFor, ticketLink, usePlans, type Party, type Plan, type PlanMode } from "./plan";

export type SheetReq = { p: Pick; kind: "plan" | "remind" | "follow" };

const X = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>;

/* Friends who are in. five has no friends-plan backend yet, so this shows you once you're in, and an invite slot. No invented people. */
function Faces({ me, label }: { me: boolean; label: string }) {
  return (
    <div className="dp-faces">
      <div className="dp-facesrow" aria-hidden>
        {me && <span className="dp-face me">You</span>}
        <span className="dp-face add">+</span>
      </div>
      <span className="dp-facestxt">{me ? "You’re in. Invite friends to see them here." : label}</span>
    </div>
  );
}

export function FacesRow({ id, plans }: { id: string; plans: Record<string, Plan> }) {
  if (!plans[id]) return null;
  return <div className="dp-mini" aria-label="You're in"><span className="dp-face me">You</span><span>{"You’re in"}</span></div>;
}

async function shareInvite(p: Pick, pl: Plan | undefined, flash?: (s: string) => void) {
  const url = inviteUrl(p, pl?.chain?.code);
  const text = (pl?.mode === "watch" ? "Tap in with me: " : "Pull up with me: ") + p.title + (pl?.slot ? " · " + pl.slot : "");
  try { if (navigator.share) { await navigator.share({ title: p.title, text, url }); return; } } catch {}
  try { await navigator.clipboard.writeText(text + " " + url); flash?.("Invite link copied"); } catch {}
}

export function PlanSheet({ req, now, onClose, onOpenPlan }: { req: SheetReq; now: number; onClose: () => void; onOpenPlan: (p: Pick) => void }) {
  const { p } = req;
  const mode: PlanMode = planMode(p);
  const st = usePlans();
  const plan = st.plans[p.ev.id];
  const slots = useMemo(() => slotsFor(p, mode), [p, mode]);
  const [slot, setSlot] = useState(plan?.slot || slots[0]?.label || "");
  const [party, setParty] = useState<Party>(plan?.party || "place");
  const [where, setWhere] = useState(plan?.where || "");
  const [joinCode, setJoinCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [view, setView] = useState<SheetReq["kind"]>(req.kind === "follow" && !plan ? "plan" : req.kind);
  const [tick, setTick] = useState(now);
  useEffect(() => { const i = window.setInterval(() => setTick(Date.now()), 30000); return () => clearInterval(i); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const slotT = slots.find((s) => s.label === slot)?.t ?? null;
  const whereText = mode === "go" ? (where.trim() || p.venue || "Near you") : party === "online" ? "Online watch party · " + airsOf(p) : (where.trim() ? where.trim() + " · " : "") + "on " + airsOf(p);

  const commit = (chain?: Plan["chain"]) => {
    st.savePlan({ id: p.ev.id, mode, slot, slotT, where: whereText, party: mode === "watch" ? party : undefined, chain: chain === undefined ? plan?.chain ?? null : chain, at: Date.now() });
    setView("follow");
  };
  const remind = () => { st.setReminder(reminderFor(p, mode, Date.now())); setView("remind"); };

  return (
    <div className="dp-scrim" onClick={onClose}>
      <div className="dp-sheet" role="dialog" aria-modal="true" aria-label={view === "remind" ? "Reminder set" : mainLabel(mode) + ": " + p.title} onClick={(e) => e.stopPropagation()}>
        <div className="dp-grab" aria-hidden />
        <button type="button" className="dp-x" aria-label="Close" onClick={onClose}>{X}</button>
        <div className="dp-head">
          <Poster ev={p.ev} size="p" className="dp-thumb" />
          <div>
            <p className="dp-kicker">{view === "remind" ? "Reminder set" : view === "follow" ? (mode === "go" ? "You’re pulling up" : "You tapped in") : mode === "go" ? "Pull up" : "Tap in"}</p>
            <h2 className="dp-title">{p.title}</h2>
            <p className="dp-sub">{[slots[0]?.label, mode === "watch" ? "On " + airsOf(p) : p.venue].filter(Boolean).join(" · ")}</p>
          </div>
        </div>

        {view === "plan" && mode === "go" && (
          <>
            <p className="dp-h">{p.ev.dateonly ? "Pick a day" : "When"}</p>
            <div className="dp-chips" role="radiogroup" aria-label="Day">{slots.map((s) => <button type="button" key={s.label} role="radio" aria-checked={slot === s.label} className={"dp-chip" + (slot === s.label ? " on" : "")} onClick={() => setSlot(s.label)}>{s.label}</button>)}</div>
            <p className="dp-h">{p.kind === "film" ? "Nearest theater" : "Venue"}</p>
            <div className="dp-row">
              <input className="dp-input" value={where} onChange={(e) => setWhere(e.target.value)} placeholder={p.kind === "film" ? "Theater near you" : p.venue || "Venue"} aria-label={p.kind === "film" ? "Theater" : "Venue"} />
              <a className="dp-link" href={ticketLink(p)} target="_blank" rel="noopener noreferrer">{p.ev.tix ? "Tickets" : p.kind === "film" ? "Showtimes" : "Tickets"}{Ic.out}</a>
            </div>
            {p.kind === "film" && <p className="dp-note">Showtimes and seats near you open in the ticket link.</p>}
            <p className="dp-h">Who’s pulling up</p>
            <Faces me={Boolean(plan)} label="Be the first to pull up, then invite friends." />
            <p className="dp-h">Chain</p>
            {!joining ? (
              <div className="dp-two">
                <button type="button" className="dp-btn ghost" onClick={() => commit({ name: p.title + " chain", code: plan?.chain?.code || newChainCode(), joined: false })}>Start a chain</button>
                <button type="button" className="dp-btn ghost" onClick={() => setJoining(true)}>Join a chain</button>
              </div>
            ) : (
              <div className="dp-row">
                <input className="dp-input" value={joinCode} onChange={(e) => setJoinCode(e.target.value.trim())} placeholder="Invite code" aria-label="Invite code" />
                <button type="button" className="dp-link" disabled={!joinCode} onClick={() => commit({ name: p.title + " chain", code: joinCode, joined: true })}>Join</button>
              </div>
            )}
            <button type="button" className="dp-btn primary" onClick={() => commit()}>Pull up{slot ? " · " + slot : ""}</button>
            <button type="button" className="dp-btn text" onClick={remind}>{Ic.bell(Boolean(st.rems[p.ev.id]))}<span>{st.rems[p.ev.id] ? "Reminder set" : "Remind me"}</span></button>
          </>
        )}

        {view === "plan" && mode === "watch" && (
          <>
            <div className="dp-stats">
              <div><small>Where it airs</small><b>{airsOf(p)}</b></div>
              <div><small>{p.nodate ? "When" : "Starts in"}</small><b>{p.nodate ? p.ev.when || "Soon" : countdown(p.t, tick)}</b></div>
            </div>
            <p className="dp-h">Watch party</p>
            <div className="dp-chips" role="radiogroup" aria-label="Watch party">
              <button type="button" role="radio" aria-checked={party === "place"} className={"dp-chip" + (party === "place" ? " on" : "")} onClick={() => setParty("place")}>At a place</button>
              <button type="button" role="radio" aria-checked={party === "online"} className={"dp-chip" + (party === "online" ? " on" : "")} onClick={() => setParty("online")}>Online</button>
            </div>
            {party === "place" && <input className="dp-input full" value={where} onChange={(e) => setWhere(e.target.value)} placeholder="Whose place, a bar, a lounge…" aria-label="Watch party place" />}
            <p className="dp-h">Who tapped in</p>
            <Faces me={Boolean(plan)} label="Be the first to tap in, then invite friends." />
            <button type="button" className="dp-btn primary" onClick={() => commit(plan?.chain ?? { name: p.title + " watch party", code: newChainCode(), joined: false })}>Tap in · start the watch party chain</button>
            <button type="button" className="dp-btn text" onClick={remind}>{Ic.bell(Boolean(st.rems[p.ev.id]))}<span>{st.rems[p.ev.id] ? "Reminder set" : "Remind me"}</span></button>
          </>
        )}

        {view === "remind" && (() => {
          const r = st.rems[p.ev.id] || reminderFor(p, mode, Date.now());
          return (
            <div className="dp-remind">
              <p className="dp-remtxt">{Ic.bell(true)}<span>{r.text}.</span></p>
              <p className="dp-note">Saved on this device. five can’t send push alerts yet, so the reminder lives here with your plan.</p>
              <button type="button" className="dp-btn primary" onClick={() => (plan ? setView("follow") : setView("plan"))}>{r.cta}</button>
              <button type="button" className="dp-btn text" onClick={() => { st.clearReminder(p.ev.id); onClose(); }}>Remove reminder</button>
            </div>
          );
        })()}

        {view === "follow" && plan && (
          <div className="dp-follow">
            <dl className="dp-dl">
              <div><dt>When</dt><dd>{plan.slot || "Soon"}</dd></div>
              <div><dt>Where</dt><dd>{plan.where}</dd></div>
              <div><dt>Who’s in</dt><dd><Faces me label="" /></dd></div>
              {plan.chain && <div><dt>Chain</dt><dd>{plan.chain.name} · code {plan.chain.code}{plan.chain.joined ? " · joined" : ""}</dd></div>}
            </dl>
            <div className="dp-two">
              <button type="button" className="dp-btn primary" onClick={() => shareInvite(p, plan)}>{Ic.share}<span>Invite friends</span></button>
              {mode === "go" && <a className="dp-btn ghost" href={ticketLink(p)} target="_blank" rel="noopener noreferrer">Tickets{Ic.out}</a>}
            </div>
            {!st.rems[p.ev.id] && <button type="button" className="dp-btn text" onClick={remind}>{Ic.bell(false)}<span>Remind me</span></button>}
            <button type="button" className="dp-btn text" onClick={() => setView("plan")}>Change plan</button>
          </div>
        )}
      </div>
    </div>
  );
}

/* Buttons used on the hero and in the viewer. Replaces "Tap in / Remind me". */
export function PlanButtons({ p, cls, ghost, stop, onSheet }: { p: Pick; cls: string; ghost: string; stop?: (e: React.SyntheticEvent) => void; onSheet: (r: SheetReq) => void }) {
  const st = usePlans();
  const mode = planMode(p);
  const plan = st.plans[p.ev.id], rem = st.rems[p.ev.id];
  const s = stop || (() => {});
  return (
    <>
      <button type="button" className={cls + (plan ? " done" : "")} onClick={(e) => { s(e); onSheet({ p, kind: plan ? "follow" : "plan" }); }}>{plan ? <>{Ic.check}<span>{mode === "go" ? "Pulling up" : "Tapped in"}</span></> : <span>{mainLabel(mode)}</span>}</button>
      {!p.nodate && <button type="button" className={ghost + (rem ? " done" : "")} onClick={(e) => { s(e); onSheet({ p, kind: "remind" }); if (!rem) st.setReminder(reminderFor(p, mode, Date.now())); }}>{Ic.bell(Boolean(rem))}<span>{rem ? "Reminder set" : "Remind"}</span></button>}
    </>
  );
}
