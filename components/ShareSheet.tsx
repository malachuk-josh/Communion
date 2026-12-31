"use client";

// Passing Communion on, from the menu's "Share Communion".
//
// In person, a QR code: the friend points their phone's camera at it and the
// welcome page opens (app/get), with the steps for their phone. Apart, a link
// to that same page, sent the way the reader sends anything; or copied.
//
// Finding Life (components/FindingLife) is passed on from the same sheet, with
// its own address and words: see `page`.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import QrCode from "@/components/QrCode";
import { useI18n } from "@/lib/i18n";
import { shareCommunion } from "@/lib/menuItems";
import { GET_URL } from "@/lib/site";

export interface SharedPage {
  url: string;
  /** what is being sent, which an email takes for its subject */
  name: string;
  /** the sheet's own heading */
  title: string;
  scan: string;
  send: string;
  message: string;
}

export default function ShareSheet({
  onClose,
  page,
}: {
  onClose: () => void;
  /** a page of the app being passed on by itself, in place of the app */
  page?: SharedPage;
}) {
  const { t } = useI18n();
  const url = page?.url ?? GET_URL;
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);

  const send = async () => {
    if (page) {
      // the phone's own sheet, with the address handed over as an address, so
      // whichever app it goes to draws the link's card
      if (!navigator.share) return copy();
      try {
        await navigator.share({ title: page.name, text: page.message, url });
      } catch (e) {
        // closed without sending is an answer; anything else, copy it instead
        if ((e as Error).name !== "AbortError") await copy();
      }
      return;
    }
    const copiedIt = await shareCommunion(t("menu.shareMessage", { url: GET_URL }));
    if (copiedIt) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // no clipboard: the address is written under the code
    }
  };

  return createPortal(
    <div className="modal-overlay over-panel" onClick={onClose}>
      <div
        className="glass modal share-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mh-head">
          <h2 id="share-title">
            <Icon name="share" /> {page?.title ?? t("menu.share")}
          </h2>
          <button type="button" className="lex-close" onClick={onClose} aria-label={t("common.close")}>
            ✕
          </button>
        </div>
        <QrCode text={url} label={page?.scan ?? t("install.qrLabel")} className="qr share-qr" />
        <p className="share-scan">{page?.scan ?? t("share.scan")}</p>
        <p className="share-url">{url.replace(/^https:\/\//, "")}</p>
        <div className="share-actions">
          <button type="button" className="btn btn-primary" onClick={send}>
            <Icon name="send" /> {page?.send ?? t("share.send")}
          </button>
          <button type="button" className="btn" onClick={copy}>
            <Icon name={copied ? "check" : "link"} /> {copied ? t("install.copied") : t("install.copy")}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
