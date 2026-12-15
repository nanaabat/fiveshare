// five on Cloudflare Pages, advanced mode. Runs only on the paths in _routes.json; every other request is plain static.
// Link previews: crawlers (iMessage, WhatsApp, X, Slack, Discord...) never run JS, so share links must answer with the
// right tags in the HTML. The tags and cards come from the fiveshare-api Worker (it has D1 and the privacy rules);
// this file just routes, so share links stay on fiveshare.pages.dev:
//   /l/<lineId>[?from=handle]  a Line          crawler -> API /l/<id>,  person -> /?line=<id>
//   /@<handle>, /u/<handle>    a profile       crawler -> API /u/<h>,   person -> /?u=<h>
//   /tap/<eventId>             an event        always proxied (the API already serves tags + the redirect)
//   /og/...                    generated cards proxied (edge-cached by the API)
//   /?line= /?u= /?tap= /?event=   older links: crawlers get the same per-item tags, people get the app as before
// No env vars needed; API_ORIGIN can override the API for local tests.
const API = "https://fiveshare-api.aprewaturkson.workers.dev";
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
    const p = url.pathname.replace(/\/+$/, "") || "/";
    const bot = BOT_UA.test(req.headers.get("User-Agent") || "");
    if (req.method !== "GET" && req.method !== "HEAD") return env.ASSETS.fetch(req);
    let m;
    if ((m = /^\/l\/([A-Za-z0-9_-]{1,64})$/.exec(p))) {
      const f = from(url);
      return bot ? proxy(req, env, "/l/" + m[1] + (f ? "?from=" + encodeURIComponent(f) : "")) : go(url, "/?line=" + encodeURIComponent(m[1]) + (f ? "&from=" + encodeURIComponent(f) : ""));
    }
    if ((m = /^\/(?:@|u\/)([A-Za-z0-9_.]{1,30})$/.exec(p))) return bot ? proxy(req, env, "/u/" + m[1].toLowerCase()) : go(url, "/?u=" + encodeURIComponent(m[1].toLowerCase()));
    if ((m = /^\/tap\/([A-Za-z0-9_:-]{1,64})$/.exec(p))) return proxy(req, env, "/tap/" + m[1] + url.search);
    if ((m = /^\/og\/(l|u)\/([A-Za-z0-9_.-]{1,64})\.png$/.exec(p))) return proxy(req, env, "/og/" + m[1] + "/" + m[2] + ".png" + url.search);
    if (p === "/" && bot) {
      const q = url.searchParams, f = from(url), fq = f ? "?from=" + encodeURIComponent(f) : "";
      const line = q.get("line"), u = (q.get("u") || "").replace(/^@+/, ""), tap = q.get("tap") || q.get("event");
      if (line && /^[A-Za-z0-9_-]{1,64}$/.test(line)) return proxy(req, env, "/l/" + line + fq);
      if (u && HANDLE.test(u)) return proxy(req, env, "/u/" + u.toLowerCase());
      if (tap && ID.test(tap)) return proxy(req, env, "/tap/" + tap + fq);
      // ?chain= and anything else: the static page and its site card. Chains are private, so nothing about one is shown.
    }
    return env.ASSETS.fetch(req);
  },
};
