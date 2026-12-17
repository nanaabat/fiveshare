"use client";
// Mock gate: ?pinepreview=1 shows the Pine crews mock; anything else is the normal app.
import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import PineCrewsMock from "./pine-crews-mock";
import "../app/pine-crews.css";

export function PineGate({ children }: { children: ReactNode }) {
  const [mock, setMock] = useState(false);
  useEffect(() => { // screen=profile shows the REAL app (Mine) instead; MineView adds the Pines section when pinepreview=1.
    const q = new URLSearchParams(window.location.search);
    if (q.get("pinepreview") === "1" && q.get("screen") !== "profile") setMock(true); }, []);
  // ?pinepreview=1&screen=profile opens the plain Mine tab of the real app.
  useLayoutEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("pinepreview") === "1" && q.get("screen") === "profile" && q.get("tab") !== "mine") { q.set("tab", "mine"); window.history.replaceState(null, "", window.location.pathname + "?" + q.toString()); }
  }, []);
  return mock ? <PineCrewsMock /> : <>{children}</>;
}
