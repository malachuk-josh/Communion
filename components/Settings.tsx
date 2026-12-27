"use client";

import Icon, { type IconName } from "@/components/Icon";
import { useEffect, useRef, useState } from "react";
import {
  SignedIn,
  SignedOut,
  SignInButton,
  UserButton,
  useUser,
} from "@clerk/nextjs";
import { api, saveName } from "@/lib/client";
import { useI18n, type MessageKey } from "@/lib/i18n";
import BarnabasSettings from "@/components/BarnabasSettings";
import OfflineSettings from "@/components/OfflineSettings";
import ReminderSettings from "@/components/ReminderSettings";
import DeleteAccount from "@/components/DeleteAccount";
import { readRedLetter, writeRedLetter } from "@/lib/redletter";
import { useTextPictures } from "@/lib/bibleArt";
import { useBookPictures } from "@/lib/bookPictures";
import { readLocal, removeLocal, writeLocal } from "@/lib/storage";
import { useDocumentTheme, type Theme } from "@/lib/theme";
import {
  PT_DEFAULT,
  readTextFace,
  readTextPt,
  readTextWeight,
  strokeOf,
  WEIGHT_DEFAULT,
  writeTextFace,
  writeTextPt,
  writeTextWeight,
  type Face,
} from "@/lib/readingText";
import { faceStack } from "@/lib/typefaces";
import ReadingSliders from "@/components/ReadingSliders";
import TypefacePicker from "@/components/TypefacePicker";
import SharePill from "@/components/SharePill";
import { jumpToTop } from "@/lib/scroller";


const clerkEnabled = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

/** Clerk's own account controls, or the sign-in door if you are signed out. */
function ClerkAccount() {
  const { t } = useI18n();
  const { user } = useUser();
  return (
    <>
      <SignedIn>
        <div className="pref-row">
          <span>
            {t("profile.signedInAs")}{" "}
            <strong>
              {user?.primaryEmailAddress?.emailAddress ?? user?.fullName ?? ""}
            </strong>
            <br />
            <small className="cal-hint">{t("profile.accountHint")}</small>
          </span>
          <UserButton />
        </div>
      </SignedIn>
      <SignedOut>
        <div className="pref-row">
          <span>
            <small className="cal-hint">{t("profile.signedOutHint")}</small>
          </span>
          <SignInButton mode="modal">
            <button className="btn btn-sm btn-primary">{t("auth.signIn")}</button>
          </SignInButton>
        </div>
      </SignedOut>
    </>
  );
}

type Section = "look" | "reading" | "notify" | "offline" | "account" | "barnabas";

/** Kept on the device once the server has said this is the owner. */
const OWNER_SEEN = "communion.owner";

/** The word in the address for each screen, so a link can open one directly
 *  and the phone's own back gesture leads from a screen to the list. */
const BY_HASH: Record<string, Section> = {
  appearance: "look",
  reading: "reading",
  reminders: "notify",
  offline: "offline",
  account: "account",
  barnabas: "barnabas",
};

/**
 * Settings: a page of its own, and a short one. It opens on a list of five
 * rows, each saying what it holds and what it is set to; a row opens its own
 * screen. Nothing is found by scrolling past something else.
 */
export default function Settings() {
  const { lang, setLang, t } = useI18n();
  // follows the header's theme button too, so the right one is always marked
  const theme = useDocumentTheme();
  const [displayName, setDisplayName] = useState("");
  const [nameLoaded, setNameLoaded] = useState(false);
  // the owner alone has the Barnabas AI screen
  const [owner, setOwner] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);
  const [nameError, setNameError] = useState("");
  const [section, setSection] = useState<Section | null>(null);
  // whether the screen now open was opened from the list on this visit: then
  // the way back is the history's, and the back gesture and the link agree
  const opened = useRef(false);
  const [redLetter, setRedLetter] = useState(false);
  const [textPics, setTextPics] = useTextPictures();
  const [bookPics, setBookPics] = useBookPictures();
  // how Scripture is set in The Word; see lib/readingText
  const [pt, setPt] = useState(PT_DEFAULT);
  const [weight, setWeight] = useState(WEIGHT_DEFAULT);
  const [face, setFace] = useState<Face>("default");

  useEffect(() => {
    setRedLetter(readRedLetter());
    setPt(readTextPt());
    setWeight(readTextWeight());
    setFace(readTextFace());
    // The Barnabas AI row is drawn at once from what this device learned on
    // an earlier visit, and the server's answer then corrects it. Waiting for
    // that answer every time had the row arrive after the rest of the list.
    // Nothing is given away by it: the screen behind the row asks the server
    // for itself, and anyone but the owner is refused there.
    setOwner(readLocal(OWNER_SEEN) === "1");
    api<{ displayName: string; isOwner?: boolean }>("/api/profile")
      .then((res) => {
        setDisplayName(res.displayName);
        setOwner(!!res.isOwner);
        if (res.isOwner) writeLocal(OWNER_SEEN, "1");
        else removeLocal(OWNER_SEEN);
      })
      .catch(() => {})
      .finally(() => setNameLoaded(true));
  }, []);

  // The screen follows the address. The listener is not spare: a link to
  // #offline followed while already here changes only the hash, and Next
  // keeps the component mounted — without it nothing would happen.
  useEffect(() => {
    const open = () => {
      setSection(BY_HASH[window.location.hash.slice(1)] ?? null);
      jumpToTop();
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);

  const go = (hash: string) => {
    opened.current = true;
    window.location.hash = hash;
  };
  const back = () => {
    if (opened.current) {
      opened.current = false;
      window.history.back();
      return;
    }
    // arrived straight on a screen, from a link: there is no list behind it
    window.history.replaceState(null, "", window.location.pathname);
    setSection(null);
    jumpToTop();
  };

  const saveDisplayName = async () => {
    if (savingName || !displayName.trim()) return;
    setSavingName(true);
    setNameSaved(false);
    setNameError("");
    try {
      await api("/api/profile", {
        method: "POST",
        body: { displayName: displayName.trim() },
      });
      saveName(displayName); // prefill guest-mode prompts too
      setNameSaved(true);
      setTimeout(() => setNameSaved(false), 2500);
    } catch (e) {
      setNameError((e as Error).message);
    } finally {
      setSavingName(false);
    }
  };

  const applyTheme = (next: Theme) => {
    if (next === "dark") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = next;
    writeLocal("communion.theme", next);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        "content",
        next === "light"
          ? "#f3e8cf"
          : next === "white"
            ? "#ffffff"
            : next === "grey"
              ? "#000000"
              : "#0b0d1a"
      );
  };

  // Offline is a page's worth of tiers and sizes with a way back of its own
  if (section === "offline") {
    return <OfflineSettings onBack={back} backLabel={t("settings.title")} />;
  }
  // Barnabas AI: the owner's, and a screen of its own (the server refuses
  // anyone else whatever this page shows)
  if (section === "barnabas") {
    return <BarnabasSettings onBack={back} backLabel={t("settings.title")} />;
  }

  const themeName =
    theme === "light"
      ? t("settings.themeLight")
      : theme === "white"
        ? t("settings.themeWhite")
        : theme === "grey"
        ? t("settings.themeGrey")
        : t("settings.themeDark");

  if (section === null) {
    const rows: {
      hash: string;
      icon: IconName;
      label: MessageKey;
      desc: MessageKey;
      value?: string;
    }[] = [
      {
        hash: "appearance",
        icon: "candle",
        label: "settings.appearance",
        desc: "settings.rowLook",
        value: themeName,
      },
      {
        hash: "reading",
        icon: "book",
        label: "settings.reading",
        desc: "settings.rowReading",
      },
      {
        hash: "reminders",
        icon: "bell",
        label: "settings.notifications",
        desc: "settings.rowNotify",
      },
      {
        hash: "offline",
        icon: "download",
        label: "menu.offline",
        desc: "settings.rowOffline",
      },
      {
        hash: "account",
        icon: "person",
        label: "profile.account",
        desc: "settings.rowAccount",
        value: displayName || undefined,
      },
      ...(owner
        ? [
            {
              hash: "barnabas",
              icon: "dove" as IconName,
              label: "settings.barnabas" as MessageKey,
              desc: "settings.rowBarnabas" as MessageKey,
            },
          ]
        : []),
    ];
    return (
      <div className="settings-page">
        <h1 className="page-title">{t("settings.title")}</h1>
        <SharePill row />
        <div className="glass card set-menu">
          {rows.map((r) => (
            <button key={r.hash} type="button" className="set-row" onClick={() => go(r.hash)}>
              <span className="set-row-icon">
                <Icon name={r.icon} />
              </span>
              <span className="set-row-body">
                <strong>{t(r.label)}</strong>
                <small>{t(r.desc)}</small>
              </span>
              {r.value && <span className="set-row-value">{r.value}</span>}
              <span className="set-row-arrow" aria-hidden>
                ›
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const title: MessageKey =
    section === "look"
      ? "settings.appearance"
      : section === "reading"
        ? "settings.reading"
        : section === "notify"
          ? "settings.notifications"
          : "profile.account";

  return (
    <div className="settings-page set-screen">
      <button type="button" className="passage-link back-link" onClick={back}>
        ← {t("settings.title")}
      </button>
      <h1 className="page-title">{t(title)}</h1>

      {section === "look" && (
        <div className="glass card">
          <div className="set-field">
            <span>{t("settings.theme")}</span>
            <div className="lang-toggle set-seg set-seg-four" role="group">
              <button
                className={theme === "dark" ? "active" : ""}
                onClick={() => applyTheme("dark")}
              >
                <Icon name="candle" /> {t("settings.themeDark")}
              </button>
              <button
                className={theme === "grey" ? "active" : ""}
                onClick={() => applyTheme("grey")}
              >
                <Icon name="news" /> {t("settings.themeGrey")}
              </button>
              <button
                className={theme === "light" ? "active" : ""}
                onClick={() => applyTheme("light")}
              >
                <Icon name="parchment" /> {t("settings.themeLight")}
              </button>
              <button
                className={theme === "white" ? "active" : ""}
                onClick={() => applyTheme("white")}
              >
                <Icon name="sun" /> {t("settings.themeWhite")}
              </button>
            </div>
          </div>
          <div className="set-field">
            <span>{t("settings.language")}</span>
            <div className="lang-toggle set-seg" role="group">
              <button className={lang === "en" ? "active" : ""} onClick={() => setLang("en")}>
                English
              </button>
              <button className={lang === "es" ? "active" : ""} onClick={() => setLang("es")}>
                Español
              </button>
            </div>
          </div>
        </div>
      )}

      {/* How Scripture is set. The verse at the top is set exactly as The
          Word will set it, so the sliders are judged by their effect rather
          than by a number; what the page shows with the text follows. */}
      {section === "reading" && (
        <>
          <div className="glass card reading-card">
            <p
              className="reading-preview"
              style={{
                fontSize: `${pt}pt`,
                WebkitTextStrokeWidth: strokeOf(weight),
                fontFamily: faceStack(face),
              }}
            >
              {t("settings.previewVerse")}{" "}
              <span className="reading-preview-ref">{t("settings.previewRef")}</span>
            </p>
            <TypefacePicker
              face={face}
              onFace={(next) => {
                setFace(next);
                writeTextFace(next);
              }}
            />
            <ReadingSliders
              pt={pt}
              weight={weight}
              onPt={(next) => {
                setPt(next);
                writeTextPt(next);
              }}
              onWeight={(next) => {
                setWeight(next);
                writeTextWeight(next);
              }}
            />
          </div>
          {/* Kept on the device rather than on the account: they are about
              how a page looks, like the theme, and should be true of this
              phone whether or not anyone is signed in. */}
          <div className="glass card set-switches">
            <label className="set-switch">
              <span className="wj">{t("settings.redLetter")}</span>
              <input
                type="checkbox"
                role="switch"
                checked={redLetter}
                onChange={(e) => {
                  setRedLetter(e.target.checked);
                  writeRedLetter(e.target.checked);
                }}
              />
            </label>
            <label className="set-switch">
              <span>{t("settings.wordPictures")}</span>
              <input
                type="checkbox"
                role="switch"
                checked={textPics}
                onChange={(e) => setTextPics(e.target.checked)}
              />
            </label>
            <label className="set-switch">
              <span>{t("settings.bookPictures")}</span>
              <input
                type="checkbox"
                role="switch"
                checked={bookPics}
                onChange={(e) => setBookPics(e.target.checked)}
              />
            </label>
          </div>
        </>
      )}

      {section === "notify" && <ReminderSettings plain />}

      {/* Who you are here: the name others see, and the account it is on. */}
      {section === "account" && (
        <>
          <div className="glass card">
            <label className="field">
              <span>{t("profile.displayName")}</span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={nameLoaded ? t("profile.yourName") : "…"}
                maxLength={60}
              />
            </label>
            {nameError && <p className="error-text">{nameError}</p>}
            <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
              <button
                className="btn btn-primary"
                onClick={saveDisplayName}
                disabled={savingName || !displayName.trim()}
              >
                {nameSaved ? `✓ ${t("settings.saved")}` : t("common.save")}
              </button>
            </div>
            <hr className="settings-rule" />
            {clerkEnabled ? (
              <ClerkAccount />
            ) : (
              <p className="cal-hint">{t("profile.guestHint")}</p>
            )}
          </div>
          {/* Last on the screen: leaving is the end of it, not the middle. */}
          <DeleteAccount />
        </>
      )}
    </div>
  );
}
