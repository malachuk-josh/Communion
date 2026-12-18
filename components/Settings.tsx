"use client";

import Icon from "@/components/Icon";
import { useEffect, useState } from "react";
import {
  SignedIn,
  SignedOut,
  SignInButton,
  UserButton,
  useUser,
} from "@clerk/nextjs";
import { api, saveName } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import BackToMenu from "@/components/BackToMenu";
import OfflineSettings from "@/components/OfflineSettings";
import ReminderSettings from "@/components/ReminderSettings";
import DeleteAccount from "@/components/DeleteAccount";
import { readRedLetter, writeRedLetter } from "@/lib/redletter";
import { useTextPictures } from "@/lib/bibleArt";
import { useBookPictures } from "@/lib/bookPictures";
import { writeLocal } from "@/lib/storage";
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

/**
 * Settings, which lives as the third tab of Home. `embedded` is that tab: no
 * way back to the menu and no title of its own, since Home already has both
 * a title and a row of tabs above it. Standing alone it is the old page.
 */
export default function Settings({ embedded = false }: { embedded?: boolean }) {
  const { lang, setLang, t } = useI18n();
  // follows the header's theme button too, so the right one is always marked
  const theme = useDocumentTheme();
  // your name, which used to live on its own Profile screen
  const [displayName, setDisplayName] = useState("");
  const [nameLoaded, setNameLoaded] = useState(false);
  const [savingName, setSavingName] = useState(false);
  const [nameSaved, setNameSaved] = useState(false);
  const [nameError, setNameError] = useState("");
  const [offlineOpen, setOfflineOpen] = useState(false);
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
    api<{ displayName: string }>("/api/profile")
      .then((res) => setDisplayName(res.displayName))
      .catch(() => {})
      .finally(() => setNameLoaded(true));
  }, []);

  // "Download for offline" elsewhere in the app opens straight onto that
  // screen. The hashchange listener is not spare: arriving here from another
  // route mounts this and the first line is enough, but following the same
  // link while already on settings changes only the hash, and Next keeps the
  // component mounted — without it, nothing at all would happen.
  useEffect(() => {
    const open = () => setOfflineOpen(window.location.hash === "#offline");
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, []);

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
        next === "light" ? "#f3e8cf" : next === "grey" ? "#000000" : "#0b0d1a"
      );
  };

  // Offline takes the whole screen while it is open rather than unfolding
  // inside it: it is a page's worth of tiers and sizes, and reading it through
  // a hole halfway down a longer page is reading it badly.
  if (offlineOpen) {
    return (
      <OfflineSettings
        onBack={() => setOfflineOpen(false)}
        backLabel={t("settings.title")}
      />
    );
  }

  const offlineButton = (
    <button
      type="button"
      className="btn btn-sm settings-offline-btn"
      onClick={() => setOfflineOpen(true)}
    >
      <Icon name="download" /> {t("menu.offline")}
    </button>
  );

  return (
    <div>
      {/* The way to the download screen sits at the head of the page, not
          buried under the sections — it is a place to go, not a preference to
          set. Inside Home it heads the tab on its own. */}
      {embedded ? (
        <div className="settings-head settings-head-tab">{offlineButton}</div>
      ) : (
        <>
          <BackToMenu />
          <div className="settings-head">
            <div>
              <h1 className="page-title">{t("settings.title")}</h1>
              <p className="subtitle">{t("settings.subtitle")}</p>
            </div>
            {offlineButton}
          </div>
        </>
      )}
      <SharePill row />

      {/* First, and on its own: the one setting people come back to change,
          and the only one whose effect is visible the moment it is pressed. */}
      <div className="glass card">
        <div className="pref-row">
          <span>{t("settings.theme")}</span>
          <div className="lang-toggle" role="group">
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
          </div>
        </div>
      </div>

      {/* Under the theme, and the same kind of choice: how the page looks.
          The verse at the top is set exactly as The Word will set it, so the
          sliders are judged by their effect rather than by a number. */}
      <div className="section-head">
        <h2>{t("settings.reading")}</h2>
      </div>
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
        <p className="cal-hint">{t("settings.readingHint")}</p>
      </div>

      {/* Second, under the theme and with it: language and red letters are
          the same kind of choice — how the app reads — and the three of them
          being the first thing on the page is why anybody opens it. What
          follows is account business, which is looked at once. */}
      <div className="section-head">
        <h2>{t("settings.preferences")}</h2>
      </div>
      <div className="glass card">
        <div className="pref-row">
          <span>{t("settings.language")}</span>
          <div className="lang-toggle" role="group">
            <button
              className={lang === "en" ? "active" : ""}
              onClick={() => setLang("en")}
            >
              English
            </button>
            <button
              className={lang === "es" ? "active" : ""}
              onClick={() => setLang("es")}
            >
              Español
            </button>
          </div>
        </div>
        {/* Kept on the device rather than on the account: it is a preference
            about how a page looks, like the theme above it, and it should be
            true of this phone whether or not anyone is signed in. */}
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={redLetter}
            onChange={(e) => {
              setRedLetter(e.target.checked);
              writeRedLetter(e.target.checked);
            }}
          />
          <span className="wj">{t("settings.redLetter")}</span>
        </label>
        <p className="cal-hint">{t("settings.redLetterHint")}</p>
        {/* the illustrated Bible in the text: the one setting the reading
            controls also hold, kept in step with them (lib/bibleArt) */}
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={textPics}
            onChange={(e) => setTextPics(e.target.checked)}
          />
          <span>
            <Icon name="picture" /> {t("settings.wordPictures")}
          </span>
        </label>
        <p className="cal-hint">{t("settings.wordPicturesHint")}</p>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={bookPics}
            onChange={(e) => setBookPics(e.target.checked)}
          />
          <span>
            <Icon name="picture" /> {t("settings.bookPictures")}
          </span>
        </label>
        <p className="cal-hint">{t("settings.bookPicturesHint")}</p>
      </div>

      <div className="section-head">
        <h2>{t("settings.you")}</h2>
      </div>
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
        <p className="cal-hint">{t("profile.displayNameHint")}</p>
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
      </div>

      <div className="section-head">
        <h2>{t("profile.account")}</h2>
      </div>
      <div className="glass card">
        {clerkEnabled ? (
          <ClerkAccount />
        ) : (
          <p className="cal-hint">{t("profile.guestHint")}</p>
        )}
      </div>

      <ReminderSettings />


      {/* Last on the page. Leaving is the end of a screen, not the middle of
          one — nobody should meet it on the way to changing their reminder. */}
      <DeleteAccount />
    </div>
  );
}
