"use client";
/* Dine, rebuilt: a short curated drop of real events. Three switchable directions (?dine=a|b|c). The old Home / Top 10 is still in App.tsx and shows with ?dine=old. */
import { useEffect, useMemo, useState } from "react";
import { FiveBar, BrandLink } from "../five-bar";
import { curate, posterUrl, type Pick } from "./curate";
import { useDine, type DineApi, type DineState } from "./parts";
import { configurePlans } from "./plan";
import { DineA } from "./DineA";
import { DineB } from "./DineB";
import { DineC } from "./DineC";
import { DineD } from "./DineD";
import "../../app/dine.css";

export type Dir = "a" | "b" | "c" | "d";
export type DirProps = { picks: Pick[]; d: DineState; now: number; header: React.ReactNode };

export function useDineDir(): Dir | "old" {
  const [dir, setDir] = useState<Dir | "old">("d");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("dine");
    if (q === "a" || q === "b" || q === "c" || q === "d" || q === "old") setDir(q);
  }, []);
  return dir;
}

/* A pick only stays if its poster actually loads. Failed ones are dropped and the next best takes the slot.
   Also reads each poster at 60x80 to tell real photographs from flyers and generated cards (smooth fills, hard text edges).
   Direction D prefers photographs. */
function usePosterCheck(cands: Pick[]) {
  const [bad, setBad] = useState<Set<string>>(new Set());
  const [flat, setFlat] = useState<Set<string>>(new Set());
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true, left = cands.length;
    const settle = () => { left -= 1; if (left <= 0 && live) setReady(true); };
    const t = window.setTimeout(() => live && setReady(true), 4000);
    if (!cands.length) setReady(true);
    for (const p of cands) {
      const src = posterUrl(p.ev, "p"); if (!src) { setBad((s) => new Set(s).add(p.ev.id)); settle(); continue; }
      const im = new Image();
      im.onerror = () => { if (live) setBad((s) => (s.has(p.ev.id) ? s : new Set(s).add(p.ev.id))); settle(); };
      im.onload = () => {
        try {
          const c = document.createElement("canvas"); c.width = 60; c.height = 80;
          const x = c.getContext("2d", { willReadFrequently: true }); if (!x) return settle();
          x.drawImage(im, 0, 0, 60, 80);
          const a = x.getImageData(0, 0, 60, 80).data; let flatN = 0, hard = 0, tot = 0;
          const g = (i: number) => (a[i] + a[i + 1] + a[i + 2]) / 3;
          for (let yy = 0; yy < 79; yy++) for (let xx = 0; xx < 59; xx++) { const i = (yy * 60 + xx) * 4; const m = Math.abs(g(i + 4) - g(i)) + Math.abs(g(i + 240) - g(i)); tot++; if (m < 4) flatN++; if (m > 60) hard++; }
          if (live && (flatN / tot > 0.45 || hard / tot > 0.16)) setFlat((s) => (s.has(p.ev.id) ? s : new Set(s).add(p.ev.id)));
        } catch { /* canvas blocked: keep the pick */ }
        settle();
      };
      im.src = src;
    }
    return () => { live = false; window.clearTimeout(t); };
  }, [cands]);
  return { bad, flat, ready };
}

export function DineScreen({ api, dir }: { api: DineApi; dir: Dir }) {
  const { ctx } = api;
  const d = useDine(api);
  // Plans, chains and reminders talk to the API with this session (plan.ts). Signed out -> the sign-up prompt.
  useEffect(() => { configurePlans({ api: api.lineEnv?.api, token: api.token ?? null, signIn: api.signIn, flash: api.flash }); }, [api.lineEnv, api.token, api.signIn, api.flash]);
  const hosts = useMemo(() => new Map(ctx.feed.schools.map((s) => [s.id, { short: s.short, city: s.city }])), [ctx.feed.schools]);
  const want = dir === "b" ? 6 : dir === "c" ? 12 : dir === "d" ? 1 : 9;
  const cands = useMemo(() => curate(ctx.feed.events, ctx.now, hosts, want + 14, dir === "d"), [ctx.feed.events, ctx.now, hosts, want]);
  const { bad, flat, ready } = usePosterCheck(cands);
  const picks = useMemo(() => {
    const ok = cands.filter((p) => !bad.has(p.ev.id));
    if (dir === "d") {
      if (!ready) return [];
      const photos = ok.filter((p) => !flat.has(p.ev.id));
      return (photos.length >= 12 ? photos : [...photos, ...ok.filter((p) => flat.has(p.ev.id))]).slice(0, want);
    }
    return ok.slice(0, want).sort((a, b) => a.t - b.t);
  }, [cands, bad, flat, ready, want, dir]);
  useEffect(() => {
    const h = document.documentElement;
    h.classList.add("dine-on", "dine-" + dir);
    const prev = h.getAttribute("data-esi-theme");
    if (dir === "d") h.setAttribute("data-esi-theme", "dark"); // Dine D is black
    return () => { h.classList.remove("dine-on", "dine-" + dir); if (dir === "d" && prev) h.setAttribute("data-esi-theme", prev); };
  }, [dir]);
  const header = <FiveBar className="fs-bar--ig dn-bar" left={<BrandLink />} />;
  return (
    <div className={"dn dn-" + dir}>
      {dir === "a" && <DineA picks={picks} d={d} now={ctx.now} header={header} />}
      {dir === "b" && <DineB picks={picks} d={d} now={ctx.now} header={header} />}
      {dir === "d" && <DineD events={ctx.feed.events} d={d} now={ctx.now} header={header} env={api.lineEnv ?? null} />}
      {dir === "c" && <DineC picks={picks} d={d} now={ctx.now} header={header} />}
    </div>
  );
}
