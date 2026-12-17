"use client";
/* Dine plan sheets, backed by the server (see plan.ts).
   Pull up (go): pick a day of the run, your theater or venue (tickets / showtimes link out), who's pulling up, and the item's chains.
   Tap in (watch): where it airs, a countdown, a watch party at a place or online, who tapped in, and the watch party chain.
   Remind: the real ping time, the push step (Home Screen step on iPhone), and the in-app reminders inbox as the fallback.
   Follow-up: when, where, who's in, the chain, invite friends. Chains reuse the Line's event chain UI (line-groupchain-ui). Solid surfaces only, no blur. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Poster, Ic } from "./parts";
import { lineFallbackAv } from "../avatar";
import type { Pick } from "./curate";
import type { LineEnv } from "../nana-line";
import type { GroupChain } from "../line-groupchain";
import { ChainPage, ChainStrip, RequestsSheet, StartChainSheet } from "../line-groupchain-ui";
import { airsOf, askSignIn, chainEventId, clearReminder, countdown, fmtWhen, inviteUrl, isSignedOut, leavePlan, mainLabel, markInboxSeen, planMode, plansApi, plansToken, savePlan, setReminder, slotsFor, ticketLink, useGoing, usePlans, type Face, type Party, type Plan, type PlanMode, type Reminder } from "./plan";
import { enablePush, pushState, type PushState } from "./push";

export type SheetReq = { p: Pick; kind: "plan" | "remind" | "follow" };

const X = <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>;
const SHARE_IOS = <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M6 11H5v9.5h14V11h-1" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const first = (n: string) => (n || "").split(/\s+/)[0] || n;
/* Profile faces in five's dock ring style (five.css .ii1-phone-tabs: --dock-squircle 30%, --dock-gap 1.5px, --dock-ring 2px):
   a filleted-square photo, a thin gap, and an ink outer ring on the same shape. No photo -> five's default avatar, same shape.
   "You" and people you follow / who follow you wear the ring (the Pine tile's front-tile ring); every stacked face has the light outline. */
function FaceDot({ f, ring = false, me = false, cls = "dp-face" }: { f: { name: string; avatarUrl: string | null } | null; ring?: boolean; me?: boolean; cls?: string }) {
  // No photo, or a photo that fails to load -> five's default avatar (never a broken-image icon).
  const [bad, setBad] = useState(false);
  useEffect(() => { setBad(false); }, [f?.avatarUrl]);
  const photo = f?.avatarUrl && !bad ? f.avatarUrl : null;
  return <span className={cls + (ring ? " ring" : "") + (me ? " me" : "") + (photo ? "" : " dflt")} title={me ? "You" : f?.name}><img src={photo || lineFallbackAv()} alt="" onError={() => { if (photo) setBad(true); }} /></span>;
}

/* Who's pulling up / who tapped in: real people with saved plans (people you follow or who follow you first). Never invented. */
function Who({ id, mode, mine, signedIn }: { id: string; mode: PlanMode; mine: boolean; signedIn: boolean }) {
  const going = useGoing([id])[id];
  const verb = mode === "go" ? "pulling up" : "tapped in";
  const others = going ? going.count - (going.mine ? 1 : 0) : 0;
  const faces = going?.faces || [];
  let txt: string;
  if (!going) txt = "Checking who’s " + verb + "…";
  else if (!signedIn) txt = going.count ? going.count + " " + verb + ". Sign up to see who." : "Nobody yet. Be the first.";
  else if (!others) txt = mine ? "You’re the first. Invite friends to see them here." : "Nobody yet. Be the first.";
  else {
    const names = faces.slice(0, 2).map((f) => first(f.name));
    const rest = others - names.length;
    txt = (mine ? ["You", ...names] : names).join(", ") + (rest > 0 ? " and " + rest + (rest === 1 ? " other" : " others") : "") + (going.friends ? " · " + going.friends + " you know" : "");
  }
  return (
    <div className="dp-faces">
      <div className="dp-facesrow" aria-hidden>
        {mine && <FaceDot f={going?.me || null} ring me />}
        {faces.slice(0, 4).map((f) => <FaceDot key={f.id} f={f} ring={f.known} />)}
        {others > faces.slice(0, 4).length && signedIn && <span className="dp-face more">+{others - faces.slice(0, 4).length}</span>}
        {!faces.length && !mine && <span className="dp-face add">+</span>}
      </div>
      <span className="dp-facestxt">{txt}</span>
    </div>
  );
}

/* Small row for the viewer: real count + faces, only when someone is in. */
export function FacesRow({ id, mode }: { id: string; mode: PlanMode }) {
  const st = usePlans();
  const g = useGoing([id])[id];
  if (!g || g.count === 0) return null;
  const mine = Boolean(st.plans[id]) || g.mine;
  const verb = mode === "go" ? "pulling up" : "tapped in";
  return (
    <div className="dp-mini" aria-label={g.count + " " + verb}>
      {mine && <FaceDot f={g.me || null} ring me />}
      {g.faces.slice(0, 3).map((f) => <FaceDot key={f.id} f={f} ring={f.known} />)}
      <span>{g.count === 1 && mine ? "You’re " + verb : g.count + " " + verb + (g.friends ? " · " + g.friends + " you know" : "")}</span>
    </div>
  );
}

async function shareInvite(p: Pick, pl: Plan | undefined) {
  const url = inviteUrl(p);
  const text = (pl?.mode === "watch" ? "Tap in with me: " : "Pull up with me: ") + p.title + (pl?.slot ? " · " + pl.slot : "");
  try { if (navigator.share) { await navigator.share({ title: p.title, text, url }); return; } } catch { return; }
  try { await navigator.clipboard.writeText(text + " " + url); } catch {}
}

/* The item's event chains: the Line's /api/event-chains with event id "dine:<item>". Privacy, 4/8/12/24 limits and ask-to-join come from there. */
function Chains({ p, env, plan, onChain }: { p: Pick; env: LineEnv | null; plan: Plan | undefined; onChain: (c: GroupChain) => void }) {
  const [list, setList] = useState<GroupChain[] | null>(null);
  const [busy, setBusy] = useState("");
  const [start, setStart] = useState(false);
  const [review, setReview] = useState<GroupChain | null>(null);
  const [open, setOpen] = useState<GroupChain | null>(null);
  const token = plansToken();
  const ev = chainEventId(p.ev.id);
  const load = useCallback(async () => { try { const r = await plansApi()<{ chains: GroupChain[] }>("/api/event-chains?event=" + encodeURIComponent(ev), { token }); setList(r.chains); } catch { setList([]); } }, [ev, token]);
  useEffect(() => { void load(); }, [load]);
  const act = async (c: GroupChain, what: "request" | "cancel") => {
    if (!token) { askSignIn("Sign up to join a chain"); return; }
    setBusy(c.id);
    try { const r = await plansApi()<{ chain: GroupChain }>("/api/event-chains/" + c.id + "/" + what, { method: "POST", token, body: "{}" }); upd(r.chain); if (what === "request") onChain(r.chain); } catch (e) { env?.flash((e as Error).message); }
    setBusy("");
  };
  const upd = (c: GroupChain) => setList((l) => (l || []).map((x) => (x.id === c.id ? c : x)));
  const mineOpen = (list || []).some((c) => c.isCreator);
  const shown = (list || []).slice(0, 3);
  return (
    <>
      {shown.length > 0 && <div className="dp-chains">{shown.map((c) => <ChainStrip key={c.id} chain={c} busy={busy === c.id} onRequest={() => act(c, "request")} onCancel={() => act(c, "cancel")} onReview={() => setReview(c)} onOpen={() => setOpen(c)} />)}</div>}
      {list && !shown.length && <p className="dp-note">No chains yet. Start one: people ask to join and you approve each person.</p>}
      {!mineOpen && <button type="button" className="dp-btn ghost" onClick={() => (token && env ? setStart(true) : askSignIn("Sign up to start a chain"))}>{plan?.chainId ? "Start another chain" : "Start a chain"}</button>}
      <div className="dp-chainlayer">
        {start && env && <StartChainSheet env={env} eventId={ev} postId="" title={p.title} when={plan?.slot || slotsFor(p, planMode(p))[0]?.label || ""} image={null} onClose={() => setStart(false)} onStarted={(c) => { setList((l) => [c, ...(l || [])]); onChain(c); }} />}
        {review && env && <RequestsSheet env={env} chain={review} onClose={() => setReview(null)} onChanged={(c) => { upd(c); setReview(c); }} />}
        {open && env && <ChainPage env={env} chain={open} title={p.title} busy={busy === open.id} onRequest={() => act(open, "request")} onCancel={() => act(open, "cancel")} onReview={() => { setReview(open); setOpen(null); }} onChanged={(c) => { upd(c); setOpen(c); }} onClose={() => setOpen(null)} />}
      </div>
    </>
  );
}

/* Push step after a reminder: on iPhone (not on the Home Screen) the Add to Home Screen step; elsewhere Turn on pings. The inbox always has it. */
export function PushStep({ onInbox }: { onInbox?: () => void }) {
  const [state, setState] = useState<PushState | "error" | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { let live = true; void pushState().then((s) => { if (live) setState(s); }); return () => { live = false; }; }, []);
  if (!state) return null;
  const inbox = onInbox ? <button type="button" className="dp-inline" onClick={onInbox}>Open reminders</button> : null;
  if (state === "home-screen") return (
    <div className="dp-hs" role="group" aria-label="Add five to your Home Screen to get pings">
      <p className="dp-hs-h">Add five to your Home Screen to get pings</p>
      <ol className="dp-hs-steps">
        <li><span className="dp-hs-n">1</span><span>Tap Share <span className="dp-hs-ic">{SHARE_IOS}</span> in Safari</span></li>
        <li><span className="dp-hs-n">2</span><span>Choose <b>Add to Home Screen</b></span></li>
        <li><span className="dp-hs-n">3</span><span>Open five from your Home Screen and tap <b>Turn on pings</b></span></li>
      </ol>
      <p className="dp-note">Until then, it lands in your reminders inbox here. {inbox}</p>
    </div>
  );
  if (state === "on") return <p className="dp-note ok">{Ic.check}<span>Pings are on for this device. It’s also in your reminders inbox.</span> {inbox}</p>;
  if (state === "off") return (
    <div className="dp-hs">
      <button type="button" className="dp-btn ghost" disabled={busy} onClick={async () => { setBusy(true); try { setState(await enablePush()); } catch { setState("error"); } setBusy(false); }}>{Ic.bell(false)}<span>{busy ? "Turning on…" : "Turn on pings"}</span></button>
      <p className="dp-note">Or find it in your reminders inbox. {inbox}</p>
    </div>
  );
  return <p className="dp-note">{state === "denied" ? "Pings are blocked for five in this browser’s settings." : state === "error" ? "Couldn’t turn on pings here." : state === "not-configured" ? "Pings aren’t switched on for five yet." : "This browser can’t get pings."} It’ll be in your reminders inbox. {inbox}</p>;
}

export function PlanSheet({ req, now, env, onClose, onInbox }: { req: SheetReq; now: number; env: LineEnv | null; onClose: () => void; onInbox: () => void }) {
  const { p } = req;
  const mode: PlanMode = planMode(p);
  const st = usePlans();
  const plan = st.plans[p.ev.id];
  const rem: Reminder | undefined = st.rems[p.ev.id];
  const slots = useMemo(() => slotsFor(p, mode), [p, mode]);
  const [slot, setSlot] = useState(plan?.slot || slots[0]?.label || "");
  const [party, setParty] = useState<Party>(plan?.party || "place");
  const [where, setWhere] = useState((mode === "go" ? (plan?.venue !== p.venue ? plan?.venue : "") : plan?.partyPlace) || "");
  const [view, setView] = useState<SheetReq["kind"]>(req.kind === "follow" && !plan ? "plan" : req.kind);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(now);
  useEffect(() => { const i = window.setInterval(() => setTick(Date.now()), 30000); return () => clearInterval(i); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  // A deep link can open the sheet before my plans load: once the saved plan arrives, show it and fill the form from it (unless already edited).
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!plan || touched) return;
    if (plan.slot) setSlot(plan.slot);
    if (plan.party) setParty(plan.party);
    setWhere((mode === "go" ? (plan.venue !== p.venue ? plan.venue : "") : plan.partyPlace) || "");
    if (req.kind === "follow" && view === "plan") setView("follow");
  }, [plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const slotT = slots.find((s) => s.label === slot)?.t ?? null;
  const run = async (f: () => Promise<unknown>) => { setBusy(true); setErr(""); try { await f(); } catch (e) { if (!isSignedOut(e)) setErr((e as Error).message); } setBusy(false); };
  const commit = (chainId?: string | null) => run(async () => {
    await savePlan(p, { slot, slotAt: slotT != null ? new Date(slotT).toISOString() : null, venue: mode === "go" ? where.trim() : undefined, party: mode === "watch" ? party : undefined, partyPlace: mode === "watch" && party === "place" ? where.trim() : undefined, chainId: chainId ?? plan?.chainId ?? null });
    setView("follow");
  });
  const remind = () => run(async () => { await setReminder(p); setView("remind"); });
  // A chain started or joined here is linked to my plan. An existing plan keeps its own day and place; otherwise the form's choices are saved.
  const onChain = (c: GroupChain) => {
    if (!plansToken()) return;
    if (plan) void run(() => savePlan(p, { slot: plan.slot, slotAt: plan.slotT != null ? new Date(plan.slotT).toISOString() : null, venue: plan.mode === "go" ? (plan.venue !== p.venue ? plan.venue || "" : "") : undefined, party: plan.party, partyPlace: plan.partyPlace || undefined, chainId: c.id }));
    else void commit(c.id);
  };
  const kicker = view === "remind" ? (rem ? "Reminder set" : "Remind me") : view === "follow" ? (mode === "go" ? "You’re pulling up" : "You tapped in") : mode === "go" ? "Pull up" : "Tap in";
  const signedIn = st.signedIn;

  return (
    <div className="dp-scrim" onClick={onClose}>
      <div className="dp-sheet" role="dialog" aria-modal="true" aria-label={kicker + ": " + p.title} onClick={(e) => e.stopPropagation()}>
        <div className="dp-grab" aria-hidden />
        <button type="button" className="dp-x" aria-label="Close" onClick={onClose}>{X}</button>
        <div className="dp-head">
          <Poster ev={p.ev} size="p" className="dp-thumb" />
          <div>
            <p className="dp-kicker">{kicker}</p>
            <h2 className="dp-title">{p.title}</h2>
            <p className="dp-sub">{[slots[0]?.label, mode === "watch" ? "On " + airsOf(p) : p.venue].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        {err && <p className="dp-err" role="alert">{err}</p>}

        {view === "plan" && mode === "go" && (
          <>
            <p className="dp-h">{p.ev.dateonly ? "Pick a day" : "When"}</p>
            <div className="dp-chips" role="radiogroup" aria-label="Day">{slots.map((s) => <button type="button" key={s.label} role="radio" aria-checked={slot === s.label} className={"dp-chip" + (slot === s.label ? " on" : "")} onClick={() => { setTouched(true); setSlot(s.label); }}>{s.label}</button>)}</div>
            <p className="dp-h">{p.kind === "film" ? "Your theater" : "Venue"}</p>
            <div className="dp-row">
              <input className="dp-input" value={where} onChange={(e) => { setTouched(true); setWhere(e.target.value); }} placeholder={p.kind === "film" ? "Theater near you" : p.venue || "Venue"} aria-label={p.kind === "film" ? "Theater" : "Venue"} maxLength={80} />
              <a className="dp-link" href={ticketLink(p)} target="_blank" rel="noopener noreferrer">{p.ev.tix ? "Tickets" : p.kind === "film" ? "Showtimes" : "Tickets"}{Ic.out}</a>
            </div>
            {p.kind === "film" && <p className="dp-note">Showtimes and seats open on the ticket site.</p>}
            <p className="dp-h">Who’s pulling up</p>
            <Who id={p.ev.id} mode={mode} mine={Boolean(plan)} signedIn={signedIn} />
            <p className="dp-h">Chains</p>
            <Chains p={p} env={env} plan={plan} onChain={onChain} />
            <button type="button" className="dp-btn primary" disabled={busy} onClick={() => commit()}>{busy ? "Saving…" : "Pull up" + (slot ? " · " + slot : "")}</button>
            <button type="button" className="dp-btn text" disabled={busy} onClick={() => (rem ? setView("remind") : remind())}>{Ic.bell(Boolean(rem))}<span>{rem ? "Reminder set" : "Remind me"}</span></button>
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
              <button type="button" role="radio" aria-checked={party === "place"} className={"dp-chip" + (party === "place" ? " on" : "")} onClick={() => { setTouched(true); setParty("place"); }}>At a place</button>
              <button type="button" role="radio" aria-checked={party === "online"} className={"dp-chip" + (party === "online" ? " on" : "")} onClick={() => { setTouched(true); setParty("online"); }}>Online</button>
            </div>
            {party === "place" && <input className="dp-input full" value={where} onChange={(e) => { setTouched(true); setWhere(e.target.value); }} placeholder="Whose place, a bar, a lounge…" aria-label="Watch party place" maxLength={80} />}
            <p className="dp-h">Who tapped in</p>
            <Who id={p.ev.id} mode={mode} mine={Boolean(plan)} signedIn={signedIn} />
            <p className="dp-h">Watch party chain</p>
            <Chains p={p} env={env} plan={plan} onChain={onChain} />
            <button type="button" className="dp-btn primary" disabled={busy} onClick={() => commit()}>{busy ? "Saving…" : "Tap in" + (party === "online" ? " · online" : where.trim() ? " · " + where.trim() : "")}</button>
            <button type="button" className="dp-btn text" disabled={busy} onClick={() => (rem ? setView("remind") : remind())}>{Ic.bell(Boolean(rem))}<span>{rem ? "Reminder set" : "Remind me"}</span></button>
          </>
        )}

        {view === "remind" && (
          <div className="dp-remind">
            {rem ? (
              <>
                <p className="dp-remtxt">{Ic.bell(true)}<span>{rem.status === "sent" ? "Sent " + fmtWhen(rem.sentAt) : "We’ll ping you " + fmtWhen(rem.fireAt)}</span></p>
                <p className="dp-note">“{rem.body}”</p>
                <PushStep onInbox={onInbox} />
                <button type="button" className="dp-btn primary" onClick={() => setView(plan ? "follow" : "plan")}>{plan ? (mode === "go" ? "See your plan" : "See the watch party") : rem.cta}</button>
                <button type="button" className="dp-btn text" disabled={busy} onClick={() => run(async () => { await clearReminder(p.ev.id); onClose(); })}>Remove reminder</button>
              </>
            ) : (
              <>
                <p className="dp-note">{signedIn ? "Set a reminder and we’ll ping you before it starts." : "Sign up to get a ping before it starts."}</p>
                <button type="button" className="dp-btn primary" disabled={busy} onClick={remind}>{Ic.bell(false)}<span>Remind me</span></button>
              </>
            )}
          </div>
        )}

        {view === "follow" && plan && (
          <div className="dp-follow">
            <dl className="dp-dl">
              <div><dt>When</dt><dd>{plan.slot || "Soon"}</dd></div>
              <div><dt>Where</dt><dd>{plan.where}</dd></div>
            </dl>
            <p className="dp-h">Who’s in</p>
            <Who id={p.ev.id} mode={mode} mine signedIn={signedIn} />
            <p className="dp-h">{mode === "go" ? "Chains" : "Watch party chain"}</p>
            <Chains p={p} env={env} plan={plan} onChain={onChain} />
            <div className="dp-two">
              <button type="button" className="dp-btn primary" onClick={() => shareInvite(p, plan)}>{Ic.share}<span>Invite friends</span></button>
              {mode === "go" ? <a className="dp-btn ghost" href={ticketLink(p)} target="_blank" rel="noopener noreferrer">Tickets{Ic.out}</a> : <button type="button" className="dp-btn ghost" onClick={() => (rem ? setView("remind") : remind())}>{Ic.bell(Boolean(rem))}<span>{rem ? "Reminder set" : "Remind me"}</span></button>}
            </div>
            {mode === "go" && <button type="button" className="dp-btn text" onClick={() => (rem ? setView("remind") : remind())}>{Ic.bell(Boolean(rem))}<span>{rem ? "Reminder set" : "Remind me"}</span></button>}
            <div className="dp-two">
              <button type="button" className="dp-btn text" onClick={() => setView("plan")}>Change plan</button>
              <button type="button" className="dp-btn text" disabled={busy} onClick={() => run(async () => { await leavePlan(p.ev.id); onClose(); })}>{mode === "go" ? "Not pulling up" : "Tap out"}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* Reminders inbox: every reminder, sent ones first (unread marked), then upcoming. Works without push. */
export function InboxSheet({ pick, onClose, onOpen }: { pick: (id: string) => Pick | null; onClose: () => void; onOpen: (p: Pick) => void }) {
  const st = usePlans();
  useEffect(() => { const t = window.setTimeout(() => void markInboxSeen(), 1500); return () => clearTimeout(t); }, []);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const list = Object.values(st.rems).sort((a, b) => (a.status === "sent") !== (b.status === "sent") ? (a.status === "sent" ? -1 : 1) : a.status === "sent" ? Date.parse(b.sentAt || "") - Date.parse(a.sentAt || "") : Date.parse(a.fireAt) - Date.parse(b.fireAt));
  return (
    <div className="dp-scrim" onClick={onClose}>
      <div className="dp-sheet dp-inbox" role="dialog" aria-modal="true" aria-label="Reminders" onClick={(e) => e.stopPropagation()}>
        <div className="dp-grab" aria-hidden />
        <button type="button" className="dp-x" aria-label="Close" onClick={onClose}>{X}</button>
        <p className="dp-kicker">Reminders</p>
        <h2 className="dp-title">Your pings</h2>
        {!st.signedIn ? (
          <>
            <p className="dp-note">Sign up to set reminders and get pinged before things start.</p>
            <button type="button" className="dp-btn primary" onClick={() => askSignIn("Sign up to get reminders")}>Sign up</button>
          </>
        ) : !list.length ? (
          <p className="dp-note">No reminders yet. Tap Remind on anything in Dine and it shows up here.</p>
        ) : (
          <ul className="dp-inlist">
            {list.map((r) => {
              const p = pick(r.itemId);
              const sent = r.status === "sent";
              return (
                <li key={r.id}>
                  <button type="button" className={"dp-inrow" + (sent && !r.seen ? " new" : "")} onClick={() => p && onOpen(p)} disabled={!p}>
                    {p ? <Poster ev={p.ev} size="p" className="dp-inthumb" /> : <span className="dp-inthumb" />}
                    <span className="dp-intext">
                      <strong>{r.title}</strong>
                      <span>{sent ? r.body : "Pings " + fmtWhen(r.fireAt)}</span>
                      <small>{sent ? (r.delivered === "push" ? "Sent to your phone · " : "In your inbox · ") + fmtWhen(r.sentAt) : r.mode === "go" ? "Pull up" : "Tap in"}</small>
                    </span>
                    {sent && !r.seen && <i className="dp-indot" aria-label="New" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {st.signedIn && <PushStep />}
      </div>
    </div>
  );
}

/* Buttons used on the hero and in the viewer. */
export function PlanButtons({ p, cls, ghost, stop, onSheet }: { p: Pick; cls: string; ghost: string; stop?: (e: React.SyntheticEvent) => void; onSheet: (r: SheetReq) => void }) {
  const st = usePlans();
  const mode = planMode(p);
  const plan = st.plans[p.ev.id], rem = st.rems[p.ev.id];
  const s = stop || (() => {});
  const remindTap = async () => {
    if (!st.signedIn) { askSignIn("Sign up to get reminders"); return; }
    if (!rem) { try { await setReminder(p); } catch { /* the sheet shows the state */ } }
    onSheet({ p, kind: "remind" });
  };
  return (
    <>
      <button type="button" className={cls + (plan ? " done" : "")} onClick={(e) => { s(e); onSheet({ p, kind: plan ? "follow" : "plan" }); }}>{plan ? <>{Ic.check}<span>{mode === "go" ? "Pulling up" : "Tapped in"}</span></> : <span>{mainLabel(mode)}</span>}</button>
      {!p.nodate && <button type="button" className={ghost + (rem ? " done" : "")} onClick={(e) => { s(e); void remindTap(); }}>{Ic.bell(Boolean(rem))}<span>{rem ? "Reminder set" : "Remind"}</span></button>}
    </>
  );
}
