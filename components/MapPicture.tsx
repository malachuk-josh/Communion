"use client";

// A map as a picture, to save or to send: made from what is on the glass
// (lib/mapPicture) and shown before it goes anywhere.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import { useI18n } from "@/lib/i18n";
import { mapPicture, type MapPictureAsk } from "@/lib/mapPicture";

export default function MapPicture({ ask, onClose }: { ask: MapPictureAsk; onClose: () => void }) {
  const { t } = useI18n();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState("");
  const made = useRef<File | null>(null);

  useEffect(() => {
    let cancelled = false;
    let mine: string | null = null;
    mapPicture(ask)
      .then(
        (canvas) =>
          new Promise<Blob | null>((resolve) => canvas.toBlob((blob) => resolve(blob), "image/png"))
      )
      .then((blob) => {
        if (cancelled) return;
        if (!blob) return setFailed(true);
        made.current = new File([blob], "communion-map.png", { type: "image/png" });
        mine = URL.createObjectURL(blob);
        setUrl(mine);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      if (mine) URL.revokeObjectURL(mine);
    };
  }, [ask]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);

  const save = () => {
    if (!made.current || !url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = made.current.name;
    a.click();
    setNote(t("vpic.saved"));
  };

  const share = async () => {
    const file = made.current;
    if (!file) return;
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
    } catch {
      return; // the share sheet was closed
    }
    // a browser that cannot share a file: saving it is what is left
    save();
  };

  return createPortal(
    <div className="modal-overlay over-map" onClick={onClose}>
      <div
        className="glass modal vpic"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mpic-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mh-head">
          <h2 id="mpic-title">
            <Icon name="picture" /> {t("vpic.title")}
          </h2>
          <button type="button" className="lex-close" onClick={onClose} aria-label={t("common.close")}>
            ✕
          </button>
        </div>
        {failed ? (
          <p className="cal-hint">{t("mpic.failed")}</p>
        ) : url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="vpic-canvas mpic-img" src={url} alt={ask.title} />
        ) : (
          <p className="skeleton">{t("common.loading")}</p>
        )}
        {note && <p className="cal-hint vpic-note">{note}</p>}
        <div className="share-actions">
          <button type="button" className="btn" onClick={save} disabled={!url}>
            <Icon name="download" /> {t("vpic.save")}
          </button>
          <button type="button" className="btn btn-primary" onClick={share} disabled={!url}>
            <Icon name="share" /> {t("vpic.share")}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
