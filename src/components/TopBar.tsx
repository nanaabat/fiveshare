"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { User } from "@/lib/auth";
import type { RegionId } from "@/lib/config";

export function TopBar({ user, region }: { user: User | null; region: RegionId }) {
  const path = usePathname();
  const params = useSearchParams();
  const selected = params.get("region") === "boston" || params.get("region") === "pioneer-valley" ? (params.get("region") as RegionId) : region;
  const regionHref = (next: RegionId) => {
    const query = new URLSearchParams(params.toString());
    query.set("region", next);
    const base = path === "/search" || path === "/events" ? path : "/";
    return `${base}?${query.toString()}`;
  };
  const item = (href: string, label: string) => (
    <Link href={href} aria-current={path === href ? "page" : undefined}>
      {label}
    </Link>
  );
  return (
    <header className="topbar">
      <Link href={`/?region=${selected}`} className="wordmark">
        fiveshare
      </Link>
      <div className="region-switch" role="group" aria-label="Region">
        <Link href={regionHref("pioneer-valley")} aria-current={selected === "pioneer-valley" ? "true" : undefined}>
          Pioneer Valley
        </Link>
        <Link href={regionHref("boston")} aria-current={selected === "boston" ? "true" : undefined}>
          Boston
        </Link>
      </div>
      <nav className="top-nav" aria-label="Primary">
        {item("/", "Home")}
        {item("/search", "Search")}
        {user ? item("/saved", "Saved") : null}
        {user ? (
          item("/account", user.displayName)
        ) : (
          <Link href={`/login?next=${encodeURIComponent(path || "/")}`}>Sign in</Link>
        )}
      </nav>
    </header>
  );
}
