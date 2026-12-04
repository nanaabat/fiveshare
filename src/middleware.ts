import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { corsHeaders } from "./lib/cors";
import { rateLimit } from "./lib/rate-limit";

function clientKey(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "local";
}

export function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/api/v1")) {
    const key = clientKey(request);
    const authRoute = path.startsWith("/api/v1/auth");
    const limit = rateLimit(authRoute ? `auth:${key}` : `read:${key}`, authRoute ? 20 : 120, 60_000);
    if (!limit.ok) {
      return NextResponse.json(
        { error: "Too many requests. Wait and try again." },
        { status: 429, headers: { ...corsHeaders(request), "Retry-After": String(limit.retryAfter) } },
      );
    }
    if (request.method === "OPTIONS") {
      return new NextResponse(null, { status: 204, headers: corsHeaders(request) });
    }
    const response = NextResponse.next();
    for (const [name, value] of Object.entries(corsHeaders(request))) response.headers.set(name, value);
    return response;
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", path);
  const token = request.cookies.get("fs_session")?.value;
  const gated = /^\/(saved|account)(\/|$)/.test(path);
  if (gated && !token) {
    const url = request.nextUrl.clone();
    const next = path + request.nextUrl.search;
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", next);
    return NextResponse.redirect(url);
  }
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  const region = request.nextUrl.searchParams.get("region");
  if (region === "pioneer-valley" || region === "boston") {
    response.cookies.set("fs_region", region, { path: "/", maxAge: 60 * 60 * 24 * 180, sameSite: "lax" });
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|collection/).*)"],
};
