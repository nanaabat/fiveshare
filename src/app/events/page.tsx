import { Catalog } from "@/components/Catalog";

export const metadata = { title: "Events" };

export default function EventsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return <Catalog searchParams={searchParams} path="/events" />;
}
