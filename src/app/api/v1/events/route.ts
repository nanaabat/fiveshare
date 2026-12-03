import { schools } from "@/lib/config";
import { apiError, apiJson, apiOptions, bearerUser } from "@/lib/api";
import { listEvents, pageSize } from "@/lib/events";
import { toApiEvent } from "@/lib/serialize";

export function GET(request: Request) {
  const url = new URL(request.url);
  const region = url.searchParams.get("region") || "";
  if (region && region !== "pioneer-valley" && region !== "boston") {
    return apiError("region must be pioneer-valley or boston.", 400, request);
  }
  const school = url.searchParams.get("school") || "";
  if (school && !schools.some((item) => item.id === school)) {
    return apiError("Unknown school.", 400, request);
  }
  const perPage = pageSize(Number(url.searchParams.get("perPage") || url.searchParams.get("per_page") || ""));
  const user = bearerUser(request);
  const result = listEvents(
    {
      region,
      school,
      category: url.searchParams.get("category") || "",
      q: url.searchParams.get("q") || "",
      from: url.searchParams.get("from") || "",
      to: url.searchParams.get("to") || "",
      page: Number(url.searchParams.get("page") || 1) || 1,
      perPage,
    },
    user?.id,
  );
  return apiJson(
    {
      events: result.events.map((event) => toApiEvent(event, Boolean(user))),
      page: result.page,
      perPage,
      total: result.total,
      pages: result.pages,
    },
    200,
    "public, max-age=60",
    request,
  );
}

export function OPTIONS(request: Request) {
  return apiOptions(request);
}
