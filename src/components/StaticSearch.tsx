"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Photo } from "@/components/Photo";
import { schools, REGIONS } from "@/lib/config";
import { withBase } from "@/lib/mode";

type Hit = {
  id: number;
  title: string;
  schoolId: string;
  schoolName: string;
  region: string;
  category: string | null;
  when: string;
  location: string | null;
  description: string;
  imageUrl: string | null;
};

export function StaticSearch({ title = "Search" }: { title?: string }) {
  const [rows, setRows] = useState<Hit[]>([]);
  const [q, setQ] = useState("");
  const [region, setRegion] = useState("");
  const [school, setSchool] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQ(params.get("q") || "");
    setRegion(params.get("region") || "");
    setSchool(params.get("school") || "");
    fetch(withBase("/data/search.json"))
      .then((response) => response.json())
      .then((body: Hit[]) => setRows(body))
      .catch(() => setFailed(true));
  }, []);

  const matched = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((row) => {
      if (region && row.region !== region) return false;
      if (school && row.schoolId !== school) return false;
      if (!needle) return true;
      return `${row.title} ${row.schoolName} ${row.location ?? ""} ${row.description}`.toLowerCase().includes(needle);
    });
  }, [rows, q, region, school]);

  return (
    <div className="page">
      <h1>{title}</h1>
      <p className="quiet">
        {failed ? "The search index did not load." : `${matched.length} listings.`} Saves stay in this browser.
      </p>
      <form className="filters" method="get" action={withBase("/search")}>
        <label>
          Search
          <input name="q" type="search" value={q} onChange={(event) => setQ(event.target.value)} placeholder="Title, place, or description" />
        </label>
        <label>
          Region
          <select name="region" value={region} onChange={(event) => setRegion(event.target.value)}>
            <option value="">All regions</option>
            {REGIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          School
          <select name="school" value={school} onChange={(event) => setSchool(event.target.value)}>
            <option value="">All schools</option>
            {schools.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      </form>
      <div className="card-grid">
        {matched.slice(0, 48).map((row) => (
          <Link key={row.id} href={`/events/${row.id}`} className="poster">
            <Photo url={row.imageUrl} title={row.title} sizes="18vw" display={360} />
            <span className="poster-meta">
              <strong>{row.title}</strong>
              <em>{row.when}</em>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
