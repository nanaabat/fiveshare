import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, safeNextPath } from "@/lib/auth";

export const metadata = { title: "Sign up" };
export const dynamic = process.env.STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  if (process.env.STATIC_EXPORT === "1") {
    return (
      <div className="page">
        <h1>Create an account</h1>
        <p className="quiet">Accounts are part of the server build. On this static copy, Save and RSVP stay in this browser.</p>
      </div>
    );
  }
  const query = await searchParams;
  const next = safeNextPath(query.next);
  if (await getCurrentUser()) redirect(next);
  return (
    <div className="page">
      <form className="auth panel stack" method="post" action="/api/auth/signup">
        <h1>Create an account</h1>
        <p className="quiet">
          Email and a password are enough. Fiveshare does not email you, and the display name is only shown to you.
        </p>
        {query.error ? <p className="error" role="alert">{query.error}</p> : null}
        <input type="hidden" name="next" value={next} />
        <label>
          Display name
          <input name="displayName" type="text" autoComplete="nickname" maxLength={40} required />
        </label>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </label>
        <button className="button primary" type="submit">
          Sign up
        </button>
        <p>
          Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link>
        </p>
      </form>
    </div>
  );
}
