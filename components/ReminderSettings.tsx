"use client";

// Reminders: web push on or off for this device. Push is a per-device browser
// subscription, so it is switched here, on the device, rather than kept on the
// account; when and for which plan a reminder comes is set on the plan itself.
//
// Text-message reminders sat beside it, with a phone number to send them to.
// They announced Gathering sessions, and went with the Gatherings.

import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import { saveVerseOfDay, turnOnPush } from "@/lib/pushClient";
import { hourName } from "@/components/PlanReminderSheet";

type PushState =
  | "loading"
  | "unsupported"
  | "unavailable"
  | "off"
  | "on"
  | "blocked"
  | "busy";

const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export default function ReminderSettings() {
  const { t, lang } = useI18n();
  const [push, setPush] = useState<PushState>("loading");
  // The verse of the day is a choice kept on the account, unlike the switch
  // above it, which is this device's. null: no account to keep it on.
  const [verse, setVerse] = useState<"loading" | "on" | "off" | "busy" | null>("loading");

  useEffect(() => {
    api<{ verseOfDay: "on" | "off" | "unset"; verseOfDayHour: number; isOwner?: boolean }>(
      "/api/profile"
    )
      .then((p) => {
        setOwner(!!p.isOwner);
        setVerse(p.verseOfDay === "on" ? "on" : "off");
        setVerseHour(p.verseOfDayHour);
      })
      .catch(() => setVerse(null));
  }, []);

  // the hour it comes at, in this reader's own time; kept on the account
  const [verseHour, setVerseHour] = useState(8);
  const pickHour = async (hour: number) => {
    const before = verseHour;
    setVerseHour(hour);
    try {
      await api("/api/profile", { method: "POST", body: { verseOfDayHour: hour } });
    } catch {
      setVerseHour(before); // not saved: show what it still is
    }
  };

  // For the owner alone: today's verse sent now to their own devices, to see
  // a notification arrive without waiting for the morning.
  const [owner, setOwner] = useState(false);
  const [test, setTest] = useState<"idle" | "busy" | "sent" | "none" | "failed">("idle");
  const sendTest = async () => {
    setTest("busy");
    try {
      const res = await api<{ sent: number }>("/api/push/test", { method: "POST" });
      setTest(res.sent > 0 ? "sent" : "none");
    } catch {
      setTest("failed");
    }
  };

  const verseOn = async () => {
    setVerse("busy");
    // it arrives as a notification, so this device has to allow those first
    const device = await turnOnPush();
    if (device !== "on") {
      if (device === "blocked") setPush("blocked");
      setVerse("off");
      return;
    }
    setPush("on");
    try {
      await saveVerseOfDay(true, lang);
      setVerse("on");
    } catch {
      setVerse("off");
    }
  };

  const verseOff = async () => {
    setVerse("busy");
    try {
      await saveVerseOfDay(false, lang);
      setVerse("off");
    } catch {
      setVerse("on");
    }
  };

  useEffect(() => {
    if (!VAPID_PUBLIC) {
      setPush("unavailable");
      return;
    }
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPush("unsupported");
      return;
    }
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => {
        if (sub) setPush("on");
        else if (Notification.permission === "denied") setPush("blocked");
        else setPush("off");
      })
      .catch(() => setPush("unsupported"));
  }, []);

  const enablePush = async () => {
    if (!VAPID_PUBLIC) return;
    setPush("busy");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPush(permission === "denied" ? "blocked" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC).buffer as ArrayBuffer,
      });
      await api("/api/push", { method: "POST", body: { subscription: sub.toJSON() } });
      setPush("on");
    } catch {
      setPush("off");
    }
  };

  const disablePush = async () => {
    setPush("busy");
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await api("/api/push", {
          method: "DELETE",
          body: { endpoint: sub.endpoint },
        });
        await sub.unsubscribe();
      }
    } catch {
      // best effort — server prunes dead subscriptions on send anyway
    }
    setPush("off");
  };

  return (
    <>
      <div className="section-head">
        <h2>{t("settings.notifications")}</h2>
      </div>
      <div className="glass card">
        <div className="pref-row">
          <span>
            <Icon name="bell" /> {t("settings.pushLabel")}
            <br />
            <small className="cal-hint">{t("settings.pushHint")}</small>
          </span>
          {push === "on" ? (
            <button className="btn btn-sm" onClick={disablePush}>
              ✓ {t("settings.pushOn")}
            </button>
          ) : push === "off" ? (
            <button className="btn btn-sm btn-primary" onClick={enablePush}>
              {t("settings.pushEnable")}
            </button>
          ) : (
            <span className="cal-hint">
              {push === "blocked"
                ? t("settings.pushBlocked")
                : push === "unsupported"
                  ? t("settings.pushUnsupported")
                  : push === "unavailable"
                    ? t("settings.pushUnavailable")
                    : t("common.loading")}
            </span>
          )}
        </div>

        <div className="pref-row">
          <span>
            <Icon name="book" /> {t("discover.votd")}
            <br />
            <small className="cal-hint">{t("settings.votdHint")}</small>
          </span>
          {verse === "on" ? (
            <button className="btn btn-sm" onClick={verseOff}>
              ✓ {t("settings.pushOn")}
            </button>
          ) : verse === "off" && (push === "on" || push === "off") ? (
            <button className="btn btn-sm btn-primary" onClick={verseOn}>
              {t("settings.pushEnable")}
            </button>
          ) : (
            <span className="cal-hint">
              {verse === null
                ? t("settings.votdSignIn")
                : verse === "off" && push !== "loading" && push !== "busy"
                  ? t("settings.votdNeedsPush")
                  : t("common.loading")}
            </span>
          )}
        </div>

        {verse === "on" && (
          <label className="pref-row votd-time">
            <span>{t("settings.votdTime")}</span>
            <select value={verseHour} onChange={(e) => pickHour(Number(e.target.value))}>
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>
                  {hourName(h, lang)}
                </option>
              ))}
            </select>
          </label>
        )}

        {owner && (
          <div className="pref-row">
            <span>
              <Icon name="send" /> {t("settings.testPush")}
              <br />
              <small className="cal-hint">
                {test === "sent"
                  ? t("settings.testPushSent")
                  : test === "none"
                    ? t("settings.testPushNone")
                    : test === "failed"
                      ? t("settings.testPushFailed")
                      : t("settings.testPushHint")}
              </small>
            </span>
            <button className="btn btn-sm" onClick={sendTest} disabled={test === "busy"}>
              {t("settings.testPushSend")}
            </button>
          </div>
        )}

        {/* The reading reminder used to be here, as one hour for every plan
            at once. One hour is wrong the moment somebody walks two plans,
            which is the ordinary case — so it moved onto each plan, in the
            Journal, where the plan already lives. */}
        <p className="cal-hint">{t("settings.planMoved")}</p>
      </div>
    </>
  );
}
