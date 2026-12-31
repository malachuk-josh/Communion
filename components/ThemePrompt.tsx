"use client";

// The White theme, offered once to a reader who was here before it: the next
// time they open the app, a question over the page — would you like to try
// it? Somebody new starts in White and is never asked (the script in the
// layout settles that before the page paints). Either answer ends the
// asking; Settings is where to change one's mind.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import { VOTD_PROMPT_EVENT } from "@/components/VotdPrompt";
import { WELCOMED_KEY } from "@/components/Welcome";
import { useI18n } from "@/lib/i18n";
import { readLocal, writeLocal } from "@/lib/storage";
import { applyTheme } from "@/lib/theme";

export const THEME_ASKED_KEY = "communion.themeAsked";

export default function ThemePrompt() {
  const { t } = useI18n();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (window.location.pathname.startsWith("/get")) return;
    if (window.location.pathname.startsWith("/finding-life")) return;
    if (readLocal(WELCOMED_KEY) !== "1") return;
    if (readLocal(THEME_ASKED_KEY) === "1") return;
    if (document.documentElement.dataset.theme === "white") {
      writeLocal(THEME_ASKED_KEY, "1"); // found it already
      return;
    }
    // one question at a time: if the verse of the day is being asked about
    // on this visit, this waits for the next
    let other = false;
    const yield_ = () => {
      other = true;
    };
    window.addEventListener(VOTD_PROMPT_EVENT, yield_);
    const timer = window.setTimeout(() => {
      if (!other) setShow(true);
    }, 2600);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(VOTD_PROMPT_EVENT, yield_);
    };
  }, []);

  const answer = (wanted: boolean) => {
    writeLocal(THEME_ASKED_KEY, "1");
    if (wanted) applyTheme("white");
    setShow(false);
  };

  if (!show) return null;

  return createPortal(
    <div className="modal-overlay over-panel">
      <div
        className="glass modal votd-prompt"
        role="dialog"
        aria-modal="true"
        aria-labelledby="theme-prompt-title"
      >
        <h2 id="theme-prompt-title">
          <Icon name="sun" /> {t("theme.promptTitle")}
        </h2>
        <p>{t("theme.promptBody")}</p>
        <p className="cal-hint">{t("theme.promptHint")}</p>
        <div className="votd-prompt-actions">
          <button type="button" className="btn" onClick={() => answer(false)}>
            {t("push.later")}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => answer(true)}>
            {t("theme.promptTry")}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
