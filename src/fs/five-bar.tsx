"use client";
/* One top bar for every top-level screen (Grok Bot iOS style): pinned to the top, no background and no hard edge. The buttons float over a progressive frosted blur (strong under the status bar, clear at the bottom edge); content scrolls underneath. Each screen passes its own header controls as left / center / right. */
import type { ReactNode } from "react";
import { WORDMARK_D, WORDMARK_W } from "./wordmark-path";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
export function Wordmark({ className }: { className?: string }) {
  return <svg className={"wordmark" + (className ? " " + className : "")} viewBox={"0 0 " + WORDMARK_W + " 100"} role="img" aria-label="five"><path fill="currentColor" d={WORDMARK_D} /></svg>;
}
export function BrandLink() { return <a href={BASE + "/"} className="brand five-logo" aria-label="five home"><Wordmark className="five-wm" /></a>; }

export function FiveBar({ left, center, right, className = "", overlay = false }: { left?: ReactNode; center?: ReactNode; right?: ReactNode; className?: string; overlay?: boolean }) {
  return (
    <header className={"fs-bar" + (overlay ? " fs-bar--ov" : "") + (className ? " " + className : "")}>
      <div className="fs-bar__blur" aria-hidden><i /><i /><i /><i /><i /><i /><b /></div>
      <div className="fs-bar__row">
        <div className="fs-bar__l">{left}</div>
        <div className="fs-bar__c">{center}</div>
        <div className="fs-bar__r">{right}</div>
      </div>
    </header>
  );
}
