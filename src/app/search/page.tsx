import { Catalog } from "@/components/Catalog";
import { StaticSearch } from "@/components/StaticSearch";

export const metadata = { title: "Search" };
export const dynamic = process.env.STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";

export default function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (process.env.STATIC_EXPORT === "1") return <StaticSearch title="Search" />;
  return <Catalog searchParams={searchParams} path="/search" />;
}
