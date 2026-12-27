"use client";

// Sharing a devotional or a sermon, from both ends: the reader who has
// Barnabas makes a link to one of theirs, and whoever opens the link can add
// a copy to their own library.

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { SignInButton } from "@clerk/nextjs";
import DevotionalReader from "@/components/DevotionalReader";
import Icon from "@/components/Icon";
import SermonReader from "@/components/SermonReader";
import { signInNeeded, useAccount } from "@/lib/account";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import type { SharedPiece } from "@/lib/barnabasTypes";

/**
 * The Share button for one of the reader's own pieces, and the panel that
 * shows its link once there is one. The link is made on the first tap and
 * offered to the device's share sheet at once; a phone that refuses the sheet
 * after the wait still has the link in front of it, to share or copy with a
 * second tap.
 */
export function useShare(
  id: string,
  title: string,
  /** how the button is dressed: the pill on a piece's own page, unless told otherwise */
  className = "rsvp-btn"
): { button: ReactNode; panel: ReactNode } {
  const { t } = useI18n();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  const text = t("barnabas.shareText", { title });
  const copy = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // no clipboard here: the link is on the page to be copied by hand
    }
  };
  const hand = async (link: string) => {
    if (navigator.share) {
      try {
        await navigator.share({ text, url: link });
        return;
      } catch {
        // cancelled, or refused after the wait: the link stays on the page
        return;
      }
    }
    await copy(link);
  };
  const press = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const made = await api<{ url: string }>("/api/barnabas/share", {
        method: "POST",
        body: { id },
      });
      setUrl(made.url);
      await hand(made.url);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return {
    button: (
      <button type="button" className={className} disabled={busy} onClick={() => void press()}>
        <Icon name="share" /> {t("barnabas.share")}
      </button>
    ),
    panel: failed ? (
      <p className="cal-hint bn-share-note">{t("barnabas.shareFailed")}</p>
    ) : url ? (
      <div className="glass card bn-share">
        <strong>{t("barnabas.shareLink")}</strong>
        <input
          className="bn-share-url"
          readOnly
          value={url}
          aria-label={t("barnabas.shareLink")}
          onFocus={(e) => e.currentTarget.select()}
        />
        <div className="bn-share-row">
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void copy(url)}>
            <Icon name={copied ? "check" : "clipboard"} />{" "}
            {t(copied ? "common.copied" : "barnabas.copyLink")}
          </button>
          {typeof navigator !== "undefined" && !!navigator.share && (
            <button type="button" className="btn btn-sm" onClick={() => void hand(url)}>
              <Icon name="share" /> {t("barnabas.share")}
            </button>
          )}
        </div>
        <p className="cal-hint">{t("barnabas.shareReady")}</p>
      </div>
    ) : null,
  };
}

/** Under a shared piece: keep a copy of it. */
export function AddShared({ token, mine }: { token: string; mine?: string }) {
  const { t } = useI18n();
  const account = useAccount();
  const [id, setId] = useState(mine ?? "");
  const [fresh, setFresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<"" | "full" | "failed">("");

  if (signInNeeded(account)) {
    return (
      <div className="glass card wall-signin">
        <p>
          <Icon name="lock" /> {t("barnabas.addSignIn")}
        </p>
        <SignInButton mode="modal">
          <button type="button" className="btn btn-primary">
            {t("auth.signIn")}
          </button>
        </SignInButton>
      </div>
    );
  }

  const add = async () => {
    if (busy) return;
    setBusy(true);
    setNote("");
    try {
      const got = await api<{ id: string }>(`/api/barnabas/shared/${token}`, { method: "POST" });
      setId(got.id);
      setFresh(true);
    } catch (e) {
      setNote((e as Error).message === "full" ? "full" : "failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bn-actions bn-add">
      {id ? (
        <>
          {fresh && (
            <span className="bn-added">
              <Icon name="check" /> {t("barnabas.added")}
            </span>
          )}
          <Link href={`/menu/journal/barnabas/${id}`} className="btn btn-primary">
            {t("barnabas.openMine")}
          </Link>
        </>
      ) : (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void add()}>
          <Icon name="books" /> {t("barnabas.addToLibrary")}
        </button>
      )}
      {note && (
        <p className="cal-hint bn-share-note">
          {t(note === "full" ? "barnabas.addFull" : "barnabas.addFailed")}
        </p>
      )}
    </div>
  );
}

/** What a share link opens: the piece, and the offer to keep it. */
export default function SharedBarnabas({ token }: { token: string }) {
  const { t } = useI18n();
  const [shared, setShared] = useState<SharedPiece | null | undefined>(undefined);

  useEffect(() => {
    let live = true;
    api<SharedPiece>(`/api/barnabas/shared/${token}`)
      .then((s) => live && setShared(s))
      .catch(() => live && setShared(null));
    return () => {
      live = false;
    };
  }, [token]);

  if (shared === undefined) return <p className="cal-hint">{t("common.loading")}</p>;
  if (shared === null) {
    return (
      <div className="glass card jr-empty">
        <p>{t("barnabas.sharedGone")}</p>
      </div>
    );
  }
  const from = { token, sharedBy: shared.sharedBy, mine: shared.mine };
  return shared.kind === "sermon" ? (
    <SermonReader id={token} shared={{ ...from, sermon: shared.sermon }} />
  ) : (
    <DevotionalReader id={token} shared={{ ...from, devotional: shared.devotional }} />
  );
}
