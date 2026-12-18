"use client";

// "Share Communion" as a pill, for the places outside the menu where a
// reader might think to pass the app on. It opens the same sheet the menu
// does: a QR code to show in person, and a link to send.

import { useState } from "react";
import Icon from "@/components/Icon";
import ShareSheet from "@/components/ShareSheet";
import { useI18n } from "@/lib/i18n";

export default function SharePill({ row = false }: { row?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const pill = (
    <button type="button" className="share-pill" onClick={() => setOpen(true)}>
      <Icon name="share" /> {t("menu.share")}
    </button>
  );
  return (
    <>
      {row ? <div className="share-pill-row">{pill}</div> : pill}
      {open && <ShareSheet onClose={() => setOpen(false)} />}
    </>
  );
}
