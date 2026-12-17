"use client";
// Pine crews + community pines: MOCKUP ONLY, shown with ?pinepreview=1 (&screen=home|crew|community|profile|again).
// Styled to match the current simple Rooms list (big title, small section labels, white rounded rows, grey # tiles).
// People, crews, communities and messages are sample data; events and photos are real five feed data.
import { useEffect, useState, type ReactNode } from "react";
import { FiveBar } from "./five-bar";
import { ShareIconButton } from "./share-sheet";
import { FloatDock, PhoneTabs, Ico } from "./nana-ui";
import { defAv } from "./avatar";
import "../app/pine-crews.css";

type Ev = { id: string; title: string; start: string; school: string; location?: string | null; img?: string | null; imageUrl?: string | null };
const SCREENS = ["home", "crew", "community", "profile", "again", "feed"] as const;
type Screen = (typeof SCREENS)[number];

const img = (e?: Ev) => (e ? e.imageUrl || (e.img ? "/media/fs/p/" + e.img + ".jpg" : "") : "");
const dec = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;/g, "'");
const TZ = "America/New_York";
const when = (iso: string) => { const d = new Date(iso); const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: TZ, ...o }).format(d); return f({ weekday: "short", month: "short", day: "numeric" }) + " · " + f({ hour: "numeric", minute: "2-digit" }).replace(":00", ""); };
const venue = (e?: Ev) => (e?.location || "").replace(/<br\s*\/?>/gi, ", ").replace(/<[^>]+>/g, "").split("·")[0].split(",")[0].trim();

const IDS = {
  idm: "nyu-fabc684abb35aa",
  harvard: "harvard-7538f02a58d783",
  tango: "mit-b3cf3f46b1eff3",
  nutcracker: "nyu-940a9af2700950",
  columbia: "columbia-6d048712300770",
};

const Faces = ({ n, more }: { n: number; more?: number }) => (
  <span className="pc-faces" aria-hidden>{Array.from({ length: n }).map((_, i) => <img key={i} src={defAv()} alt="" />)}{more ? <i>+{more}</i> : null}</span>
);
const Tile = ({ e, glyph = "#" }: { e?: Ev; glyph?: string }) => (img(e) ? <img className="pc-tile" src={img(e)} alt="" /> : <span className="room-ic pc-glyph">{glyph}</span>);

function Row({ tile, title, sub, right, local, faces, more }: { tile: ReactNode; title: string; sub: ReactNode; right?: ReactNode; local?: boolean; faces?: number; more?: number }) {
  return (
    <button className={"room-card pc-row" + (local ? " local" : "")}>
      {tile}
      <span><b>{title}</b><small>{sub}</small></span>
      {faces ? <Faces n={faces} more={more} /> : null}
      {right ?? <i>›</i>}
    </button>
  );
}

function Dock({ pill = "Add a friend" }: { pill?: string }) {
  const items = [{ id: "groups", label: "Groups", icon: Ico.people }, { id: "friends", label: "Friends", icon: Ico.user }, { id: "followers", label: "Followers", icon: Ico.heart(false) }, { id: "find", label: "Find", icon: Ico.search }];
  return (
    <>
      <FloatDock items={items} active="groups" onSelect={() => {}} pill={pill} onPill={() => {}} ariaLabel="Pine navigation" />
      <PhoneTabs active="pine" onSelect={() => {}} />
    </>
  );
}

function BackBar({ title }: { title: string }) {
  return <FiveBar left={<button className="link pc-back">‹ Back</button>} center={<h1 className="fs-bar__title">{title}</h1>} right={<ShareIconButton label="Share" onClick={() => {}} />} />;
}

/* ---------------------------------------------------------------- 1. Pine home */
function Home({ ev }: { ev: Record<string, Ev | undefined> }) {
  return (
    <div className="app pc-app">
      <section className="five-pine ii1-line-surface">
        <FiveBar center={<h1 className="fs-bar__title">Groups</h1>} right={<ShareIconButton label="Share Pine" onClick={() => {}} />} />
        <main className="page">
          <header className="page-hd"><h1 className="page-title">Pines</h1><p className="page-sub">Small crews for events, and communities run by people and brands.</p></header>
          <div className="rooms">
            <p className="region-h">Your pines</p>
            <Row local tile={<Tile e={ev.idm} />} title="IDM Showcase crew" sub="Crew · 3 of 4 · Tonight 5 PM" faces={3} />
            <Row local tile={<span className="room-ic pc-glyph">G</span>} title="Groupchat" sub="Community · 1,248 members" />

            <p className="region-h">Crews for events near you · Going solo? Join a crew</p>
            <Row tile={<Tile e={ev.harvard} />} title={dec(ev.harvard?.title ?? "Harvard vs. Northern Kentucky")} sub={<><b className="pc-spots">2 of 4 spots left</b> · Sun, Dec 20 · 4 PM</>} faces={2} />
            <Row tile={<Tile e={ev.tango} />} title="Tango Night @ Lou's" sub={<><b className="pc-spots">5 of 8 spots left</b> · Wed, Dec 16 · 7 PM</>} faces={3} />
            <Row tile={<Tile e={ev.nutcracker} />} title="The Nutcracker Suite: Dorrance Dance" sub={<><b className="pc-spots">9 of 12 spots left</b> · Wed, Dec 23 · 2 PM</>} faces={3} />

            <p className="region-h">Community pines</p>
            <Row tile={<span className="room-ic pc-glyph">G</span>} title="Groupchat" sub="Creator community · 1,248 members · Ask to join" />
            <Row tile={<span className="room-ic pc-glyph">C</span>} title="Cambridge Run Club" sub="Community · 386 members · Open" faces={3} />
            <Row tile={<span className="room-ic pc-glyph">F</span>} title="Film on five" sub="Community · 2,910 members · Ask to join" />

          </div>
        </main>
        <Dock />
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- chat, quiet list style */
type Msg = { name: string; handle: string; text: string; time: string; tag?: string };
function Lines({ msgs, placeholder }: { msgs: Msg[]; placeholder: string }) {
  return (
    <>
      <div className="pc-lines">
        {msgs.map((m, i) => (
          <div key={i} className="pc-line">
            <img src={defAv()} alt="" />
            <div>
              <p className="pc-line-hd"><b>{m.name}</b><small>@{m.handle}</small>{m.tag && <em>{m.tag}</em>}<time>{m.time}</time></p>
              <p className="pc-line-tx">{m.text}</p>
            </div>
          </div>
        ))}
      </div>
      <form className="pc-compose" onSubmit={(e) => e.preventDefault()}>
        <input placeholder={placeholder} aria-label={placeholder} />
        <button className="pc-send" aria-label="Send">↑</button>
      </form>
    </>
  );
}

/* ---------------------------------------------------------------- 2. Event crew */
function Crew({ ev }: { ev: Record<string, Ev | undefined> }) {
  const e = ev.harvard;
  const seats = [
    { name: "Maya", role: "Creator" }, { name: "Leo", role: "" }, { name: "", role: "Open" }, { name: "", role: "Open" },
  ];
  return (
    <div className="app pc-app">
      <section className="five-pine ii1-line-surface pc-detail">
        <BackBar title="Crew" />
        <main className="page">
          <div className="rooms">
            <button className="room-card pc-row pc-event">
              <Tile e={e} />
              <span><b>{dec(e?.title ?? "Harvard vs. Northern Kentucky (Men's Basketball)")}</b><small>{e ? when(e.start) : "Sun, Dec 20 · 4 PM"} · {venue(e) || "Lavietes Pavilion"}</small></span>
              <i>›</i>
            </button>
            <p className="pc-pinnote">Pinned to this event · crew chat closes a day after</p>

            <header className="pc-hd">
              <h1 className="page-title">Going solo? Join a crew</h1>
              <p className="page-sub">Lavietes crew · Ask to join · 4 spots · 2 of 4 spots left</p>
            </header>

            <p className="region-h">Crew · 2 of 4</p>
            <div className="pc-card pc-seats">
              {seats.map((s, i) => (
                <div key={i} className={"pc-seat" + (s.name ? "" : " open")}>
                  {s.name ? <img src={defAv()} alt="" /> : <span className="pc-open">+</span>}
                  <b>{s.name || "Open spot"}</b>
                  <small>{s.role || (s.name ? "Member" : "Ask to join")}</small>
                </div>
              ))}
            </div>
            <div className="pc-cta">
              <button className="pc-btn dark">Ask to join</button>
              <p>Maya approves who joins. Private to the crew.</p>
            </div>

            <p className="region-h">Crew chat</p>
            <div className="pc-card">
              <Lines placeholder="Drop a Line in the crew" msgs={[
                { name: "Maya Chen", handle: "maya", text: "Got 2 extra seats together, section 12. Who's in?", time: "2:14 PM", tag: "Creator" },
                { name: "Leo Park", handle: "leo", text: "Me! Meeting at the gates at 3:30?", time: "2:20 PM" },
                { name: "Maya Chen", handle: "maya", text: "Yes. I'll bring the signs 🏀", time: "2:22 PM", tag: "Creator" },
              ]} />
            </div>
          </div>
        </main>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- 3. Community pine */
const PERKS = [
  ["Exclusive opportunities", "First look at collabs, castings and invites"],
  ["Early bird discounts", "Member prices before tickets go public"],
  ["Social moves", "Meetups, nights out and pop-ups"],
  ["Networking", "Find people in music, film and fashion"],
  ["Community chat", "Talk with everyone in the pine"],
];
function Community(_props: { ev: Record<string, Ev | undefined> }) {
  return (
    <div className="app pc-app">
      <section className="five-pine ii1-line-surface pc-detail">
        <BackBar title="Community pine" />
        <main className="page">
          <div className="rooms">
            <header className="pc-hd pc-comm-hd">
              <span className="room-ic pc-glyph pc-big">G</span>
              <h1 className="page-title">Groupchat</h1>
              <button className="pc-creator"><img src={defAv()} alt="" /><span>Run by <b>Groupchat</b> <small>@groupchat</small></span><i>›</i></button>
              <p className="page-sub">We've outgrown the IG chat. Come hang where the plans actually happen.</p>
            </header>

            <div className="pc-card pc-meta">
              <div><b>1,248</b><small>Members</small></div>
              <div><b>Ask to join</b><small>Creator approves</small></div>
              <div><b>No limit</b><small>Community</small></div>
            </div>
            <div className="pc-cta"><button className="pc-btn dark">Ask to join</button></div>

            <p className="region-h">Perks</p>
            <div className="pc-card pc-perks">
              {PERKS.map(([t, s]) => <div key={t} className="pc-perk"><span className="pc-check">✓</span><span><b>{t}</b><small>{s}</small></span></div>)}
            </div>

            <p className="region-h">Recent lines</p>
            <div className="pc-card">
              <Lines placeholder="Drop a Line in Groupchat" msgs={[
                { name: "Groupchat", handle: "groupchat", text: "Early bird codes for Friday's launch party drop here at 6 PM 🎟️", time: "11:02 AM", tag: "Creator" },
                { name: "Amara Osei", handle: "amara", text: "Anyone going to the networking night in Brooklyn?", time: "11:40 AM" },
                { name: "Theo Park", handle: "theo", text: "Me, bringing two friends from the design meetup.", time: "12:05 PM" },
              ]} />
            </div>
          </div>
        </main>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- 4. Profile with Pines */
function Profile({ ev }: { ev: Record<string, Ev | undefined> }) {
  return (
    <div className="app pc-app">
      <section className="five-pine ii1-line-surface pc-detail">
        <BackBar title="@maya" />
        <section className="ig">
          <div className="ig-head">
            <img className="face ig-av has-img" src={defAv()} alt="" />
            <div className="ig-stats pc-stats4">
              <button><b>2</b><span>Hosted</span></button>
              <button><b>6</b><span>Going</span></button>
              <button><b>18</b><span>Lines</span></button>
              <button><b>3</b><span>Pines</span></button>
            </div>
          </div>
          <div className="ig-id">
            <h2>Maya Chen</h2>
            <span className="ig-handle">@maya</span>
            <p className="ig-bio ig-bio-text">Harvard · always down for a game or a show</p>
            <p className="ig-bio mute">Harvard University · Cambridge</p>
          </div>
          <div className="ig-actions">
            <button className="ig-btn primary">Follow</button>
            <button className="ig-btn">Share profile</button>
          </div>

          <div className="rooms pc-prof-pines">
            <p className="region-h">Pines</p>
            <Row local tile={<span className="room-ic pc-glyph">M</span>} title="Maya's Groupchat" sub="Community · 1,248 members · Runs it" />
            <Row tile={<Tile e={ev.harvard} />} title="Lavietes crew" sub="Crew · Harvard vs. Northern Kentucky · 2 of 4 spots left" faces={2} />
            <Row tile={<Tile e={ev.tango} />} title="Tango Night crew" sub="Crew · Member · 8 spots" faces={3} />
          </div>

          <div className="ig-tabs" role="tablist">
            <button role="tab" aria-selected className="on"><span>Posts</span></button>
            <button role="tab"><span>Events</span></button>
            <button role="tab"><span>Lines</span></button>
          </div>
          <div className="ig-grid pc-grid">
            {[ev.idm, ev.nutcracker, ev.columbia].map((e, i) => <button key={i}>{img(e) && <img src={img(e)} alt="" />}</button>)}
          </div>
        </section>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- 5. Same people again? */
function Again({ ev }: { ev: Record<string, Ev | undefined> }) {
  const e = ev.tango;
  return (
    <div className="app pc-app">
      <section className="five-pine ii1-line-surface">
        <FiveBar center={<h1 className="fs-bar__title">Groups</h1>} right={<ShareIconButton label="Share Pine" onClick={() => {}} />} />
        <main className="page pc-dim">
          <header className="page-hd"><h1 className="page-title">Pines</h1><p className="page-sub">Small crews for events, and communities run by people and brands.</p></header>
          <div className="rooms">
            <p className="region-h">Your pines</p>
            <Row local tile={<Tile e={e} />} title="Tango Night crew" sub="Crew · Closed · Chat ended yesterday" faces={4} />
            <Row local tile={<span className="room-ic pc-glyph">G</span>} title="Groupchat" sub="Community · 1,248 members" />
            <p className="region-h">Crews for events near you · Going solo? Join a crew</p>
            <Row tile={<Tile e={ev.harvard} />} title={dec(ev.harvard?.title ?? "")} sub={<><b className="pc-spots">2 of 4 spots left</b> · Sun, Dec 20 · 4 PM</>} faces={2} />
          </div>
        </main>
        <div className="pc-sheet" role="dialog" aria-label="Same people again?">
          <i className="pc-grab" />
          <div className="pc-sheet-ev">
            <Tile e={e} />
            <span><small>Tango Night @ Lou's · ended</small><b>Same people again?</b></span>
          </div>
          <div className="pc-sheet-faces"><Faces n={4} /><small>Maya, Leo, Amara and you</small></div>
          <p className="pc-sheet-tx">Your crew chat closed a day after the event. Keep this crew as a lasting pine and plan the next one together.</p>
          <button className="pc-btn dark">Keep this crew</button>
          <button className="pc-btn soft">Not now</button>
        </div>
        <PhoneTabs active="pine" onSelect={() => {}} />
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- extra: pine on the public feed */
function Feed({ ev }: { ev: Record<string, Ev | undefined> }) {
  const e = ev.harvard;
  return (
    <div className="app pc-app">
      <section className="five-pine ii1-line-surface pc-detail">
        <FiveBar center={<h1 className="fs-bar__title">Line</h1>} right={<ShareIconButton label="Share" onClick={() => {}} />} />
        <main className="page">
          <div className="rooms">
            <p className="region-h">Public feed</p>
            <div className="pc-card pc-feed">
              <p className="pc-repost">↻ <b>Maya Chen</b> shared a crew</p>
              <div className="pc-feed-who"><img src={defAv()} alt="" /><span><b>Maya Chen</b> <small>@maya · 1h</small></span></div>
              <p className="pc-feed-tx">Going solo to the game? Join my crew, 2 spots left.</p>
              <button className="room-card pc-row pc-embed">
                <Tile e={e} />
                <span><b>Lavietes crew</b><small>{dec(e?.title ?? "")} · <b className="pc-spots">2 of 4 spots left</b></small></span>
                <Faces n={2} />
                <i>›</i>
              </button>
              <div className="pc-cta"><button className="pc-btn dark">Ask to join</button></div>
            </div>
          </div>
        </main>
        <PhoneTabs active="line" onSelect={() => {}} />
      </section>
    </div>
  );
}

export default function PineCrewsMock() {
  const [screen, setScreen] = useState<Screen>("home");
  const [ev, setEv] = useState<Record<string, Ev | undefined>>({});
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("screen") as Screen | null;
    if (s && (SCREENS as readonly string[]).includes(s)) setScreen(s);
    document.title = "five · pines mock";
    fetch("/data/v1/feed.json").then((r) => r.json()).then((f: { events: Ev[] }) => {
      const out: Record<string, Ev | undefined> = {};
      for (const [k, id] of Object.entries(IDS)) out[k] = f.events.find((x) => x.id === id);
      setEv(out);
    }).catch(() => {});
  }, []);
  if (screen === "crew") return <Crew ev={ev} />;
  if (screen === "community") return <Community ev={ev} />;
  if (screen === "profile") return <Profile ev={ev} />;
  if (screen === "again") return <Again ev={ev} />;
  if (screen === "feed") return <Feed ev={ev} />;
  return <Home ev={ev} />;
}
