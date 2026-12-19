// Notifications on this device, for the verse of the day: whether the
// browser can do them at all, turning them on, and telling the account that
// the verse is wanted (lib/votd on the server).

import { api } from "@/lib/client";

const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Whether this browser, as it is opened now, can receive a push at all. */
export function pushSupported(): boolean {
  return (
    !!VAPID_PUBLIC &&
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/**
 * Ask for permission if it has not been given, and register this device.
 * "blocked" is the reader (or their browser) saying no.
 */
export async function turnOnPush(): Promise<"on" | "blocked" | "failed"> {
  if (!pushSupported() || !VAPID_PUBLIC) return "failed";
  try {
    const permission =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
    if (permission !== "granted") return "blocked";
    const reg = await navigator.serviceWorker.register("/sw.js");
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC).buffer as ArrayBuffer,
      }));
    await api("/api/push", { method: "POST", body: { subscription: sub.toJSON() } });
    return "on";
  } catch {
    return "failed";
  }
}

/** The verse of the day wanted or not, with where and in what language. */
export async function saveVerseOfDay(on: boolean, lang: string): Promise<void> {
  let tz: string | undefined;
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // the server falls back to UTC
  }
  await api("/api/profile", { method: "POST", body: { verseOfDay: on, tz, lang } });
}
