"use client";
/**
 * What a shared five link opens: an invite with one primary action that fits the thing shared (the Spotify "join the playlist" idea, native to each item).
 *   Line with a chain  -> "Join the chain"   adds you to the chain (line_chain_members), then Open the chain
 *   Line without one   -> "Seal this line"   writes your seal under it, which starts the chain
 *   Profile            -> "Follow @handle"
 *   Spot (Wine)        -> "Get directions"
 *   Tap In event       -> "Tap in"           (the existing Tap In sheet, App.tsx; this file is not used for events)
 * Signed-out people are asked to sign in first and the action finishes right after. Private, expired and deleted Lines show nothing.
 */
import { useEffect, useRef, useState } from "react";
import { lineShareTarget, type LineEnv, type NLine } from "./nana-line";
import { openShare, ShareIconButton } from "./share-sheet";
import { shareProfileUrl, sharePlaceUrl } from "./share-urls";
import { WORDMARK_D, WORDMARK_W } from "./wordmark-path";

export type InviteSpec =
  | { kind: "line"; id: string; from: string | null }
  | { kind: "profile"; id: string; from: string | null }
  | { kind: "place"; from: string | null; place: { name: string; ll: [number, number] | null; type: string; address: string } };

type LineInvite = { line: NLine; signedIn: boolean; chain: { rootId: string; exists: boolean; seals: number; people: number; isAuthor: boolean; joined: boolean }; invitedBy: { username: string; name: string; avatarUrl: string | null } | null };
type ProfileInvite = { user: { name: string; username: string; avatarUrl: string | null; bio: string | null; followers?: number; following?: number; iFollow?: boolean; isYou: boolean }; lineCount?: number };
type Who = { username: string; name: string; avatarUrl: string | null };

const people = (n: number) => (n === 1 ? "1 person" : n + " people");
const initial = (s: string) => (s.replace(/^@/, "").trim()[0] || "5").toUpperCase();

export function InviteLanding({ spec, env, requireSignIn, onClose, onOpenChain, onOpenProfile, onOpenWine }: {
  spec: InviteSpec; env: LineEnv; requireSignIn: (then?: () => void) => void; onClose: () => void;
  onOpenChain: (rootId: string) => void; onOpenProfile: (handle: string) => void; onOpenWine: () => void;
}) {
  const envRef = useRef(env); envRef.current = env;
  const tok = () => envRef.current.token || (typeof localStorage !== "undefined" ? localStorage.getItem("fs_token") : null);
  const [phase, setPhase] = useState<"loading" | "ready" | "gone">("loading");
  const [line, setLine] = useState<LineInvite | null>(null);
  const [prof, setProf] = useState<ProfileInvite | null>(null);
  const [who, setWho] = useState<Who | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState("");
  const from = spec.from;

  useEffect(() => {
    let dead = false;
    const t = tok();
    (async () => {
      try {
        if (spec.kind === "line") {
          const d = await env.api<LineInvite>("/api/line/" + encodeURIComponent(spec.id) + "/invite" + (from ? "?from=" + encodeURIComponent(from) : ""), { token: t });
          if (dead) return; setLine(d); setWho(d.invitedBy); setDone(d.chain.joined); setPhase("ready");
        } else if (spec.kind === "profile") {
          const d = await env.api<ProfileInvite>("/api/users/" + encodeURIComponent(spec.id), { token: t });
          if (dead) return; setProf(d); setDone(Boolean(d.user.iFollow)); setPhase("ready");
        } else setPhase("ready");
      } catch { if (!dead) setPhase("gone"); }
      if (spec.kind !== "line" && from) { try { const w = await env.api<{ user: Who }>("/api/users/" + encodeURIComponent(from), { token: t }); if (!dead) setWho({ username: w.user.username, name: w.user.name, avatarUrl: w.user.avatarUrl }); } catch {} }
    })();
    return () => { dead = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const needAuth = (then: () => void) => { if (tok()) then(); else requireSignIn(then); };
  const joinChain = () => needAuth(async () => {
    if (spec.kind !== "line" || !line) return; setBusy(true); setErr("");
    try {
      const r = await envRef.current.api<{ chain: LineInvite["chain"] }>("/api/line/" + encodeURIComponent(spec.id) + "/join-chain", { method: "POST", token: tok(), body: JSON.stringify({ from }) });
      setLine({ ...line, chain: r.chain }); setDone(true); envRef.current.flash("You’re in the chain");
    } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  });
  const seal = () => needAuth(async () => {
    if (spec.kind !== "line" || !line) return;
    if (!composing) { setComposing(true); return; }
    const text = draft.trim(); if (!text) { setErr("Write your line first"); return; }
    setBusy(true); setErr("");
    try {
      await envRef.current.api("/api/line", { method: "POST", token: tok(), body: JSON.stringify({ body: text, parentId: spec.id }) });
      setLine({ ...line, chain: { ...line.chain, exists: true, joined: true, seals: line.chain.seals + 1, people: line.chain.people + 1 } }); setDone(true); setComposing(false); envRef.current.flash("Sealed");
    } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  });
  const follow = () => needAuth(async () => {
    if (spec.kind !== "profile" || !prof) return; setBusy(true); setErr("");
    try {
      const fresh = await envRef.current.api<ProfileInvite>("/api/users/" + encodeURIComponent(spec.id), { token: tok() });
      if (fresh.user.isYou) { onOpenProfile(spec.id); return; }
      if (!fresh.user.iFollow) await envRef.current.api("/api/users/" + encodeURIComponent(spec.id) + "/follow", { method: "POST", token: tok() });
      setDone(true); envRef.current.flash("Following @" + spec.id);
    } catch (x) { setErr((x as Error).message); }
    setBusy(false);
  });
  const go = () => {
    if (spec.kind !== "place") return; const p = spec.place;
    const ll = p.ll; const apple = /iPhone|iPad|Mac/i.test(navigator.userAgent);
    const url = ll ? (apple ? "https://maps.apple.com/?daddr=" + ll[0] + "," + ll[1] + "&q=" + encodeURIComponent(p.name) : "https://www.google.com/maps/dir/?api=1&destination=" + ll[0] + "," + ll[1]) : "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(p.name);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const inviter = who ? "@" + who.username : from ? "@" + from : null;
  let headline = "", cta = "", doneHead = "", doneCta = "", run: () => void = () => {}, doneRun: () => void = onClose, sub = "";
  if (spec.kind === "line" && line) {
    const c = line.chain;
    if (c.exists) { headline = (inviter ? inviter + " invited you to join the chain" : "You’re invited to join the chain"); cta = "Join the chain"; run = joinChain; sub = people(c.people) + " in this chain"; }
    else { headline = (inviter ? inviter + " invited you to seal this line" : "Seal this line"); cta = composing ? "Seal it" : "Seal this line"; run = seal; sub = "Be the first to seal it and start the chain"; }
    doneHead = c.isAuthor ? "This is your chain" : "You’re in the chain"; doneCta = "Open the chain"; doneRun = () => { onClose(); onOpenChain(c.rootId); };
  } else if (spec.kind === "profile" && prof) {
    const u = prof.user; headline = inviter ? inviter + " invited you to follow @" + u.username : "Follow @" + u.username; cta = u.isYou ? "See your profile" : "Follow @" + u.username; run = u.isYou ? () => { onClose(); onOpenProfile(u.username); } : follow;
    doneHead = "You’re following @" + u.username; doneCta = "See their lines"; doneRun = () => { onClose(); onOpenProfile(u.username); };
    sub = [typeof u.followers === "number" ? u.followers + (u.followers === 1 ? " follower" : " followers") : "", typeof prof.lineCount === "number" ? prof.lineCount + (prof.lineCount === 1 ? " line" : " lines") : ""].filter(Boolean).join(" · ");
  } else if (spec.kind === "place") {
    headline = inviter ? inviter + " invited you to check out " + spec.place.name : "Check out " + spec.place.name; cta = "Get directions"; run = go; doneCta = "See more on Wine"; doneRun = () => { onClose(); onOpenWine(); }; sub = [spec.place.type, spec.place.address].filter(Boolean).join(" · ");
  }
  const L = line?.line;
  const shareIt: (() => void) | null =
    spec.kind === "line" && L ? () => openShare(lineShareTarget(L, env))
    : spec.kind === "profile" && prof ? () => openShare({ kind: "profile", url: shareProfileUrl(env.site, prof.user.username, env.me?.username), name: prof.user.name, handle: prof.user.username, bio: prof.user.bio, avatarUrl: prof.user.avatarUrl })
    : spec.kind === "place" && spec.place.ll ? () => openShare({ kind: "place", url: sharePlaceUrl(env.site, { name: spec.place.name, lat: spec.place.ll![0], lon: spec.place.ll![1], type: spec.place.type, address: spec.place.address }, env.me?.username), title: spec.place.name, when: spec.place.type, where: spec.place.address, imageUrl: null })
    : null;

  return (
    <div className="inv" role="dialog" aria-modal="true" aria-label="Invite">
      <header className="inv-top"><svg className="inv-wm" viewBox={"0 0 " + WORDMARK_W + " 100"} role="img" aria-label="five"><path fill="currentColor" d={WORDMARK_D} /></svg><span className="inv-r">{shareIt && <ShareIconButton label="Share this invite" onClick={shareIt} />}<button type="button" className="inv-x" onClick={onClose}>Not now</button></span></header>
      {phase === "loading" && <div className="inv-body"><div className="spinner" /></div>}
      {phase === "gone" && (
        <div className="inv-body">
          <h1 className="inv-h">{spec.kind === "line" ? "This line isn’t available" : spec.kind === "profile" ? "This profile isn’t available" : "This link isn’t available"}</h1>
          <p className="inv-sub">{spec.kind === "line" ? "It may be private, expired or deleted." : "Try opening five and looking around."}</p>
          <button type="button" className="inv-cta" onClick={onClose}>Open five</button>
        </div>
      )}
      {phase === "ready" && (
        <div className="inv-body">
          {inviter && <div className="inv-from"><span className={"inv-av" + (who?.avatarUrl ? "" : " is-fb")}>{who?.avatarUrl ? <img src={who.avatarUrl} alt="" /> : initial(inviter)}</span><span>{done ? doneHead : headline}</span></div>}
          {!inviter && <h1 className="inv-h">{done ? doneHead : headline}</h1>}
          {spec.kind === "line" && L && (
            <article className="inv-card">
              <div className="inv-author"><span className={"inv-av lg" + (L.avatarUrl ? "" : " is-fb")}>{L.avatarUrl ? <img src={L.avatarUrl} alt="" /> : initial(L.name)}</span><span><b>{L.name}</b>{L.username && <small>@{L.username}</small>}</span></div>
              {L.body.trim() && <p className="inv-text">{L.body}</p>}
              {L.imageUrl && <img className="inv-photo" src={L.imageUrl} alt="" />}
            </article>
          )}
          {spec.kind === "profile" && prof && (
            <article className="inv-card inv-center">
              <span className={"inv-av xl" + (prof.user.avatarUrl ? "" : " is-fb")}>{prof.user.avatarUrl ? <img src={prof.user.avatarUrl} alt="" /> : initial(prof.user.name)}</span>
              <b className="inv-name">{prof.user.name}</b><small>@{prof.user.username}</small>
              {prof.user.bio && <p className="inv-text sm">{prof.user.bio}</p>}
            </article>
          )}
          {spec.kind === "place" && (
            <article className="inv-card inv-center"><b className="inv-name">{spec.place.name}</b>{spec.place.type && <small>{spec.place.type}</small>}{spec.place.address && <p className="inv-text sm">{spec.place.address}</p>}</article>
          )}
          {sub && <p className="inv-sub">{sub}</p>}
          {composing && !done && (
            <div className="inv-compose"><textarea value={draft} maxLength={280} placeholder="Add your line…" onChange={(e) => setDraft(e.target.value)} autoFocus /><small>{draft.length}/280</small></div>
          )}
          {err && <p className="inv-err" role="alert">{err}</p>}
          <button type="button" className={"inv-cta" + (done && spec.kind !== "place" ? " is-done" : "")} disabled={busy} onClick={done && spec.kind !== "place" ? doneRun : run}>{busy ? "One sec…" : done && spec.kind !== "place" ? doneCta : cta}</button>
          {spec.kind === "place" && <button type="button" className="inv-2nd" onClick={doneRun}>{doneCta}</button>}
          {!tok() && !done && spec.kind !== "place" && <p className="inv-fine">You’ll sign in or sign up first, then it finishes.</p>}
        </div>
      )}
    </div>
  );
}
