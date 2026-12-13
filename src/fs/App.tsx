"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

/* ------------------------------------------------------------------ types */
type School = { id: string; name: string; short: string; region: "pioneer-valley" | "boston"; town: string; count: number; pool: string[] };
type Ev = {
  id: string; title: string; school: string; start: string; end: string | null; allDay: boolean; when: string;
  location: string | null; category: string | null; description: string; url: string | null; registrationUrl: string | null;
  img: string | null; ownPhoto: boolean;
};
type Feed = { generatedAt: string; schools: School[]; events: Ev[] };
type User = { id: string; email: string; name: string; school: string };
type Attendee = { id: string; name: string; school: string };
type Msg = { id: string; userId: string; name: string; school: string; body: string; createdAt: string };
type Social = { goingCount: number; attendees: Attendee[]; messages: Msg[]; isGoing: boolean };
type Filter = "all" | "valley" | "boston" | string;
type Tab = "home" | "search" | "my" | "account";

const API = (process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/+$/, "");
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
const TZ = "America/New_York";
const TOKEN_KEY = "fs_token";
const SAVED_KEY = "fs_saved";

/* ---------------------------------------------------------------- helpers */
const img = (key: string | null, size: "p" | "h" = "p") => (key ? BASE + "/media/fs/" + size + "/" + key + ".jpg" : "");
const decode = (s: string | null) =>
  (s || "").replace(/&amp;/g, "&").replace(/&#39;|&rsquo;/g, "’").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const fmtTime = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(d).replace(":00", "");
const fmtDay = (d: Date) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "short", month: "short", day: "numeric" }).format(d);
function badge(e: Ev): string {
  const s = new Date(e.start);
  const today = dayKey(new Date());
  const tomorrow = dayKey(new Date(Date.now() + 864e5));
  const k = dayKey(s);
  const day = k === today ? "Today" : k === tomorrow ? "Tomorrow" : fmtDay(s);
  if (e.allDay) return day;
  if (Date.parse(e.start) < Date.now() && e.end && Date.parse(e.end) > Date.now()) return "Happening now";
  return day + " · " + fmtTime(s);
}
function longWhen(e: Ev): string {
  const s = new Date(e.start);
  const date = new Intl.DateTimeFormat("en-US", { timeZone: TZ, weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(s);
  if (e.allDay) {
    if (e.end && dayKey(new Date(e.end)) !== dayKey(s)) return date + " – " + new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "long", day: "numeric" }).format(new Date(e.end)) + " · All day";
    return date + " · All day";
  }
  const end = e.end ? new Date(e.end) : null;
  const sameDay = end && dayKey(end) === dayKey(s);
  return date + " · " + fmtTime(s) + (end ? " – " + (sameDay ? "" : fmtDay(end) + " ") + fmtTime(end) : "") + " ET";
}
function genre(e: Ev): string {
  const c = (decode(e.category) + " " + e.title).toLowerCase();
  if (/athlet|basketball|hockey|soccer|swim|track|volleyball|wrestling|fencing|squash|game|vs\.? |\bvs\b|\bat\b.*(college|university)/.test(c)) return "Sports";
  if (/concert|music|perform|theat|dance|recital|choir|orchestra|symphony|film|screening|comedy|a cappella|jazz|opera/.test(c)) return "Shows & Music";
  if (/exhibit|gallery|museum|art\b|arts/.test(c)) return "Art & Exhibits";
  if (/lecture|seminar|talk|colloquium|conference|panel|symposium|webinar|reading/.test(c)) return "Talks & Ideas";
  if (/social|party|festival|holiday|celebrat|fair|community|cultural|food|study break|trivia|game night|market/.test(c)) return "Social & Community";
  if (/workshop|career|class|training|iap|info session|information session/.test(c)) return "Workshops & IAP";
  return "More Events";
}
const DULL = /deadline|exams?\b|examination|no classes|classes end|reading period|closed|closure|holiday break|registration|application|grades due|last day|add\/drop|office hours|cancel/i;
function score(e: Ev): number {
  let s = 0;
  if (e.ownPhoto) s += 4;
  if (e.description.length > 120) s += 1.5;
  if (!e.allDay) s += 1.5;
  if (e.location) s += 0.5;
  const g = genre(e);
  if (g === "Sports" || g === "Shows & Music" || g === "Social & Community") s += 2;
  if (g === "Art & Exhibits") s += 1;
  if (DULL.test(e.title) || DULL.test(e.category || "")) s -= 8;
  const hours = (Date.parse(e.start) - Date.now()) / 36e5;
  if (hours > -3 && hours < 48) s += 2.5;
  else if (hours < 24 * 7) s += 1.2;
  else if (hours > 24 * 21) s -= 1;
  if (e.allDay && e.end && Date.parse(e.end) - Date.parse(e.start) > 3 * 864e5) s -= 2;
  return s;
}
function diverse(list: Ev[], n: number, perSchool = 2): Ev[] {
  const out: Ev[] = [];
  const seen = new Map<string, number>();
  const titles = new Set<string>();
  for (const e of list) {
    const t = e.title.toLowerCase().slice(0, 40);
    if (titles.has(t)) continue;
    const c = seen.get(e.school) ?? 0;
    if (c >= perSchool) continue;
    seen.set(e.school, c + 1);
    titles.add(t);
    out.push(e);
    if (out.length >= n) break;
  }
  if (out.length < n) for (const e of list) { if (out.length >= n) break; if (!out.includes(e) && !titles.has(e.title.toLowerCase().slice(0, 40))) { out.push(e); titles.add(e.title.toLowerCase().slice(0, 40)); } }
  return out;
}
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";
const HUES: Record<string, string> = { amherst: "#5f3a9b", mtholyoke: "#1f4e8c", smith: "#2c5f9e", umass: "#881c1c", harvard: "#a51c30", mit: "#a31f34", bu: "#cc0000", northeastern: "#c8102e", bc: "#8a100b", other: "#555" };

async function api<T>(path: string, init: RequestInit & { token?: string | null } = {}): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (init.token) headers.Authorization = "Bearer " + init.token;
  const res = await fetch(API + path, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || "Request failed (" + res.status + ")");
  return data as T;
}

/* ------------------------------------------------------------------ icons */
const I = {
  search: <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m20 20-4.8-4.8" /></svg>,
  home: <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M12 3 2.5 10.6V21h7v-6h5v6h7V10.6z" /></svg>,
  my: <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="m9 15 2 2 4-4" strokeLinecap="round" /></svg>,
  user: <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="8.5" r="4" /><path d="M4 21c1.2-4 4.3-6 8-6s6.8 2 8 6" strokeLinecap="round" /></svg>,
  close: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>,
  plus: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>,
  check: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>,
  info: <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" strokeLinecap="round" /></svg>,
  bookmark: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 3.5h12v17l-6-4.2-6 4.2z" strokeLinejoin="round" /></svg>,
  bookmarkOn: <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 3.5h12v17l-6-4.2-6 4.2z" /></svg>,
  share: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8" /><path d="M5 12v7.5h14V12" /></svg>,
  ext: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M7 17 17 7M9 7h8v8" /></svg>,
  pin: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 1 1 13 0c0 5-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></svg>,
  clock: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" strokeLinecap="round" /></svg>,
  tag: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3.5 12.5V4h8.5l8.5 8.5-8 8z" strokeLinejoin="round" /><circle cx="8" cy="8.5" r="1.4" /></svg>,
  send: <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6l.1 6.5L15 12 3.5 13.9z" /></svg>,
  chev: <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="m6 9 6 6 6-6" /></svg>,
};

/* -------------------------------------------------------------- the app */
export default function App() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [err, setErr] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [tab, setTab] = useState<Tab>("home");
  const [open, setOpen] = useState<Ev | null>(null);
  const [overlay, setOverlay] = useState<null | "schools" | "signin">(null);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [going, setGoing] = useState<Set<string>>(new Set());
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState("");
  const [scrolled, setScrolled] = useState(false);
  const afterSignIn = useRef<null | (() => void)>(null);

  useEffect(() => {
    fetch(BASE + "/data/v1/feed.json").then((r) => r.json()).then((f: Feed) => setFeed(f)).catch(() => setErr("Couldn't load events. Pull to refresh."));
    try { setSaved(new Set(JSON.parse(localStorage.getItem(SAVED_KEY) || "[]"))); } catch {}
    const t = localStorage.getItem(TOKEN_KEY);
    if (t && API) {
      setToken(t);
      api<{ user: User; going: string[] }>("/api/auth/me", { token: t })
        .then((d) => { setUser(d.user); setGoing(new Set(d.going)); })
        .catch(() => { localStorage.removeItem(TOKEN_KEY); setToken(null); });
    }
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Deep links: ?e=<id>, ?school=<id>, ?signin=1
  useEffect(() => {
    if (!feed) return;
    const q = new URLSearchParams(window.location.search);
    const s = q.get("school");
    if (s && feed.schools.some((x) => x.id === s)) setFilter(s);
    const e = q.get("e");
    if (e) { const hit = feed.events.find((x) => x.id === e); if (hit) setOpen(hit); }
    if (q.get("signin")) setOverlay("signin");
  }, [feed]);

  useEffect(() => {
    document.body.style.overflow = open || overlay ? "hidden" : "";
  }, [open, overlay]);

  const flash = useCallback((m: string) => { setToast(m); window.setTimeout(() => setToast(""), 2200); }, []);
  const schoolMap = useMemo(() => new Map((feed?.schools ?? []).map((s) => [s.id, s])), [feed]);

  const signedIn = useCallback((t: string, u: User, g: string[] = []) => {
    localStorage.setItem(TOKEN_KEY, t);
    setToken(t); setUser(u); setGoing(new Set(g)); setOverlay(null);
    flash("Welcome, " + u.name.split(" ")[0] + "!");
    const next = afterSignIn.current; afterSignIn.current = null;
    if (next) window.setTimeout(next, 50);
  }, [flash]);
  const signOut = useCallback(async () => {
    if (token) await api("/api/auth/logout", { method: "POST", token }).catch(() => {});
    localStorage.removeItem(TOKEN_KEY); setToken(null); setUser(null); setGoing(new Set()); flash("Signed out");
  }, [token, flash]);
  const requireSignIn = useCallback((then?: () => void) => { afterSignIn.current = then ?? null; setOverlay("signin"); }, []);

  const toggleGoing = useCallback(async (e: Ev): Promise<Social | null> => {
    if (!token) { requireSignIn(() => toggleGoingRef.current?.(e)); return null; }
    const want = !going.has(e.id);
    setGoing((g) => { const n = new Set(g); if (want) n.add(e.id); else n.delete(e.id); return n; });
    try {
      const s = await api<Social>("/api/events/" + e.id + "/rsvp", { method: "POST", token, body: JSON.stringify({ going: want }) });
      flash(want ? "You're going! 🎉" : "Removed from My Events");
      return s;
    } catch (x) {
      setGoing((g) => { const n = new Set(g); if (want) n.delete(e.id); else n.add(e.id); return n; });
      flash((x as Error).message);
      return null;
    }
  }, [token, going, flash, requireSignIn]);
  const toggleGoingRef = useRef(toggleGoing);
  toggleGoingRef.current = toggleGoing;

  const toggleSave = useCallback((e: Ev) => {
    setSaved((s) => {
      const n = new Set(s);
      if (n.has(e.id)) n.delete(e.id); else n.add(e.id);
      localStorage.setItem(SAVED_KEY, JSON.stringify([...n]));
      flash(n.has(e.id) ? "Saved to My Events" : "Removed from saved");
      return n;
    });
  }, [flash]);

  const share = useCallback(async (e: Ev) => {
    const url = window.location.origin + BASE + "/?e=" + e.id;
    try {
      if (navigator.share) await navigator.share({ title: e.title, text: e.title + " — " + badge(e), url });
      else { await navigator.clipboard.writeText(url); flash("Link copied"); }
    } catch {}
  }, [flash]);

  if (!feed) {
    return (
      <div className="app">
        <TopBar scrolled={false} user={null} onSearch={() => {}} onAccount={() => {}} />
        <div className="boot">{err || <div className="spinner" />}</div>
      </div>
    );
  }

  const ctx = { feed, schoolMap, open: setOpen, going, saved };

  return (
    <div className="app">
      <TopBar scrolled={scrolled || tab !== "home"} user={user} onSearch={() => { setTab("search"); window.scrollTo(0, 0); }} onAccount={() => (user ? setTab("account") : setOverlay("signin"))} />
      {tab === "home" && (
        <Home ctx={ctx} filter={filter} setFilter={(f) => { setFilter(f); window.scrollTo({ top: 0, behavior: "smooth" }); }} openSchools={() => setOverlay("schools")} toggleGoing={toggleGoing} />
      )}
      {tab === "search" && <SearchView ctx={ctx} />}
      {tab === "my" && <MyEvents ctx={ctx} user={user} onSignIn={() => setOverlay("signin")} />}
      {tab === "account" && <Account user={user} schoolMap={schoolMap} goingCount={going.size} savedCount={saved.size} onSignIn={() => setOverlay("signin")} onSignOut={signOut} feed={feed} />}

      <nav className="tabs" aria-label="Main">
        {([["home", "Home", I.home], ["search", "Search", I.search], ["my", "My Events", I.my], ["account", "Account", I.user]] as const).map(([id, label, icon]) => (
          <button key={id} className={tab === id ? "on" : ""} onClick={() => { setTab(id); window.scrollTo(0, 0); }} aria-current={tab === id ? "page" : undefined}>
            {id === "account" && user ? <span className="tab-av" style={{ background: HUES[user.school] || "#FE9301" }}>{initials(user.name)}</span> : icon}
            <span>{label}</span>
            {id === "my" && going.size + saved.size > 0 && <i className="dot" />}
          </button>
        ))}
      </nav>

      {open && (
        <Detail key={open.id} ev={open} school={schoolMap.get(open.school)} schools={schoolMap} token={token} user={user} isGoing={going.has(open.id)} isSaved={saved.has(open.id)}
          onClose={() => setOpen(null)} onGoing={toggleGoing} onSave={toggleSave} onShare={share} onSignIn={requireSignIn} />
      )}
      {overlay === "schools" && <SchoolPicker feed={feed} filter={filter} onPick={(f) => { setFilter(f); setTab("home"); setOverlay(null); window.scrollTo(0, 0); }} onClose={() => setOverlay(null)} />}
      {overlay === "signin" && <SignIn schools={feed.schools} onClose={() => { afterSignIn.current = null; setOverlay(null); }} onDone={signedIn} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

type Ctx = { feed: Feed; schoolMap: Map<string, School>; open: (e: Ev) => void; going: Set<string>; saved: Set<string> };

/* ---------------------------------------------------------------- top bar */
function TopBar({ scrolled, user, onSearch, onAccount }: { scrolled: boolean; user: User | null; onSearch: () => void; onAccount: () => void }) {
  return (
    <header className={"top" + (scrolled ? " solid" : "")}>
      <a href={BASE + "/"} className="brand" aria-label="Fiveshare home"><img src={BASE + "/logo.svg"} alt="fiveshare" /></a>
      <div className="top-actions">
        <button className="icon-btn" onClick={onSearch} aria-label="Search">{I.search}</button>
        {user ? (
          <button className="avatar-pill" onClick={onAccount} aria-label="Account"><span className="av" style={{ background: HUES[user.school] || "#FE9301" }}>{initials(user.name)}</span></button>
        ) : (
          <button className="signin-pill" onClick={onAccount}>Sign in</button>
        )}
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------- home */
function Home({ ctx, filter, setFilter, openSchools, toggleGoing }: { ctx: Ctx; filter: Filter; setFilter: (f: Filter) => void; openSchools: () => void; toggleGoing: (e: Ev) => Promise<Social | null> }) {
  const { feed, schoolMap } = ctx;
  const schoolIdsFor = (f: Filter) =>
    f === "all" ? feed.schools.map((s) => s.id) : f === "valley" ? feed.schools.filter((s) => s.region === "pioneer-valley").map((s) => s.id) : f === "boston" ? feed.schools.filter((s) => s.region === "boston").map((s) => s.id) : [f];
  const ids = schoolIdsFor(filter);
  const pool = useMemo(() => feed.events.filter((e) => ids.includes(e.school)), [feed, filter]); // eslint-disable-line react-hooks/exhaustive-deps
  const ranked = useMemo(() => [...pool].sort((a, b) => score(b) - score(a)), [pool]);
  const hero = ranked.find((e) => e.ownPhoto && !DULL.test(e.title)) ?? ranked[0];
  const weekEnd = Date.now() + 7 * 864e5;
  const thisWeek = ranked.filter((e) => Date.parse(e.start) < weekEnd && e !== hero);
  const trending = diverse(thisWeek, 16, ids.length > 1 ? 3 : 99);
  const top10 = diverse(ranked.filter((e) => e !== hero && !DULL.test(e.title)), 10, ids.length > 1 ? 2 : 99);
  const single = ids.length === 1 ? schoolMap.get(ids[0]) : null;

  const genreRows = useMemo(() => {
    const m = new Map<string, Ev[]>();
    for (const e of pool) { const g = genre(e); if (!m.has(g)) m.set(g, []); m.get(g)!.push(e); }
    return [...m.entries()].filter(([g, l]) => l.length >= 3 && g !== "More Events").sort((a, b) => b[1].length - a[1].length);
  }, [pool]);

  const valley = feed.schools.filter((s) => s.region === "pioneer-valley");
  const boston = feed.schools.filter((s) => s.region === "boston");
  const orderedSchools = filter === "valley" ? valley : filter === "boston" ? boston : [...feed.schools].sort((a, b) => b.count - a.count);

  return (
    <main className="home">
      <div className="pills" role="tablist" aria-label="Filter">
        {filter !== "all" && <button className="pill x" onClick={() => setFilter("all")} aria-label="Clear filter">{I.close}</button>}
        <button className={"pill" + (filter === "all" ? " on" : "")} onClick={() => setFilter("all")}>All</button>
        <button className={"pill" + (filter === "valley" ? " on" : "")} onClick={() => setFilter("valley")}>Five Colleges</button>
        <button className={"pill" + (filter === "boston" ? " on" : "")} onClick={() => setFilter("boston")}>Boston</button>
        <button className={"pill" + (single ? " on" : "")} onClick={openSchools}>{single ? single.short : "Schools"} {I.chev}</button>
      </div>
      <div className="school-strip" aria-label="Schools">
        {[...feed.schools].sort((a, b) => b.count - a.count).map((s) => (
          <button key={s.id} className={"spill" + (filter === s.id ? " on" : "")} onClick={() => setFilter(filter === s.id ? "all" : s.id)}>
            <i style={{ background: HUES[s.id] }} />{s.short}<b>{s.count}</b>
          </button>
        ))}
      </div>

      {hero ? <Hero ev={hero} school={schoolMap.get(hero.school)} isGoing={ctx.going.has(hero.id)} onOpen={() => ctx.open(hero)} onGoing={() => toggleGoing(hero)} /> : <p className="empty">No upcoming events here yet.</p>}

      {trending.length > 0 && <Row title={single ? "This Week at " + single.short : "Trending Today & This Week"} events={trending} ctx={ctx} />}
      {top10.length >= 3 && <Top10 title={single ? "Top 10 at " + single.short : filter === "boston" ? "Top 10 in Boston Today" : filter === "valley" ? "Top 10 in the Five Colleges" : "Top 10 Near You"} events={top10} ctx={ctx} />}

      {!single && orderedSchools.map((s) => {
        const list = diverse(feed.events.filter((e) => e.school === s.id).sort((a, b) => score(b) - score(a)), 20, 99)
          .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
        return list.length ? <Row key={s.id} title={s.name} sub={s.count + " events"} events={list} ctx={ctx} onMore={() => setFilter(s.id)} /> : null;
      })}
      {genreRows.map(([g, l]) => (
        <Row key={g} title={single ? g + " at " + single.short : g} events={diverse(l.sort((a, b) => score(b) - score(a)), 20, single ? 99 : 4)} ctx={ctx} />
      ))}
      {single && (
        <Row title={"Everything at " + single.short} sub={single.count + " events"} events={pool.slice(0, 60)} ctx={ctx} />
      )}
      <footer className="foot">
        <img src={BASE + "/logo.svg"} alt="fiveshare" />
        <p>Verified events from each school’s official public calendar. Updated {new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(feed.generatedAt))} ET.</p>
      </footer>
    </main>
  );
}

function useAmbient(src: string): string {
  const [c, setC] = useState("rgba(254,147,1,.35)");
  useEffect(() => {
    if (!src) return;
    const im = new Image();
    im.onload = () => {
      try {
        const cv = document.createElement("canvas"); cv.width = 12; cv.height = 16;
        const g = cv.getContext("2d"); if (!g) return;
        g.drawImage(im, 0, 0, 12, 16);
        const d = g.getImageData(0, 0, 12, 16).data;
        let r = 0, gg = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) { const s = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); const w = 1 + s / 40; r += d[i] * w; gg += d[i + 1] * w; b += d[i + 2] * w; n += w; }
        setC("rgba(" + Math.round(r / n) + "," + Math.round(gg / n) + "," + Math.round(b / n) + ",.75)");
      } catch {}
    };
    im.src = src;
  }, [src]);
  return c;
}

function Hero({ ev, school, isGoing, onOpen, onGoing }: { ev: Ev; school?: School; isGoing: boolean; onOpen: () => void; onGoing: () => void }) {
  const src = img(ev.img, "h");
  const glow = useAmbient(src);
  return (
    <section className="hero-wrap" style={{ ["--glow" as string]: glow }}>
      <div className="hero-glow" />
      <article className="hero" onClick={onOpen}>
        {src ? <img src={src} alt="" className="hero-img" /> : <div className="hero-img ph" />}
        <div className="hero-scrim" />
        <div className="hero-body">
          <div className="hero-tags"><span className="stag" style={{ background: HUES[ev.school] }}>{school?.short}</span><span className="dtag">{badge(ev)}</span></div>
          <h1>{ev.title}</h1>
          <p className="hero-genre">{[genre(ev), ev.location ? decode(ev.location).split(",")[0] : school?.town].filter(Boolean).join(" • ")}</p>
          <div className="hero-btns" onClick={(e) => e.stopPropagation()}>
            <button className="btn-primary" onClick={onOpen}>{I.info} Details</button>
            <button className={"btn-dark" + (isGoing ? " on" : "")} onClick={onGoing}>{isGoing ? I.check : I.plus} {isGoing ? "Going" : "Going"}</button>
          </div>
        </div>
      </article>
    </section>
  );
}

function Poster({ ev, school, onOpen, going, rank }: { ev: Ev; school?: School; onOpen: () => void; going?: boolean; rank?: number }) {
  return (
    <button className={"poster" + (rank ? " ranked" : "")} onClick={onOpen} aria-label={ev.title}>
      {rank ? <span className="rank" aria-hidden>{rank}</span> : null}
      <span className="poster-card">
        {ev.img ? <img src={img(ev.img)} alt="" loading="lazy" decoding="async" /> : <span className="ph" />}
        <span className="p-scrim" />
        <span className="p-school" style={{ background: HUES[ev.school] }}>{school?.short}</span>
        {going && <span className="p-going">{I.check}</span>}
        <span className="p-text"><span className="p-date">{badge(ev)}</span><span className="p-title">{ev.title}</span></span>
      </span>
    </button>
  );
}

function Row({ title, sub, events, ctx, onMore }: { title: string; sub?: string; events: Ev[]; ctx: Ctx; onMore?: () => void }) {
  return (
    <section className="row">
      <div className="row-head">
        <h2>{title}</h2>
        {onMore ? <button className="more" onClick={onMore}>{sub ? sub + " ›" : "See all ›"}</button> : sub ? <span className="more">{sub}</span> : null}
      </div>
      <div className="rail">
        {events.map((e) => <Poster key={e.id} ev={e} school={ctx.schoolMap.get(e.school)} going={ctx.going.has(e.id)} onOpen={() => ctx.open(e)} />)}
      </div>
    </section>
  );
}

function Top10({ title, events, ctx }: { title: string; events: Ev[]; ctx: Ctx }) {
  return (
    <section className="row top10">
      <div className="row-head"><h2><span className="t10">TOP<br />10</span>{title}</h2></div>
      <div className="rail">
        {events.map((e, i) => <Poster key={e.id} ev={e} rank={i + 1} school={ctx.schoolMap.get(e.school)} going={ctx.going.has(e.id)} onOpen={() => ctx.open(e)} />)}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------- school picker */
function SchoolPicker({ feed, filter, onPick, onClose }: { feed: Feed; filter: Filter; onPick: (f: Filter) => void; onClose: () => void }) {
  const groups: [string, School[]][] = [["Five Colleges · Pioneer Valley", feed.schools.filter((s) => s.region === "pioneer-valley")], ["Boston", feed.schools.filter((s) => s.region === "boston")]];
  return (
    <div className="picker" role="dialog" aria-modal="true" aria-label="Choose a school">
      <div className="picker-list">
        <button className={"pick" + (filter === "all" ? " on" : "")} onClick={() => onPick("all")}>All Schools <small>{feed.events.length}</small></button>
        {groups.map(([g, list]) => (
          <div key={g} className="pick-group">
            <p>{g}</p>
            {list.map((s) => <button key={s.id} className={"pick" + (filter === s.id ? " on" : "")} onClick={() => onPick(s.id)}>{s.name} <small>{s.count} events</small></button>)}
          </div>
        ))}
      </div>
      <button className="picker-close" onClick={onClose} aria-label="Close">{I.close}</button>
    </div>
  );
}

/* ------------------------------------------------------------ detail sheet */
function Detail({ ev, school, schools, token, user, isGoing, isSaved, onClose, onGoing, onSave, onShare, onSignIn }: {
  ev: Ev; school?: School; schools: Map<string, School>; token: string | null; user: User | null; isGoing: boolean; isSaved: boolean; onClose: () => void;
  onGoing: (e: Ev) => Promise<Social | null>; onSave: (e: Ev) => void; onShare: (e: Ev) => void; onSignIn: (then?: () => void) => void;
}) {
  const [social, setSocial] = useState<Social | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [more, setMore] = useState(false);
  const chatEnd = useRef<HTMLDivElement>(null);
  const load = useCallback(() => {
    if (!API) return;
    api<Social>("/api/events/" + ev.id + "/social", { token }).then(setSocial).catch(() => {});
  }, [ev.id, token]);
  useEffect(() => { load(); const t = window.setInterval(load, 5000); return () => window.clearInterval(t); }, [load]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  useEffect(() => { load(); }, [isGoing]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = social?.goingCount ?? 0;
  const official = ev.url || ev.registrationUrl;
  const send = async () => {
    const body = draft.trim();
    if (!body) return;
    if (!token) { onSignIn(); return; }
    setSending(true);
    try {
      const r = await api<{ message: Msg }>("/api/events/" + ev.id + "/messages", { method: "POST", token, body: JSON.stringify({ body }) });
      setDraft("");
      setSocial((s) => (s ? { ...s, messages: [...s.messages, r.message] } : s));
      window.setTimeout(() => chatEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 30);
    } catch (x) { alert((x as Error).message); }
    setSending(false);
  };
  const desc = ev.description || "No description was posted for this event. Open the official event page for details.";
  const names = (social?.attendees ?? []).slice(0, 3).map((a) => a.name.split(" ")[0] + " (" + (schools.get(a.school)?.short ?? "Guest") + ")");
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={ev.title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-hero">
          {ev.img ? <img src={img(ev.img, "h")} alt="" /> : <div className="ph" />}
          <div className="sheet-hero-scrim" />
          <button className="sheet-x" onClick={onClose} aria-label="Close">{I.close}</button>
          <span className="sheet-school" style={{ background: HUES[ev.school] }}>{school?.name}</span>
        </div>
        <div className="sheet-body">
          <h2 className="sheet-title">{ev.title}</h2>
          <div className="meta">
            <p>{I.clock}<span>{longWhen(ev)}</span></p>
            <p>{I.pin}<span>{ev.location ? decode(ev.location) : school?.town + " · see official page for venue"}</span></p>
            <p>{I.tag}<span>{decode(ev.category) || genre(ev)}</span></p>
          </div>
          {official && (
            <a className="btn-official" href={official} target="_blank" rel="noopener noreferrer">Open Official Event {I.ext}</a>
          )}
          <div className="actions">
            <button className={isGoing ? "on" : ""} onClick={() => onGoing(ev)}>{isGoing ? I.check : I.plus}<span>{isGoing ? "Going" : "I’m Going"}</span><small>{count} going</small></button>
            <button className={isSaved ? "on" : ""} onClick={() => onSave(ev)}>{isSaved ? I.bookmarkOn : I.bookmark}<span>{isSaved ? "Saved" : "Save"}</span></button>
            <button onClick={() => onShare(ev)}>{I.share}<span>Share</span></button>
          </div>
          <p className={"desc" + (more || desc.length < 260 ? "" : " clamp")}>{decode(desc)}</p>
          {desc.length >= 260 && <button className="link" onClick={() => setMore(!more)}>{more ? "Show less" : "Read more"}</button>}

          <section className="social">
            <h3>Who’s Going</h3>
            <div className="going-row">
              <div className="faces">
                {(social?.attendees ?? []).slice(0, 6).map((a) => <span key={a.id} className="face" style={{ background: HUES[a.school] || "#555" }} title={a.name}>{initials(a.name)}</span>)}
                {count > 6 && <span className="face more">+{count - 6}</span>}
                {count === 0 && <span className="face empty">{I.user}</span>}
              </div>
              <p>{count === 0 ? "Be the first to say you’re going." : count + (count === 1 ? " person" : " people") + " going: " + names.join(", ") + (count > 3 ? " and " + (count - 3) + " more" : "")}</p>
            </div>

            <h3>Event Chat <small>{social ? social.messages.length : 0}</small></h3>
            <div className="chat">
              {social && social.messages.length === 0 && <p className="chat-empty">No messages yet. Ask who’s heading over, share a ride, or say hi.</p>}
              {!social && <p className="chat-empty">Loading chat…</p>}
              {social?.messages.map((m) => (
                <div key={m.id} className={"msg" + (user && m.userId === user.id ? " me" : "")}>
                  <span className="face sm" style={{ background: HUES[m.school] || "#555" }}>{initials(m.name)}</span>
                  <div><b>{m.name}</b> <time>{schools.get(m.school)?.short ?? "Guest"} · {fmtTime(new Date(m.createdAt))}</time><p>{m.body}</p></div>
                </div>
              ))}
              <div ref={chatEnd} />
            </div>
            {user ? (
              <form className="composer" onSubmit={(e) => { e.preventDefault(); send(); }}>
                <input value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 500))} placeholder={"Message as " + user.name.split(" ")[0] + "…"} maxLength={500} aria-label="Message" />
                <button disabled={sending || !draft.trim()} aria-label="Send">{I.send}</button>
              </form>
            ) : (
              <button className="btn-signin-chat" onClick={() => onSignIn()}>Sign in to join the chat &amp; RSVP</button>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- sign in */
function SignIn({ schools, onClose, onDone }: { schools: School[]; onClose: () => void; onDone: (t: string, u: User, g?: string[]) => void }) {
  const [mode, setMode] = useState<"in" | "up">("up");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [school, setSchool] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      if (mode === "up") {
        const r = await api<{ token: string; user: User }>("/api/auth/signup", { method: "POST", body: JSON.stringify({ email, password, name, school }) });
        onDone(r.token, r.user, []);
      } else {
        const r = await api<{ token: string; user: User }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
        const me = await api<{ user: User; going: string[] }>("/api/auth/me", { token: r.token }).catch(() => ({ user: r.user, going: [] as string[] }));
        onDone(r.token, me.user, me.going);
      }
    } catch (x) { setError((x as Error).message); }
    setBusy(false);
  };
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet signin" role="dialog" aria-modal="true" aria-label="Sign in" onClick={(e) => e.stopPropagation()}>
        <button className="sheet-x flat" onClick={onClose} aria-label="Close">{I.close}</button>
        <img src={BASE + "/logo.svg"} alt="fiveshare" className="signin-logo" />
        <h2>{mode === "up" ? "Join Fiveshare" : "Welcome back"}</h2>
        <p className="signin-sub">See who’s going, RSVP, and chat with students heading to the same events across all 9 campuses.</p>
        <div className="seg">
          <button className={mode === "up" ? "on" : ""} onClick={() => setMode("up")} type="button">Create account</button>
          <button className={mode === "in" ? "on" : ""} onClick={() => setMode("in")} type="button">Sign in</button>
        </div>
        <form onSubmit={submit} className="form">
          {mode === "up" && <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" maxLength={60} aria-label="Name" />}
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" autoComplete="email" aria-label="Email" />
          <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "up" ? "Password (8+ characters)" : "Password"} minLength={mode === "up" ? 8 : 1} autoComplete={mode === "up" ? "new-password" : "current-password"} aria-label="Password" />
          {mode === "up" && (
            <select required value={school} onChange={(e) => setSchool(e.target.value)} aria-label="School">
              <option value="" disabled>Your school</option>
              {schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              <option value="other">Other / Visitor</option>
            </select>
          )}
          {error && <p className="form-err" role="alert">{error}</p>}
          <button className="btn-primary big" disabled={busy}>{busy ? "One sec…" : mode === "up" ? "Create account" : "Sign in"}</button>
        </form>
        <p className="fine">Passwords are hashed with PBKDF2-SHA256. We only show your first name and school to people at the same event.</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ search tab */
function Grid({ events, ctx }: { events: Ev[]; ctx: Ctx }) {
  return <div className="grid">{events.map((e) => <Poster key={e.id} ev={e} school={ctx.schoolMap.get(e.school)} going={ctx.going.has(e.id)} onOpen={() => ctx.open(e)} />)}</div>;
}
function SearchView({ ctx }: { ctx: Ctx }) {
  const [q, setQ] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const res = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [...ctx.feed.events].sort((a, b) => score(b) - score(a)).slice(0, 30);
    const words = t.split(/\s+/);
    return ctx.feed.events.filter((e) => {
      const hay = (e.title + " " + (e.location || "") + " " + (e.category || "") + " " + ctx.schoolMap.get(e.school)?.name + " " + ctx.schoolMap.get(e.school)?.short + " " + genre(e) + " " + e.description.slice(0, 400)).toLowerCase();
      return words.every((w) => hay.includes(w));
    }).slice(0, 120);
  }, [q, ctx]);
  return (
    <main className="page">
      <div className="searchbox">{I.search}<input ref={ref} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events, schools, venues" aria-label="Search" />{q && <button onClick={() => setQ("")} aria-label="Clear">{I.close}</button>}</div>
      <h2 className="page-h">{q ? res.length + " results" : "Top Searches"}</h2>
      <Grid events={res} ctx={ctx} />
    </main>
  );
}

function MyEvents({ ctx, user, onSignIn }: { ctx: Ctx; user: User | null; onSignIn: () => void }) {
  const going = ctx.feed.events.filter((e) => ctx.going.has(e.id));
  const saved = ctx.feed.events.filter((e) => ctx.saved.has(e.id) && !ctx.going.has(e.id));
  return (
    <main className="page">
      <h1 className="page-title">My Events</h1>
      {!user && <div className="cta"><p>Sign in to RSVP, see who else is going, and chat before the event.</p><button className="btn-primary" onClick={onSignIn}>Sign in</button></div>}
      <h2 className="page-h">Going <small>{going.length}</small></h2>
      {going.length ? <Grid events={going} ctx={ctx} /> : <p className="empty">Tap “I’m Going” on any event and it lands here.</p>}
      <h2 className="page-h">Saved <small>{saved.length}</small></h2>
      {saved.length ? <Grid events={saved} ctx={ctx} /> : <p className="empty">Tap Save on an event to keep it for later.</p>}
    </main>
  );
}

function Account({ user, schoolMap, goingCount, savedCount, onSignIn, onSignOut, feed }: { user: User | null; schoolMap: Map<string, School>; goingCount: number; savedCount: number; onSignIn: () => void; onSignOut: () => void; feed: Feed }) {
  return (
    <main className="page">
      <h1 className="page-title">Account</h1>
      {user ? (
        <div className="profile">
          <span className="av big" style={{ background: HUES[user.school] || "#FE9301" }}>{initials(user.name)}</span>
          <div><h2>{user.name}</h2><p>{schoolMap.get(user.school)?.name ?? "Visitor"} · {user.email}</p></div>
        </div>
      ) : (
        <div className="cta"><p>One account for every campus: RSVP and chat with people going to the same events.</p><button className="btn-primary" onClick={onSignIn}>Sign in or create account</button></div>
      )}
      {user && <div className="stats"><div><b>{goingCount}</b><span>Going</span></div><div><b>{savedCount}</b><span>Saved</span></div><div><b>{feed.events.length}</b><span>Events live</span></div></div>}
      <h2 className="page-h">Schools on Fiveshare</h2>
      <ul className="school-list">{feed.schools.map((s) => <li key={s.id}><i style={{ background: HUES[s.id] }} />{s.name}<small>{s.count} upcoming</small></li>)}</ul>
      {user && <button className="btn-out" onClick={onSignOut}>Sign out</button>}
    </main>
  );
}
