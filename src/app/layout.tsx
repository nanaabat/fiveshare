import type { Metadata } from "next";
import { Fraunces, Outfit } from "next/font/google";
import { cookies } from "next/headers";
import { Shell } from "@/components/Shell";
import { getCurrentUser } from "@/lib/auth";
import type { RegionId } from "@/lib/config";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  display: "swap",
  style: ["normal", "italic"],
  variable: "--font-fraunces",
});

const outfit = Outfit({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-outfit",
});

export const metadata: Metadata = {
  title: { default: "Fiveshare", template: "%s · Fiveshare" },
  description: "A community calendar for college events in the Pioneer Valley and Boston.",
};

export const dynamic = process.env.STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = process.env.STATIC_EXPORT === "1" ? null : await getCurrentUser();
  const stored = process.env.STATIC_EXPORT === "1" ? undefined : (await cookies()).get("fs_region")?.value;
  const region: RegionId = stored === "boston" ? "boston" : "pioneer-valley";
  return (
    <html lang="en" className={`${fraunces.variable} ${outfit.variable}`}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Shell user={user} region={region}>
          {children}
        </Shell>
      </body>
    </html>
  );
}
