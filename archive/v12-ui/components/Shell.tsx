import { Suspense, type ReactNode } from "react";
import type { User } from "@/lib/auth";
import type { RegionId } from "@/lib/config";
import { SiteFooter } from "./SiteFooter";
import { TopBar } from "./TopBar";

export function Shell({ user, region, children }: { user: User | null; region: RegionId; children: ReactNode }) {
  return (
    <div className="shell">
      <Suspense>
        <TopBar user={user} region={region} />
      </Suspense>
      <main id="main">{children}</main>
      <SiteFooter />
    </div>
  );
}
