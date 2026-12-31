"use client";

// The verse of the day, offered once: the next time a signed-in reader opens
// the app, a question over the page — would you like it each morning?
//
// Whether it has been answered is kept on the account, not the device, so it
// is asked once per reader; either answer settles it, and the switch in
// Settings is where to change one's mind. It waits for a device that can
// receive a notification: on an iPhone that is Communion opened from the
// Home Screen, and asking in a Safari tab would be offering what cannot be
// given there.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import { WELCOMED_EVENT, WELCOMED_KEY } from "@/components/Welcome";
import { useAccount } from "@/lib/account";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import { pushSupported, saveVerseOfDay, turnOnPush } from "@/lib/pushClient";
import { readLocal, writeLocal } from "@/lib/storage";

/** Said to the smaller reminders prompt, so the two never stand together. */
export const VOTD_PROMPT_EVENT = "communion:votd-prompt";
const PUSH_ASKED_KEY = "communion.pushAsked";

interface Profile {
  pushAvailable: boolean;
  verseOfDay: "on" | "off" | "unset";
}

export default function VotdPrompt() {
  const { t, lang } = useI18n();
  const account = useAccount();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const ready = account.known && (account.signedIn || !account.required);

  useEffect(() => {
    if (!ready || !pushSupported()) return;
    if (window.location.pathname.startsWith("/get")) return;
    if (window.location.pathname.startsWith("/finding-life")) return;
    if (Notification.permission === "denied") return;
    let cancelled = false;
    let timer = 0;

    const ask = async () => {
      try {
        const profile = await api<Profile>("/api/profile");
        if (cancelled || !profile.pushAvailable || profile.verseOfDay !== "unset") return;
      } catch {
        return; // signed out after all, or offline: another day
      }
      timer = window.setTimeout(() => {
        if (cancelled) return;
        // this question covers the permission too, so the reminders prompt
        // has nothing left to ask
        writeLocal(PUSH_ASKED_KEY, "1");
        window.dispatchEvent(new Event(VOTD_PROMPT_EVENT));
        setShow(true);
      }, 1500);
    };

    // on a first visit, after the welcome screen and not on top of it
    const start = () => void ask();
    if (readLocal(WELCOMED_KEY) === "1") start();
    else window.addEventListener(WELCOMED_EVENT, start, { once: true });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener(WELCOMED_EVENT, start);
    };
  }, [ready]);

  const answer = async (wanted: boolean) => {
    setBusy(true);
    try {
      // wanted, but notifications refused in the browser: recorded as off, so
      // the question is not put again; Settings can turn it on later
      const on = wanted && (await turnOnPush()) === "on";
      await saveVerseOfDay(on, lang);
    } catch {
      // not saved: it will be asked again another day
    } finally {
      setBusy(false);
      setShow(false);
    }
  };

  if (!show) return null;

  return createPortal(
    <div className="modal-overlay over-panel">
      <div
        className="glass modal votd-prompt"
        role="dialog"
        aria-modal="true"
        aria-labelledby="votd-title"
      >
        <h2 id="votd-title">
          <Icon name="bell" /> {t("discover.votd")}
        </h2>
        <p>{t("votd.promptBody")}</p>
        <p className="cal-hint">{t("votd.promptHint")}</p>
        <div className="votd-prompt-actions">
          <button type="button" className="btn" onClick={() => answer(false)} disabled={busy}>
            {t("push.later")}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => answer(true)}
            disabled={busy}
          >
            {t("push.allow")}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
