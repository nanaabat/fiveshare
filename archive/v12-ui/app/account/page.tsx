import { requireUser } from "@/lib/auth";
import { formatStamp } from "@/lib/time";
import { getDb } from "@/lib/db";

export const metadata = { title: "Account" };
export const dynamic = process.env.STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";

export default async function AccountPage() {
  if (process.env.STATIC_EXPORT === "1") {
    return (
      <div className="page">
        <h1>Account</h1>
        <p className="quiet">This static copy has no accounts. Saved events and RSVPs stay in this browser.</p>
      </div>
    );
  }
  const user = await requireUser("/account");
  const db = getDb();
  const saved = (db.prepare("SELECT COUNT(*) AS n FROM saves WHERE user_id = ?").get(user.id) as { n: number }).n;
  const going = (db.prepare("SELECT COUNT(*) AS n FROM rsvps WHERE user_id = ?").get(user.id) as { n: number }).n;
  return (
    <div className="page">
      <h1>Account</h1>
      <div className="panel stack">
        <p><strong>{user.displayName}</strong></p>
        <p>{user.email}</p>
        <p className="quiet">Joined {formatStamp(user.createdAt)}.</p>
        <p>{saved} saved · {going} RSVPs</p>
        <p className="quiet">
          This account lives in Fiveshare&apos;s database. There is no confirmation email. Password reset needs an email
          provider, which is not connected.
        </p>
        <form method="post" action="/api/auth/logout">
          <button className="button ghost" type="submit">Log out</button>
        </form>
      </div>
    </div>
  );
}
