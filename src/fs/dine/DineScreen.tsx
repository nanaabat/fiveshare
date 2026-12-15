"use client";
/* Dine, rebuilt: a short curated drop of real events. Three switchable directions (?dine=a|b|c). The old Home / Top 10 is still in App.tsx and shows with ?dine=old. */
import { useEffect, useMemo, useState } from "react";
import { FiveBar, BrandLink } from "../five-bar";
import { curate, posterUrl, type Pick } from "./curate";
import { useDine, type DineApi, type DineState } from "./parts";
import { DineA } from "./DineA";
import { DineB } from "./DineB";
import { DineC } from "./DineC";
import "../../app/dine.css";

export type Dir = "a" | "b" | "c";
export type DirProps = { picks: Pick[]; d: DineState; now: number; header: React.ReactNode };

export function useDineDir(): Dir | "old" {
  const [dir, setDir] = useState<Dir | "old">("a");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("dine");
    if (q === "a" || q === "b" || q === "c" || q === "old") setDir(q);
  }, []);
  return dir;
}

/* A pick only stays if its poster actually loads. Failed ones are dropped and the next best takes the slot. */
function usePosterCheck(cands: Pick[]) {
  const [bad, setBad] = useState<Set<string>>(new Set());
  useEffect(() => {
    let live = true;
    for (const p of cands) {
      const src = posterUrl(p.ev, "p"); if (!src) { setBad((s) => new Set(s).add(p.ev.id)); continue; }
      const im = new Image();
      im.onerror = () => { if (live) setBad((s) => (s.has(p.ev.id) ? s : new Set(s).add(p.ev.id))); };
      im.src = src;
    }
    return () => { live = false; };
  }, [cands]);
  return bad;
}

export function DineScreen({ api, dir }: { api: DineApi; dir: Dir }) {
  const { ctx } = api;
  const d = useDine(api);
  const hosts = useMemo(() => new Map(ctx.feed.schools.map((s) => [s.id, { short: s.short, city: s.city }])), [ctx.feed.schools]);
  const want = dir === "b" ? 6 : dir === "c" ? 12 : 9;
  const cands = useMemo(() => curate(ctx.feed.events, ctx.now, hosts, want + 14), [ctx.feed.events, ctx.now, hosts, want]);
  const bad = usePosterCheck(cands);
  const picks = useMemo(() => cands.filter((p) => !bad.has(p.ev.id)).slice(0, want).sort((a, b) => a.t - b.t), [cands, bad, want]);
  useEffect(() => {
    const h = document.documentElement;
    h.classList.add("dine-on", "dine-" + dir);
    return () => { h.classList.remove("dine-on", "dine-" + dir); };
  }, [dir]);
  const header = <FiveBar className="fs-bar--ig dn-bar" left={<BrandLink />} />;
  return (
    <div className={"dn dn-" + dir}>
      {dir === "a" && <DineA picks={picks} d={d} now={ctx.now} header={header} />}
      {dir === "b" && <DineB picks={picks} d={d} now={ctx.now} header={header} />}
      {dir === "c" && <DineC picks={picks} d={d} now={ctx.now} header={header} />}
    </div>
  );
}
