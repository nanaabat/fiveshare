import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import type { RegionId } from "@/lib/config";
import { renderHome } from "@/components/HomeView";

export const dynamic = process.env.STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ region?: string }>;
}) {
  if (process.env.STATIC_EXPORT === "1") return renderHome("pioneer-valley", null);
  const query = await searchParams;
  const stored = (await cookies()).get("fs_region")?.value;
  const region: RegionId =
    query.region === "boston" || query.region === "pioneer-valley" ? query.region : stored === "boston" ? "boston" : "pioneer-valley";
  const user = await getCurrentUser();
  return renderHome(region, user);
}
