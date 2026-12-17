import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import "./nana-line.css";
import "./five.css";
import "./nana-profile.css";
import "./mine-topbar.css";
import "./five-bar.css";
import "./ig-edge.css";
import "./line-groupchain.css";
import "./share-sheet.css";
import "./wrapped.css";
import "./splash.css";
import "./no-blur.css";
import "./avatar.css";
import "./chains-proto.css";
import { TopEdgeFade } from "../fs/top-edge-fade";
import { DeskChrome } from "../fs/desk-chrome";
import splashDevices from "../fs/splash-devices.json";
import { Splash } from "../fs/Splash";
import { SPLASH_BOOT } from "../fs/splash-boot";

// Same font load as nanaabat/nana (new/esi/app/layout.tsx): Inter via next/font, exposed as --esi-font-inter.
const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--esi-font-inter" });

// Link previews (iMessage, X, Slack, WhatsApp) need absolute URLs: metadataBase turns /og.png into https://five.omanano.com/og.png.
const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://five.omanano.com").replace(/\/$/, "") + (process.env.NEXT_PUBLIC_BASE_PATH || "");
const SHARE_TITLE = "five · what’s happening, near you";
const SHARE_DESC = "Campus events, the Line and Rooms across 33 East Coast campuses, New York and Boston. Tap in.";
const SHARE_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: "five, what’s happening, near you", type: "image/png" };

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";
// iOS Home Screen launch images (apple-touch-startup-image), one per device size x orientation, built by scripts/make-splash.ts into public/splash/.
// device-width/height are the portrait point size on iOS in both orientations; the orientation query picks the file.
const STARTUP_IMAGES = splashDevices.devices.flatMap((d) => (["portrait", "landscape"] as const).map((o) => {
  const [pw, ph] = [d.w * d.dpr, d.h * d.dpr];
  return { rel: "apple-touch-startup-image", url: BASE_PATH + "/splash/five-" + (o === "portrait" ? pw + "x" + ph : ph + "x" + pw + "-l") + ".png",
    media: "(device-width: " + d.w + "px) and (device-height: " + d.h + "px) and (-webkit-device-pixel-ratio: " + d.dpr + ") and (orientation: " + o + ")" };
}));

export const metadata: Metadata = {
  metadataBase: new URL(SITE + "/"),
  title: SHARE_TITLE,
  applicationName: "five",
  alternates: { canonical: "/" },
  description: "Verified events from 33 East Coast campuses, New York and Boston, curated to where you are, with RSVPs, the Line and live Rooms.",
  icons: {
    icon: [{ url: (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/icon.svg", type: "image/svg+xml" }, { url: (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/favicon-32.png", sizes: "32x32", type: "image/png" }, { url: (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/favicon-48.png", sizes: "48x48", type: "image/png" }],
    apple: [{ url: (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    other: STARTUP_IMAGES,
  },
  manifest: (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/manifest.webmanifest",
  openGraph: { type: "website", url: "/", siteName: "five", locale: "en_US", title: SHARE_TITLE, description: SHARE_DESC, images: [SHARE_IMAGE] },
  twitter: { card: "summary_large_image", title: SHARE_TITLE, description: SHARE_DESC, images: [{ url: SHARE_IMAGE.url, alt: SHARE_IMAGE.alt }] },
  robots: { index: false, follow: false },
  // Add to Home Screen: standalone. Status bar style "default" (not black-translucent): iOS 26.1+ draws its own scrim/blur over a black-translucent status bar and smears the top controls. With default, the page starts below the status bar and iOS colours the bar from the invisible top-edge strip below.
  other: { "apple-mobile-web-app-capable": "yes", "mobile-web-app-capable": "yes", "apple-mobile-web-app-status-bar-style": "default", "apple-mobile-web-app-title": "five", "format-detection": "telephone=no" },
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
      <head><script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} /><script dangerouslySetInnerHTML={{ __html: SPLASH_BOOT }} /></head>
      <body><div className="fs-top-edge" aria-hidden="true" /><TopEdgeFade />{children}<DeskChrome /><Splash /></body>
    </html>
  );
}
