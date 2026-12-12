import { getCurrentUser } from "@/lib/auth";
import { renderHome } from "@/components/HomeView";

export const dynamic = process.env.STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";

export default async function BostonPage() {
  if (process.env.STATIC_EXPORT === "1") return renderHome("boston", null);
  const user = await getCurrentUser();
  return renderHome("boston", user);
}
