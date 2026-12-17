"use client";
// Mock gate: ?pinepreview=1 shows the Pine crews mock; anything else is the normal app.
import { useEffect, useState, type ReactNode } from "react";
import PineCrewsMock from "./pine-crews-mock";

export function PineGate({ children }: { children: ReactNode }) {
  const [mock, setMock] = useState(false);
  useEffect(() => { if (new URLSearchParams(window.location.search).get("pinepreview") === "1") setMock(true); }, []);
  return mock ? <PineCrewsMock /> : <>{children}</>;
}
