"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { User } from "@/lib/auth";
import type { RegionId } from "@/lib/config";

export function TopBar({ user, region }: { user: User | null; region: RegionId }) {
  const path = usePathname();
  const params = useSearchParams();
  const selected = params.get("region") === "boston" || params.get("region") === "pioneer-valley" ? (params.get("region") as RegionId) : region;
  const item = (href: string, label: string) => (
    <Link href={href} aria-current={path === href ? "page" : undefined}>
      {label}
    </Link>
  );
  return (
    <header className="topbar">
      <Link href={`/?region=${selected}`} className="wordmark" aria-label="fiveshare home">
        <img src="/logo.svg" alt="fiveshare" />
      </Link>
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
