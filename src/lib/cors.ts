export function corsHeaders(request?: Request): Record<string, string> {
  const allow = process.env.CORS_ORIGINS?.trim() || "*";
  let origin = "*";
  if (allow !== "*") {
    const list = allow.split(",").map((item) => item.trim()).filter(Boolean);
    const requested = request?.headers.get("origin");
    origin = requested && list.includes(requested) ? requested : "null";
  }
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
