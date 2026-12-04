import { Catalog } from "@/components/Catalog";

export const metadata = { title: "Search" };

export default function SearchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <Catalog searchParams={searchParams} path="/search" />;
}
