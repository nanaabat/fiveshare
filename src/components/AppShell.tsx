"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Bookmark, Calendar, LogOut, Menu, Monitor, Moon, PanelLeft, Search, Sun, UserRound } from "lucide-react";
import type { User } from "@/lib/auth";
import { REGIONS, schools } from "@/lib/config";

function rowCurrent(href: string, path: string, query: string) {
  const [base, search] = href.split("?");
  if (path !== base) return undefined;
  if (!search) return query ? undefined : "page";
  const wanted = new URLSearchParams(search);
  const have = new URLSearchParams(query);
  for (const [key, value] of wanted) {
    if (have.get(key) !== value) return undefined;
  }
  return "page";
}

export function AppShell({ user, children }: { user: User | null; children: ReactNode }) {
  const path = usePathname();
  const params = useSearchParams();
  const query = params.toString();
  const [open, setOpen] = useState(false);
  const [rail, setRail] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark" | "system">("system");

  useEffect(() => {
    const stored = window.localStorage.getItem("fiveshare-theme");
    if (stored === "light" || stored === "dark") {
      setTheme(stored);
      document.documentElement.dataset.theme = stored;
    }
  }, []);

  function chooseTheme(next: "light" | "dark" | "system") {
    setTheme(next);
    if (next === "system") {
      delete document.documentElement.dataset.theme;
      window.localStorage.removeItem("fiveshare-theme");
    } else {
      document.documentElement.dataset.theme = next;
      window.localStorage.setItem("fiveshare-theme", next);
    }
  }

  const link = (href: string, label: string, icon: ReactNode) => (
    <Link href={href} className="row" aria-current={rowCurrent(href, path, query)} onClick={() => setOpen(false)}>
      {icon}
      <span className="hide-rail">{label}</span>
    </Link>
  );

  return (
    <div className={`shell${open ? " nav-open" : ""}${rail ? " rail" : ""}`}>
      <button className="scrim" type="button" aria-label="Close menu" onClick={() => setOpen(false)} />
      <aside className="sidebar" aria-label="Primary">
        <div className="sidebar-top">
          <Link href="/" className="wordmark" aria-label="Fiveshare home">
            <span>fiveshare</span>
          </Link>
          <form className="search-island" action="/events" role="search">
            <Search size={16} strokeWidth={1.75} aria-hidden="true" />
            <input name="q" type="search" placeholder="Search events" aria-label="Search events" />
          </form>
        </div>
        <nav className="side-nav">
          <p className="section-label">Browse</p>
          {link("/events", "All events", <Calendar size={16} strokeWidth={1.75} aria-hidden="true" />)}
          {user ? link("/saved", "Saved", <Bookmark size={16} strokeWidth={1.75} aria-hidden="true" />) : null}
          <p className="section-label">Regions</p>
          {REGIONS.map((region) =>
            link(
              `/events?region=${region.id}`,
              region.name,
              <span aria-hidden="true" style={{ width: 16 }} />,
            ),
          )}
          <p className="section-label">Schools</p>
          {schools.map((school) =>
            link(`/events?school=${school.id}`, school.short, <span aria-hidden="true" style={{ width: 16 }} />),
          )}
        </nav>
        <div className="sidebar-foot">
          <div className="row" role="group" aria-label="Appearance">
            <button className="icon-btn" type="button" aria-pressed={theme === "system"} onClick={() => chooseTheme("system")} title="Follow system">
              <Monitor size={16} strokeWidth={1.75} />
            </button>
            <button className="icon-btn" type="button" aria-pressed={theme === "light"} onClick={() => chooseTheme("light")} title="Light">
              <Sun size={16} strokeWidth={1.75} />
            </button>
            <button className="icon-btn" type="button" aria-pressed={theme === "dark"} onClick={() => chooseTheme("dark")} title="Dark">
              <Moon size={16} strokeWidth={1.75} />
            </button>
            <button className="icon-btn hide-rail" type="button" onClick={() => setRail((value) => !value)} title="Collapse sidebar">
              <PanelLeft size={16} strokeWidth={1.75} />
            </button>
          </div>
          {user ? (
            <>
              {link("/account", user.displayName, <UserRound size={16} strokeWidth={1.75} aria-hidden="true" />)}
              <form method="post" action="/api/auth/logout">
                <button className="row" type="submit">
                  <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span className="hide-rail">Log out</span>
                </button>
              </form>
            </>
          ) : (
            <>
              {link("/login", "Log in", <UserRound size={16} strokeWidth={1.75} aria-hidden="true" />)}
              {link("/signup", "Sign up", <span aria-hidden="true" style={{ width: 16 }} />)}
            </>
          )}
        </div>
      </aside>
      <div className="canvas">
        <div className="topbar">
          <button className="icon-btn menu-btn" type="button" aria-label="Open menu" onClick={() => setOpen(true)}>
            <Menu size={18} strokeWidth={1.75} />
          </button>
          <Link href="/" className="wordmark">
            fiveshare
          </Link>
        </div>
        <main id="main">{children}</main>
        <footer className="site-footer">
          <p>
            Fiveshare lists public events from each school&apos;s calendar. Saving or marking that you are going does not
            register you with the school. Hampshire College is not included in this version.
          </p>
        </footer>
      </div>
    </div>
  );
}
