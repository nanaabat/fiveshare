"use client";
/**
 * Event chains. Everything here copies UI that already exists in five:
 *  - the create sheet is the Chains "New chain" composer (ii1-msgs__compose-modal, group name input, chips, rows, full-width create button)
 *  - the chain row on the Ladder is the Chains list row (faces, name, kind tag, one-line preview) with the Line sheet's accent pill (ii1-eng-people__send)
 *  - the chain page, requests screen and confirm are the same composer shell, with Pine's people-row anatomy
 * Every chain is approval based. Endpoints: worker/event-chains.mjs (see SPEC.md).
 */
import { useEffect, useState } from "react";
import { lineFallbackAv } from "./avatar";
import { CHAIN_LIMITS, CHAIN_NAME_MAX, PRIVACY, canApprove, chainState, countLabel, createBody, defaultChainName, mutualsLabel, requestsLabel, spotsLeft, stateLabel, tidyTitle, type ChainFace, type ChainPrivacy, type GroupChain, type Requester } from "./line-groupchain";
import type { LineEnv } from "./nana-line";

const low = (s: string | null | undefined) => (s || "").toLowerCase();
const Face = ({ f, cls = "ii1-msgs__avatar" }: { f: ChainFace; cls?: string }) => <span className={cls + (f.avatarUrl ? "" : " is-fallback")} aria-hidden title={low(f.name)}><img src={f.avatarUrl || lineFallbackAv()} alt="" /></span>;
const repostIco = <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden><path d="M4 11V9.5A2.5 2.5 0 0 1 6.5 7H18m0 0-3-3m3 3-3 3M20 13v1.5a2.5 2.5 0 0 1-2.5 2.5H6m0 0 3 3m-3-3 3-3" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>;
const lockIco = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden><rect x="5" y="10.5" width="14" height="9.5" rx="2.4" stroke="currentColor" strokeWidth="1.6" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;
const stackFaces = (faces: ChainFace[], n: number) => (faces.length > n ? [faces[0], ...faces.slice(-(n - 1))] : faces);

/** The "aba started a chain" line above the card, like a repost header. */
export function ChainByline({ chain }: { chain: GroupChain }) {
  return <p className="ii1-gchain-by">{repostIco}<span><b>{chain.isCreator ? "you" : low(chain.by.name)}</b> started a chain</span></p>;
}

/** The chain on the Ladder card: faces, name, privacy tag, count, and one pill. Nobody joins from here, they ask. */
export function ChainStrip({ chain, busy, onRequest, onCancel, onReview, onOpen }: { chain: GroupChain; busy: boolean; onRequest: () => void; onCancel: () => void; onReview: () => void; onOpen: () => void }) {
  const st = chainState(chain); const left = spotsLeft(chain); const reqs = chain.requests || 0;
  const sub = st === "joined" ? chain.count + "/" + chain.limit + " · you're in" : st === "requested" ? chain.count + "/" + chain.limit + " · request sent" : st === "creator" ? chain.count + "/" + chain.limit + (left === 0 ? " · full" : "") : st === "full" ? chain.count + "/" + chain.limit + " · full" : st === "closed" ? "closed" : st === "barred" ? "not open" : countLabel(chain) + " · " + left + " left";
  const pill = st === "creator" && reqs > 0 ? "review" : stateLabel[st];
  const act = st === "open" ? onRequest : st === "requested" ? onCancel : st === "creator" && reqs > 0 ? onReview : onOpen;
  const off = st === "full" || st === "closed" || st === "invite" || st === "barred";
  return (
    <div className={"ii1-gchain is-" + st} role="group" aria-label={"Chain: " + chain.name}>
      <button type="button" className="ii1-gchain__body" onClick={onOpen} aria-label={"Open chain " + chain.name}>
        <span className="ii1-gchain__faces">{stackFaces(chain.faces, 3).map((f) => <Face key={f.id} f={f} cls="ii1-eng-faces__av" />)}</span>
        <span className="ii1-gchain__text">
          <strong className="ii1-gchain__name">{chain.name}</strong>
          <span className="ii1-gchain__sub"><span className="ii1-msgs__kind">{PRIVACY[chain.privacy].label}</span>{sub}{st === "creator" && reqs > 0 ? <span className="ii1-gchain__badge">{requestsLabel(reqs)}</span> : null}</span>
        </span>
      </button>
      <button type="button" className={"ii1-eng-people__send ii1-gchain__pill" + (st === "requested" || st === "joined" || (st === "creator" && reqs === 0) ? " is-sent" : "")} disabled={busy || off} onClick={act} aria-label={st === "open" ? "Ask to join the chain" : st === "requested" ? "Requested. Tap to cancel" : pill}>{busy ? "…" : pill}</button>
    </div>
  );
}

/** Create sheet. The Chains "New chain" composer (group chain mode) with the two settings Jesse asked for: privacy and a member limit. */
export function StartChainSheet({ env, eventId, postId, title, when, image, onClose, onStarted }: { env: LineEnv; eventId: string; postId: string; title: string; when: string; image: string | null; onClose: () => void; onStarted: (c: GroupChain) => void }) {
  const [name, setName] = useState(() => defaultChainName(title));
  const [privacy, setPrivacy] = useState<ChainPrivacy>("public");
  const [limit, setLimit] = useState<number>(8);
  const [friends, setFriends] = useState<ChainFace[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  useEffect(() => { if (!env.token) return; env.api<{ people: ChainFace[] }>("/api/me/following", { token: env.token }).then((r) => setFriends(r.people.slice(0, 12))).catch(() => setFriends([])); }, [env]); // eslint-disable-line react-hooks/exhaustive-deps
  const room = limit - 1;
  const toggle = (u: string) => setPicked((p) => (p.includes(u) ? p.filter((x) => x !== u) : p.length < room ? [...p, u] : p));
  useEffect(() => { setPicked((p) => p.slice(0, room)); }, [room]);
  const create = async () => {
    if (!env.token) { env.signIn(); return; }
    setBusy(true); setErr("");
    try {
      const r = await env.api<{ chain: GroupChain }>("/api/event-chains", { method: "POST", token: env.token, body: JSON.stringify(createBody({ eventId, postId, name, privacy, limit, invite: picked })) });
      env.flash(privacy === "invite" ? "Chain started. Your people got the invite" : "Chain started. People can ask to join, you approve");
      onStarted(r.chain); onClose();
    } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="ii1-msgs__compose-modal ii1-gchain-sheet" role="dialog" aria-modal="true" aria-label="Start a chain">
      <button type="button" className="ii1-msgs__compose-backdrop" aria-label="Close" onClick={onClose} />
      <div className="ii1-msgs__compose-panel">
        <header className="ii1-msgs__compose-head"><h2>start a chain</h2><button type="button" className="ii1-msgs__compose-close" onClick={onClose}>Close</button></header>
        <p className="ii1-msgs__compose-hint">A chain for this event. It shows on the Ladder like a repost from you. People ask to join and you approve every person.</p>
        <div className="ii1-msgs__compose-scroll">
          <div className="ii1-msgs__compose-row ii1-gchain-sheet__event" aria-label="Event">
            {image ? <span className="ii1-gchain-sheet__thumb"><img src={image} alt="" /></span> : null}
            <span className="ii1-msgs__compose-meta"><strong>{title}</strong><small>{when}</small></span>
          </div>
          <input className="ii1-msgs__group-name" value={name} maxLength={CHAIN_NAME_MAX} onChange={(e) => setName(e.target.value)} placeholder="name your chain" aria-label="Chain name" />
          <p className="ii1-gchain-sheet__label">who can see it and ask</p>
          <div className="ii1-line-compose__chips" role="radiogroup" aria-label="Privacy">{(Object.keys(PRIVACY) as ChainPrivacy[]).map((k) => <button key={k} type="button" role="radio" aria-checked={privacy === k} className={"ii1-line-compose__chip" + (privacy === k ? " is-on" : "")} onClick={() => setPrivacy(k)}>{PRIVACY[k].label}</button>)}</div>
          <p className="ii1-gchain-sheet__note">{PRIVACY[privacy].hint}</p>
          <p className="ii1-gchain-sheet__label">limit</p>
          <div className="ii1-line-compose__chips" role="radiogroup" aria-label="Member limit">{CHAIN_LIMITS.map((n) => <button key={n} type="button" role="radio" aria-checked={limit === n} className={"ii1-line-compose__chip" + (limit === n ? " is-on" : "")} onClick={() => setLimit(n)}>{n}</button>)}</div>
          <p className="ii1-gchain-sheet__note">{limit} people including you. approvals stop when it's full.</p>
          <p className="ii1-gchain-sheet__label">invite now{privacy === "invite" ? "" : " (optional)"}</p>
          {picked.length > 0 && <div className="ii1-msgs__compose-chips">{picked.map((u) => <span key={u} className="ii1-msgs__compose-chip">@{u}<button type="button" aria-label={"Remove " + u} onClick={() => toggle(u)}>×</button></span>)}</div>}
          <ul className="ii1-msgs__compose-list">
            {friends.map((p) => { const on = Boolean(p.username && picked.includes(p.username)); return (
              <li key={p.id}><button type="button" className="ii1-msgs__compose-row" onClick={() => p.username && toggle(p.username)}>
                <Face f={p} />
                <span className="ii1-msgs__compose-meta"><strong>{low(p.name) || p.username}</strong><small>@{p.username}</small></span>
                <span className={"ii1-eng-people__send" + (on ? " is-sent" : "")} style={{ marginLeft: "auto" }}>{on ? "invited" : "invite"}</span>
              </button></li>); })}
          </ul>
          {err && <p className="ii1-msgs__compose-hint" role="alert">{err}</p>}
        </div>
        <button type="button" className="ii1-msgs__compose-create" disabled={busy || !name.trim() || (privacy === "invite" && picked.length === 0)} onClick={() => void create()}>{busy ? "Starting…" : "Start chain"}</button>
      </div>
    </div>
  );
}

/** Requests screen (creator only). Row: avatar, lowercase name, @handle · school, mutuals, approve / decline. */
export function RequestsSheet({ env, chain, onClose, onChanged }: { env: LineEnv; chain: GroupChain; onClose: () => void; onChanged: (c: GroupChain) => void }) {
  const [rows, setRows] = useState<Requester[] | null>(null); const [busy, setBusy] = useState(""); const [err, setErr] = useState("");
  useEffect(() => { env.api<{ requests: Requester[] }>("/api/event-chains/" + encodeURIComponent(chain.id) + "/requests", { token: env.token }).then((r) => setRows(r.requests)).catch((x) => { setRows([]); setErr((x as Error).message); }); }, [chain.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const left = spotsLeft(chain); const ok = canApprove(chain);
  const act = async (r: Requester, what: "approve" | "decline") => {
    setBusy(r.id + what); setErr("");
    try {
      const x = await env.api<{ chain: GroupChain }>("/api/event-chains/" + encodeURIComponent(chain.id) + "/" + what, { method: "POST", token: env.token, body: JSON.stringify({ userId: r.id }) });
      setRows((o) => (o || []).filter((y) => y.id !== r.id)); onChanged(x.chain);
      env.flash(what === "approve" ? low(r.name) + " is in, and tapped in to the event" : low(r.name) + " declined. they can't ask again");
    } catch (e) { setErr((e as Error).message); }
    setBusy("");
  };
  return (
    <div className="ii1-msgs__compose-modal ii1-gchain-sheet" role="dialog" aria-modal="true" aria-label="Chain requests">
      <button type="button" className="ii1-msgs__compose-backdrop" aria-label="Close" onClick={onClose} />
      <div className="ii1-msgs__compose-panel">
        <header className="ii1-msgs__compose-head"><h2>requests{rows ? " · " + rows.length : ""}</h2><button type="button" className="ii1-msgs__compose-close" onClick={onClose}>Close</button></header>
        <p className="ii1-msgs__compose-hint">{chain.name} · {countLabel(chain)} · {left === 0 ? "full, approvals have stopped" : left + (left === 1 ? " spot left" : " spots left")}. only you approve. declined people can't ask again.</p>
        <div className="ii1-msgs__compose-scroll">
          {rows == null && <p className="ii1-msgs__compose-hint">loading…</p>}
          {rows && rows.length === 0 && <p className="ii1-msgs__compose-hint">no requests right now.</p>}
          <ul className="ii1-msgs__compose-list">
            {(rows || []).map((r) => (
              <li key={r.id} className="ii1-gchain-req">
                <Face f={r} />
                <span className="ii1-msgs__compose-meta ii1-gchain-req__meta">
                  <strong>{low(r.name)}</strong>
                  <small>@{r.username}{r.school ? " · " + low(r.school) : ""}</small>
                  <small className="ii1-gchain-req__mutuals">{mutualsLabel(r.mutuals)}{r.suggestedBy ? " · suggested by " + low(r.suggestedBy) : ""}</small>
                </span>
                <span className="ii1-gchain-req__btns">
                  <button type="button" className="ii1-eng-people__send" disabled={!ok || Boolean(busy)} onClick={() => void act(r, "approve")} aria-label={"Approve " + low(r.name)}>approve</button>
                  <button type="button" className="ii1-eng-people__send is-sent" disabled={Boolean(busy)} onClick={() => void act(r, "decline")} aria-label={"Decline " + low(r.name)}>decline</button>
                </span>
              </li>))}
          </ul>
          {err && <p className="ii1-msgs__compose-hint" role="alert">{err}</p>}
        </div>
        <button type="button" className="ii1-msgs__compose-create" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

/**
 * Chain page: tap the strip. Not a member: only name, privacy, faces, count and spots left. Members and plans stay hidden until approved.
 * Member: member list, plans (meet spot, notes), suggest someone, report. Creator: also remove / block.
 */
export function ChainPage({ env, chain, title, busy, onRequest, onCancel, onReview, onChanged, onClose }: { env: LineEnv; chain: GroupChain; title: string; busy: boolean; onRequest: () => void; onCancel: () => void; onReview: () => void; onChanged: (c: GroupChain) => void; onClose: () => void }) {
  const st = chainState(chain); const left = spotsLeft(chain);
  const inside = chain.isMember || chain.isCreator;
  const [suggest, setSuggest] = useState(false); const [people, setPeople] = useState<ChainFace[]>([]); const [sent, setSent] = useState<Record<string, boolean>>({});
  useEffect(() => { if (!suggest || !env.token) return; env.api<{ people: ChainFace[] }>("/api/me/following", { token: env.token }).then((r) => setPeople(r.people.slice(0, 6))).catch(() => setPeople([])); }, [suggest]); // eslint-disable-line react-hooks/exhaustive-deps
  const call = async (path: string, body: unknown, msg: string) => { try { const r = await env.api<{ chain?: GroupChain }>("/api/event-chains/" + encodeURIComponent(chain.id) + "/" + path, { method: "POST", token: env.token, body: JSON.stringify(body) }); if (r.chain) onChanged(r.chain); env.flash(msg); } catch (x) { env.flash((x as Error).message); } };
  const suggestFn = async (p: ChainFace) => { if (sent[p.id] || !p.username) return; await call("suggest", { handle: p.username }, "Suggested " + low(p.name) + ". " + low(chain.by.name) + " decides"); setSent((s) => ({ ...s, [p.id]: true })); };
  const foot = st === "open" ? { t: "Ask to join", f: onRequest, off: false } : st === "requested" ? { t: "Requested · tap to cancel", f: onCancel, off: false } : st === "creator" ? { t: (chain.requests || 0) > 0 ? "Review " + requestsLabel(chain.requests || 0) : "Open chain", f: (chain.requests || 0) > 0 ? onReview : onClose, off: false } : st === "joined" ? { t: "Open chain", f: onClose, off: false } : { t: stateLabel[st][0].toUpperCase() + stateLabel[st].slice(1), f: onClose, off: true };
  return (
    <div className="ii1-msgs__compose-modal ii1-gchain-sheet" role="dialog" aria-modal="true" aria-label={"Chain: " + chain.name}>
      <button type="button" className="ii1-msgs__compose-backdrop" aria-label="Close" onClick={onClose} />
      <div className="ii1-msgs__compose-panel">
        <header className="ii1-msgs__compose-head"><h2>{chain.name}</h2><button type="button" className="ii1-msgs__compose-close" onClick={onClose}>Close</button></header>
        <p className="ii1-msgs__compose-hint">{low(chain.by.name)} started this for {tidyTitle(title)}. <span className="ii1-msgs__kind">{PRIVACY[chain.privacy].label}</span> {countLabel(chain)}{left > 0 ? " · " + left + (left === 1 ? " spot left" : " spots left") : " · full"}</p>
        <div className="ii1-msgs__compose-scroll">
          {!inside && (
            <div className="ii1-gchain-locked">
              <span className="ii1-gchain__faces">{stackFaces(chain.faces, 5).map((f) => <Face key={f.id} f={f} cls="ii1-eng-faces__av" />)}</span>
              <p className="ii1-gchain-locked__n">{chain.count} {chain.count === 1 ? "person" : "people"} · {left} {left === 1 ? "spot" : "spots"} left</p>
              <p className="ii1-gchain-locked__note"><span aria-hidden>{lockIco}</span><span>names, chat and plans stay hidden until {low(chain.by.name)} approves you.</span></p>
            </div>
          )}
          {inside && chain.plans && (
            <div className="ii1-gchain-plans" aria-label="Plans">
              <p className="ii1-gchain-sheet__label">plans</p>
              <p className="ii1-gchain-plans__row"><b>meet spot</b>{chain.plans.spot}</p>
              <p className="ii1-gchain-plans__row"><b>notes</b>{chain.plans.note}</p>
            </div>
          )}
          {inside && (
            <>
              <p className="ii1-gchain-sheet__label">members</p>
              <ul className="ii1-msgs__compose-list">
                {chain.faces.map((f, i) => { const me = env.me?.id === f.id; return (
                  <li key={f.id}><div className="ii1-msgs__compose-row"><Face f={f} /><span className="ii1-msgs__compose-meta"><strong>{low(f.name)}</strong><small>@{f.username}</small></span>
                    <span className="ii1-gchain-req__btns">
                      {i === 0 ? <span className="ii1-msgs__kind">started it</span> : null}
                      {chain.isCreator && i > 0 && !me ? <><button type="button" className="ii1-eng-people__send is-sent" onClick={() => void call("remove", { userId: f.id }, "Removed " + low(f.name) + ". they can't ask again")}>remove</button><button type="button" className="ii1-eng-people__send is-sent" onClick={() => void call("block", { userId: f.id }, "Blocked " + low(f.name) + ". they won't see your chains")}>block</button></> : null}
                      {!chain.isCreator && !me && i > 0 ? <button type="button" className="ii1-eng-people__send is-sent" onClick={() => void call("report", { userId: f.id }, "Reported. thanks for telling us")}>report</button> : null}
                    </span></div></li>); })}
              </ul>
              {!chain.isCreator && chain.isMember && (
                <>
                  <button type="button" className="ii1-msgs__compose-row ii1-gchain-start" onClick={() => setSuggest((v) => !v)}><span className="ii1-msgs__compose-meta"><strong>suggest someone</strong><small>{low(chain.by.name)} gets a request and decides. you can't add people yourself.</small></span><span aria-hidden className="ii1-gchain-start__go">{suggest ? "⌃" : "›"}</span></button>
                  {suggest && <ul className="ii1-msgs__compose-list">{people.map((p) => <li key={p.id}><div className="ii1-msgs__compose-row"><Face f={p} /><span className="ii1-msgs__compose-meta"><strong>{low(p.name)}</strong><small>@{p.username}</small></span><button type="button" className={"ii1-eng-people__send" + (sent[p.id] ? " is-sent" : "")} style={{ marginLeft: "auto" }} onClick={() => void suggestFn(p)}>{sent[p.id] ? "suggested" : "suggest"}</button></div></li>)}</ul>}
                </>
              )}
            </>
          )}
          {!chain.isCreator && <button type="button" className="ii1-gchain-report" onClick={() => void call("report", {}, "Reported. thanks for telling us")}>report this chain</button>}
        </div>
        <button type="button" className="ii1-msgs__compose-create" disabled={busy || foot.off} onClick={foot.f}>{foot.t}</button>
      </div>
    </div>
  );
}

/** Shown when you tap out of an event whose chain you are in. */
export function LeaveChainConfirm({ chain, onBoth, onTapOutOnly, onClose }: { chain: GroupChain; onBoth: () => void; onTapOutOnly: () => void; onClose: () => void }) {
  // The creator can't stay in a chain they're not going to: tapping out closes it (confirm says so).
  if (chain.isCreator) return (
    <div className="ii1-msgs__compose-modal ii1-gchain-sheet ii1-gchain-confirm" role="alertdialog" aria-modal="true" aria-label="Close your chain?">
      <button type="button" className="ii1-msgs__compose-backdrop" aria-label="Cancel" onClick={onClose} />
      <div className="ii1-msgs__compose-panel">
        <header className="ii1-msgs__compose-head"><h2>close your chain?</h2><button type="button" className="ii1-msgs__compose-close" onClick={onClose}>Cancel</button></header>
        <p className="ii1-msgs__compose-hint">you're tapping out of this event. this closes your chain <b>{chain.name}</b> ({countLabel(chain)}).</p>
        <div className="ii1-gchain-confirm__btns">
          <button type="button" className="ii1-msgs__compose-create" onClick={onBoth}>Tap out and close the chain</button>
          <button type="button" className="ii1-gchain-confirm__alt" onClick={onClose}>Stay tapped in</button>
        </div>
      </div>
    </div>
  );
  return (
    <div className="ii1-msgs__compose-modal ii1-gchain-sheet ii1-gchain-confirm" role="alertdialog" aria-modal="true" aria-label="Leave the chain too?">
      <button type="button" className="ii1-msgs__compose-backdrop" aria-label="Cancel" onClick={onClose} />
      <div className="ii1-msgs__compose-panel">
        <header className="ii1-msgs__compose-head"><h2>leave the chain too?</h2><button type="button" className="ii1-msgs__compose-close" onClick={onClose}>Cancel</button></header>
        <p className="ii1-msgs__compose-hint">you're tapping out of this event. you're also in <b>{chain.name}</b> ({countLabel(chain)}). if you leave it, you'd have to ask again and {low(chain.by.name)} would have to approve you.</p>
        <div className="ii1-gchain-confirm__btns">
          <button type="button" className="ii1-msgs__compose-create" onClick={onBoth}>Tap out and leave the chain</button>
          <button type="button" className="ii1-gchain-confirm__alt" onClick={onTapOutOnly}>Just tap out, stay in the chain</button>
        </div>
      </div>
    </div>
  );
}
