import { Catalog } from "@/components/Catalog";
import { StaticSearch } from "@/components/StaticSearch";

export const metadata = { title: "Events" };
export const dynamic = process.env.STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";

export default function EventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (process.env.STATIC_EXPORT === "1") return <StaticSearch title="Events" />;
  return <Catalog searchParams={searchParams} path="/events" />;
}
