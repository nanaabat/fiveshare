import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

// Same font load as nanaabat/nana (new/esi/app/layout.tsx): Inter via next/font, exposed as --esi-font-inter.
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--esi-font-inter" });

export const metadata: Metadata = {
  title: "Fiveshare · Campus events near you",
  description: "Verified events from 33 East Coast campuses, New York and Boston, curated to where you are, with RSVPs, the Line and live Rooms.",
  icons: { icon: (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/icon.svg" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f5f7" }, { media: "(prefers-color-scheme: dark)", color: "#121212" }],
};

// Resolve the theme before first paint: saved choice, else the OS (prefers-color-scheme). Same attribute nana uses.
const THEME_BOOT = "try{var t=localStorage.getItem('fs_theme');if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'}document.documentElement.setAttribute('data-esi-theme',t)}catch(e){document.documentElement.setAttribute('data-esi-theme','dark')}";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} data-esi-theme="dark" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /></head>
      <body>{children}</body>
    </html>
  );
}
