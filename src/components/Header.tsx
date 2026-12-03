import Link from "next/link";
import type { User } from "@/lib/auth";

export function Header({ user, path }: { user: User | null; path: string }) {
  const item = (href: string, label: string) => (
    <Link href={href} aria-current={path === href ? "page" : undefined}>
      {label}
    </Link>
  );
  return (
    <header className="site-header">
      <div className="wrap header-inner">
        <Link href="/" className="logo" aria-label="Fiveshare home">
          five<span>share</span>
        </Link>
        <nav className="nav" aria-label="Primary">
          {item("/events", "Events")}
          {user ? item("/saved", "Saved") : null}
          {user ? item("/account", "Account") : item("/login", "Log in")}
          {user ? (
            <form method="post" action="/api/auth/logout">
              <button className="linkish" type="submit">
                Log out
              </button>
            </form>
          ) : (
            item("/signup", "Sign up")
          )}
        </nav>
      </div>
    </header>
  );
}
