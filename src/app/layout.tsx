import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Fiveshare · Campus events near you",
  description: "Verified events from Amherst, Mount Holyoke, Smith, UMass, Harvard, MIT, BU, Northeastern and Boston College, with RSVPs and event chat.",
  icons: { icon: (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/icon.svg" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0f0f0f" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
