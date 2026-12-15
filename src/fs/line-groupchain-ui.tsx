"use client";
/**
 * Event chains, frontend mock. Everything here copies UI that already exists in five:
 *  - the create sheet is the Chains "New chain" composer (ii1-msgs__compose-modal, group name input, chips, rows, full-width create button)
 *  - the chain row on the Ladder is the Chains list row (faces, name, kind tag, one-line preview) with the Line sheet's accent pill (ii1-eng-people__send)
 *  - the chain page lists members like Pine's people list rows
 * Endpoints (POST /api/event-chains, /:id/join) do not exist yet: see SPEC.md. Hidden unless chainPreview().
 */
import { useEffect, useState } from "react";
import { lineFallbackAv } from "./avatar";
import { CHAIN_LIMITS, CHAIN_NAME_MAX, PRIVACY, chainState, countLabel, createBody, defaultChainName, spotsLeft, stateLabel, tidyTitle, type ChainFace, type ChainPrivacy, type GroupChain } from "./line-groupchain";
import type { LineEnv } from "./nana-line";

const low = (s: string | null | undefined) => (s || "").toLowerCase();
const Face = ({ f, cls = "ii1-msgs__avatar" }: { f: ChainFace; cls?: string }) => <span className={cls + (f.avatarUrl ? "" : " is-fallback")} aria-hidden title={low(f.name)}><img src={f.avatarUrl || lineFallbackAv()} alt="" /></span>;
const chainIco = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M8.5 10.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM15.5 18.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" stroke="currentColor" strokeWidth="1.55" /><path d="M10.5 9.2 13.5 14.8" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" /></svg>;
const repostIco = <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 11V9.5A2.5 2.5 0 0 1 6.5 7H18m0 0-3-3m3 3-3 3M20 13v1.5a2.5 2.5 0 0 1-2.5 2.5H6m0 0 3 3m-3-3 3-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** The "aba started a chain" line above the card, like a repost header. */
export function ChainByline({ chain }: { chain: GroupChain }) {
  return <p className="ii1-gchain-by">{repostIco}<span><b>{chain.isCreator ? "you" : low(chain.by.name)}</b> started a chain</span></p>;
}

/** The chain on the Ladder card: faces, name, privacy tag, "3/8 joined", and the join pill. */
export function ChainStrip({ chain, busy, onJoin, onOpen }: { chain: GroupChain; busy: boolean; onJoin: () => void; onOpen: () => void }) {
  const st = chainState(chain); const left = spotsLeft(chain);
  const sub = st === "joined" ? chain.count + "/" + chain.limit + " · you're in" : st === "full" ? chain.count + "/" + chain.limit + " · full" : st === "closed" ? "closed" : countLabel(chain) + " · " + left + " left";
  return (
    <div className={"ii1-gchain is-" + st} role="group" aria-label={"Chain: " + chain.name}>
      <button type="button" className="ii1-gchain__body" onClick={onOpen} aria-label={"Open chain " + chain.name}>
        <span className="ii1-gchain__faces">{(chain.faces.length > 3 ? [chain.faces[0], ...chain.faces.slice(-2)] : chain.faces).map((f) => <Face key={f.id} f={f} cls="ii1-eng-faces__av" />)}</span>
        <span className="ii1-gchain__text">
          <strong className="ii1-gchain__name">{chain.name}</strong>
          <span className="ii1-gchain__sub"><span className="ii1-msgs__kind">{PRIVACY[chain.privacy].label}</span>{sub}</span>
        </span>
      </button>
      <button type="button" className={"ii1-eng-people__send ii1-gchain__pill" + (st === "joined" ? " is-sent" : "")} disabled={busy || st === "full" || st === "closed" || st === "invite"} onClick={st === "open" ? onJoin : onOpen} aria-label={st === "open" ? "Join the chain" : stateLabel[st]}>{busy ? "…" : stateLabel[st]}</button>
    </div>
  );
}

/** Create sheet. The Chains "New chain" composer (group chain mode) with the two settings Jesse asked for: privacy and a member limit. */
export function StartChainSheet({ env, eventId, postId, title, when, image, onClose, onStarted }: { env: LineEnv; eventId: string; postId: string; title: string; when: string; image: string | null; onClose: () => void; onStarted: (c: GroupChain) => void }) {
  const [name, setName] = useState(() => defaultChainName(title));
  const [privacy, setPrivacy] = useState<ChainPrivacy>("public");
  const [limit, setLimit] = useState<number>(8);
  const [friends, setFriends] = useState<{ id: string; name: string; username: string | null; avatarUrl: string | null }[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  useEffect(() => { if (!env.token) return; env.api<{ people: { id: string; name: string; username: string | null; avatarUrl: string | null }[] }>("/api/me/following", { token: env.token }).then((r) => setFriends(r.people.slice(0, 12))).catch(() => setFriends([])); }, [env]); // eslint-disable-line react-hooks/exhaustive-deps
  const room = limit - 1;
  const toggle = (u: string) => setPicked((p) => (p.includes(u) ? p.filter((x) => x !== u) : p.length < room ? [...p, u] : p));
  useEffect(() => { setPicked((p) => p.slice(0, room)); }, [room]);
  const create = async () => {
    if (!env.token) { env.signIn(); return; }
    setBusy(true); setErr("");
    try {
      const r = await env.api<{ chain: GroupChain }>("/api/event-chains", { method: "POST", token: env.token, body: JSON.stringify(createBody({ eventId, postId, name, privacy, limit, invite: picked })) });
      env.flash(privacy === "invite" ? "Chain started. Your people got the invite" : "Chain started. It's on the Ladder now");
      onStarted(r.chain); onClose();
    } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="ii1-msgs__compose-modal ii1-gchain-sheet" role="dialog" aria-modal="true" aria-label="Start a chain">
      <button type="button" className="ii1-msgs__compose-backdrop" aria-label="Close" onClick={onClose} />
      <div className="ii1-msgs__compose-panel">
        <header className="ii1-msgs__compose-head"><h2>start a chain</h2><button type="button" className="ii1-msgs__compose-close" onClick={onClose}>Close</button></header>
        <p className="ii1-msgs__compose-hint">A private chain for this event. It shows on the Ladder like a repost from you, so people can join and tap in together.</p>
        <div className="ii1-msgs__compose-scroll">
          <div className="ii1-msgs__compose-row ii1-gchain-sheet__event" aria-label="Event">
            {image ? <span className="ii1-gchain-sheet__thumb"><img src={image} alt="" /></span> : null}
            <span className="ii1-msgs__compose-meta"><strong>{title}</strong><small>{when}</small></span>
          </div>
          <input className="ii1-msgs__group-name" value={name} maxLength={CHAIN_NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="name your chain" aria-label="Chain name" />
          <p className="ii1-gchain-sheet__label">who can join</p>
          <div className="ii1-line-compose__chips" role="radiogroup" aria-label="Privacy">{(Object.keys(PRIVACY) as ChainPrivacy[]).map((k) => <button key={k} type="button" role="radio" aria-checked={privacy === k} className={"ii1-line-compose__chip" + (privacy === k ? " is-on" : "")} onClick={() => setPrivacy(k)}>{PRIVACY[k].label}</button>)}</div>
          <p className="ii1-gchain-sheet__note">{PRIVACY[privacy].hint}</p>
          <p className="ii1-gchain-sheet__label">limit</p>
          <div className="ii1-line-compose__chips" role="radiogroup" aria-label="Member limit">{CHAIN_LIMITS.map((n) => <button key={n} type="button" role="radio" aria-checked={limit === n} className={"ii1-line-compose__chip" + (limit === n ? " is-on" : "")} onClick={() => setLimit(n)}>{n}</button>)}</div>
          <p className="ii1-gchain-sheet__note">{limit} people including you. {room} spots to fill.</p>
          <p className="ii1-gchain-sheet__label">invite now{privacy === "invite" ? "" : " (optional)"}</p>
          {picked.length > 0 && <div className="ii1-msgs__compose-chips">{picked.map((u) => <span key={u} className="ii1-msgs__compose-chip">@{u}<button type="button" aria-label={"Remove " + u} onClick={() => toggle(u)}>×</button></span>)}</div>}
          <ul className="ii1-msgs__compose-list">
            {friends.map((p) => { const on = Boolean(p.username && picked.includes(p.username)); return (
              <li key={p.id}><button type="button" className="ii1-msgs__compose-row" onClick={() => p.username && toggle(p.username)}>
                <Face f={p} />
                <span className="ii1-msgs__compose-meta"><strong>{low(p.name) || p.username}</strong><small>@{p.username}</small></span>
                <span className={"ii1-eng-people__send" + (on ? " is-sent" : "")} style={{ marginLeft: "auto" }}>{on ? "added" : "add"}</span>
              </button></li>); })}
          </ul>
          {err && <p className="ii1-msgs__compose-hint" role="alert">{err}</p>}
        </div>
        <button type="button" className="ii1-msgs__compose-create" disabled={busy || !name.trim() || (privacy === "invite" && picked.length === 0)} onClick={() => void create()}>{busy ? "Starting…" : "Start chain"}</button>
      </div>
    </div>
  );
}

/** Chain page: tap the chain on the Ladder. Members listed like Pine's people rows; join (or open the chain) at the bottom. */
export function ChainPage({ chain, title, busy, onJoin, onClose }: { chain: GroupChain; title: string; busy: boolean; onJoin: () => void; onClose: () => void }) {
  const st = chainState(chain); const left = spotsLeft(chain);
  return (
    <div className="ii1-msgs__compose-modal ii1-gchain-sheet" role="dialog" aria-modal="true" aria-label={"Chain: " + chain.name}>
      <button type="button" className="ii1-msgs__compose-backdrop" aria-label="Close" onClick={onClose} />
      <div className="ii1-msgs__compose-panel">
        <header className="ii1-msgs__compose-head"><h2>{chain.name}</h2><button type="button" className="ii1-msgs__compose-close" onClick={onClose}>Close</button></header>
        <p className="ii1-msgs__compose-hint">{low(chain.by.name)} started this for {tidyTitle(title)}. <span className="ii1-msgs__kind">{PRIVACY[chain.privacy].label}</span> {countLabel(chain)}{left > 0 ? " · " + left + " spots left" : ""}</p>
        <div className="ii1-msgs__compose-scroll">
          <ul className="ii1-msgs__compose-list">
            {chain.faces.map((f, i) => (
              <li key={f.id}><div className="ii1-msgs__compose-row"><Face f={f} /><span className="ii1-msgs__compose-meta"><strong>{low(f.name)}</strong><small>@{f.username}</small></span>{i === 0 ? <span className="ii1-msgs__kind" style={{ marginLeft: "auto" }}>started it</span> : null}</div></li>))}
          </ul>
        </div>
        <button type="button" className="ii1-msgs__compose-create" disabled={busy || st === "full" || st === "closed" || st === "invite"} onClick={st === "open" ? onJoin : onClose}>{st === "open" ? "Join the chain" : st === "joined" ? "Open chain" : st === "full" ? "Full" : st === "closed" ? "Closed" : "Invite only"}</button>
      </div>
    </div>
  );
}
