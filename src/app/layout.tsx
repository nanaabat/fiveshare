import type { Metadata } from "next";
import { Header } from "@/components/Header";
import { getCurrentUser } from "@/lib/auth";
import { headers } from "next/headers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Fiveshare", template: "%s · Fiveshare" },
  description: "A community calendar for college events in the Pioneer Valley and Boston.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const path = (await headers()).get("x-pathname") || "";
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Header user={user} path={path} />
        <main id="main">{children}</main>
        <footer className="site-footer">
          <div className="wrap">
            <p>
              Fiveshare lists public events from each school&apos;s calendar. Saving or RSVPing here does not register you
              with the school. Hampshire College is not included in this version.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
