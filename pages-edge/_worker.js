// five on Cloudflare Pages, advanced mode. Runs only on the paths in _routes.json; every other request is plain static.
// Link previews: crawlers (iMessage, WhatsApp, X, Slack, Discord...) never run JS, so share links must answer with the
// right tags in the HTML. The tags and cards come from the fiveshare-api Worker (it has D1 and the privacy rules);
// this file just routes, so share links live on https://five.omanano.com (the canonical site):
//   /l/<lineId>[?from=handle]  a Line          crawler -> API /l/<id>,  person -> /?line=<id>
//   /@<handle>, /u/<handle>    a profile       crawler -> API /u/<h>,   person -> /?u=<h>
//   /tap/<eventId>             an event        always proxied (the API already serves tags + the redirect)
//   /og/...                    generated cards proxied (edge-cached by the API)
//   /?line= /?u= /?tap= /?event=   older links: crawlers get the same per-item tags, people get the app as before
// Canonical host: the old fiveshare.pages.dev host answers every GET/HEAD with a 301 to the same path + query on five.omanano.com,
// except /data/* and /media/* (read server-to-server by the API Worker and the deploy scripts, and still named by old cached cards).
// Only that exact host redirects; preview hosts (<hash>.fiveshare.pages.dev, nana-preview...) and five.omanano.com never do.
// Gate: REDIRECT_OLD_HOST below, plus an instant kill switch with no deploy: set the Pages env var OLD_HOST_REDIRECT=off.
// Only ship with REDIRECT_OLD_HOST = true once https://five.omanano.com serves with an active certificate (scripts/check-domain-ready.sh).
// No env vars needed; API_ORIGIN can override the API for local tests.
const API = "https://fiveshare-api.aprewaturkson.workers.dev";
const CANON = "https://five.omanano.com", OLD_HOST = "fiveshare.pages.dev";
const REDIRECT_OLD_HOST = true;
const SERVER_PATHS = /^\/(?:data|media)\//;
// Same regex as worker/share-meta.mjs BOT_UA (worker/share-meta.test.mjs keeps them identical).
const BOT_UA = /twitterbot|linkedinbot|facebookexternalhit|facebot|meta-external(agent|fetcher)|^whatsapp\/|slackbot|slack-imgproxy|discordbot|telegrambot|skypeuripreview|applebot|pinterestbot|embedly|iframely|redditbot|googlebot|bingbot|vkshare|\bbot\b|crawler|spider/i;
const ID = /^[A-Za-z0-9_:-]{1,64}$/;
const HANDLE = /^[A-Za-z0-9_.]{1,30}$/;

async function proxy(req, env, path) {
  const base = (env && env.API_ORIGIN) || API;
  const r = await fetch(base + path, { method: req.method === "HEAD" ? "HEAD" : "GET", headers: { "User-Agent": req.headers.get("User-Agent") || "", "Accept": req.headers.get("Accept") || "*/*" }, redirect: "manual" });
  const h = new Headers(r.headers);
  h.delete("Set-Cookie");
  const loc = h.get("Location");
  if (loc && loc.startsWith(base)) h.set("Location", loc.slice(base.length) || "/");
  return new Response(req.method === "HEAD" ? null : r.body, { status: r.status, headers: h });
}
const go = (url, path) => new Response(null, { status: 302, headers: { Location: new URL(path, url).toString(), "Cache-Control": "no-store", "Vary": "User-Agent" } });
const from = (url) => { const f = (url.searchParams.get("from") || "").replace(/^@+/, ""); return HANDLE.test(f) ? f : ""; };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (REDIRECT_OLD_HOST && url.hostname === OLD_HOST && !(env && env.OLD_HOST_REDIRECT === "off") && (req.method === "GET" || req.method === "HEAD") && !SERVER_PATHS.test(url.pathname)) {
      return new Response(null, { status: 301, headers: { Location: CANON + url.pathname + url.search, "Cache-Control": "public, max-age=3600" } });
    }
    const p = url.pathname.replace(/\/+$/, "") || "/";
    const bot = BOT_UA.test(req.headers.get("User-Agent") || "");
    if (req.method !== "GET" && req.method !== "HEAD") return env.ASSETS.fetch(req);
    let m;
    if ((m = /^\/l\/([A-Za-z0-9_-]{1,64})$/.exec(p))) {
      const f = from(url);
      return bot ? proxy(req, env, "/l/" + m[1] + (f ? "?from=" + encodeURIComponent(f) : "")) : go(url, "/?line=" + encodeURIComponent(m[1]) + (f ? "&from=" + encodeURIComponent(f) : ""));
    }
    if ((m = /^\/(?:@|u\/)([A-Za-z0-9_.]{1,30})$/.exec(p))) { const f = from(url), fq = f ? "?from=" + encodeURIComponent(f) : ""; return bot ? proxy(req, env, "/u/" + m[1].toLowerCase() + fq) : go(url, "/?u=" + encodeURIComponent(m[1].toLowerCase()) + (f ? "&from=" + encodeURIComponent(f) : "")); }
    if ((m = /^\/tap\/([A-Za-z0-9_:-]{1,64})$/.exec(p))) return proxy(req, env, "/tap/" + m[1] + url.search);
    if ((m = /^\/og\/(l|u)\/([A-Za-z0-9_.-]{1,64})\.png$/.exec(p))) return proxy(req, env, "/og/" + m[1] + "/" + m[2] + ".png" + url.search);
    if (p === "/" && bot) {
      const q = url.searchParams, f = from(url), fq = f ? "?from=" + encodeURIComponent(f) : "";
      const line = q.get("line"), u = (q.get("u") || "").replace(/^@+/, ""), tap = q.get("tap") || q.get("event");
      if (line && /^[A-Za-z0-9_-]{1,64}$/.test(line)) return proxy(req, env, "/l/" + line + fq);
      if (u && HANDLE.test(u)) return proxy(req, env, "/u/" + u.toLowerCase() + fq);
      if (q.get("place")) return proxy(req, env, "/place" + url.search);
      if (tap && ID.test(tap)) return proxy(req, env, "/tap/" + tap + fq);
      // ?chain= and anything else: the static page and its site card. Chains are private, so nothing about one is shown.
    }
    return env.ASSETS.fetch(req);
  },
};
