import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, safeNextPath } from "@/lib/auth";

export const metadata = { title: "Log in" };
export const dynamic = process.env.STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  if (process.env.STATIC_EXPORT === "1") {
    return (
      <div className="page">
        <h1>Sign in</h1>
        <p className="quiet">This copy of Fiveshare is a static site. Save and RSVP keep a note in this browser. Accounts run on the full server.</p>
      </div>
    );
  }
  const query = await searchParams;
  const next = safeNextPath(query.next);
  if (await getCurrentUser()) redirect(next);
  return (
    <div className="page">
      <form className="auth panel stack" method="post" action="/api/auth/login">
        <h1>Sign in</h1>
        <p className="quiet">Use the email and password for your Fiveshare account. This is not your college login.</p>
        {query.error ? <p className="error" role="alert">{query.error}</p> : null}
        <input type="hidden" name="next" value={next} />
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <button className="button primary" type="submit">
          Sign in
        </button>
        <p>
          New here? <Link href={`/signup?next=${encodeURIComponent(next)}`}>Create an account</Link>
        </p>
      </form>
    </div>
  );
}
