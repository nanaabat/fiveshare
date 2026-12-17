"use client";
/* Web Push for Dine reminders. The service worker is /sw.js (push + notificationclick only, no fetch caching).
   iPhone: Safari only allows web push for a site added to the Home Screen (iOS 16.4+), so we show that step first and
   the in-app reminders inbox is the fallback everywhere. */
import { bumpPushDevices, plansApi, plansToken } from "./plan";

export type PushState = "on" | "off" | "denied" | "home-screen" | "unsupported" | "not-configured";
const BASE = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/+$/, "");

export const isIOS = () => typeof navigator !== "undefined" && (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
export const isStandalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
const supported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

export async function pushState(): Promise<PushState> {
  if (isIOS() && !isStandalone()) return "home-screen";
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  try {
    const reg = await navigator.serviceWorker.getRegistration(BASE + "/");
    const sub = reg && (await reg.pushManager.getSubscription());
    return sub && Notification.permission === "granted" ? "on" : "off";
  } catch { return "off"; }
}

const toKey = (b64: string) => { const s = b64.replace(/-/g, "+").replace(/_/g, "/"); const p = s + "===".slice((s.length + 3) % 4); const r = atob(p); const a = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) a[i] = r.charCodeAt(i); return a; };

/** Ask permission (from a tap), subscribe this browser and save the subscription on the server. */
export async function enablePush(): Promise<PushState> {
  const token = plansToken();
  if (!token) return "off";
  const st = await pushState();
  if (st === "home-screen" || st === "unsupported" || st === "denied") return st;
  const api = plansApi();
  let key: string;
  try { key = (await api<{ key: string }>("/api/push/key")).key; } catch { return "not-configured"; }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "denied" : "off";
  const reg = await navigator.serviceWorker.register(BASE + "/sw.js", { scope: BASE + "/" });
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) });
  await api("/api/push/subscribe", { method: "POST", token, body: JSON.stringify(sub.toJSON()) });
  bumpPushDevices();
  return "on";
}
