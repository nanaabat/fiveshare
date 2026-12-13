"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { withBase } from "@/lib/mode";

type Hit = { id: number; title: string; when: string; schoolName: string };

export function LocalSaved() {
  const [going, setGoing] = useState<Hit[]>([]);
  const [saved, setSaved] = useState<Hit[]>([]);

  useEffect(() => {
    const marks = JSON.parse(localStorage.getItem("fiveshare-marks") || "{}") as Record<string, { saved?: boolean; going?: boolean }>;
    fetch(withBase("/data/search.json"))
      .then((response) => response.json())
      .then((rows: Hit[]) => {
        const byId = new Map(rows.map((row) => [String(row.id), row]));
        const picked = (field: "saved" | "going") =>
          Object.entries(marks)
            .filter(([, mark]) => mark[field])
            .map(([id]) => byId.get(id))
            .filter((row): row is Hit => Boolean(row));
        setGoing(picked("going"));
        setSaved(picked("saved"));
      })
      .catch(() => undefined);
  }, []);

  const list = (rows: Hit[], empty: string) =>
    rows.length === 0 ? (
      <p className="notice">{empty}</p>
    ) : (
      <ul>
        {rows.map((row) => (
          <li key={row.id}>
            <Link href={`/events/${row.id}`}>{row.title}</Link>
            <span className="quiet">
              {" "}
              · {row.schoolName} · {row.when}
            </span>
          </li>
        ))}
      </ul>
    );

  return (
    <div className="page">
      <h1>Saved and RSVPs</h1>
      <p className="quiet">These stay in this browser. An RSVP here is not a ticket and not a school registration.</p>
      <h2>Going</h2>
      {list(going, "You have not RSVPed to an event yet.")}
      <h2>Saved</h2>
      {list(saved, "You have not saved an event yet.")}
    </div>
  );
}
