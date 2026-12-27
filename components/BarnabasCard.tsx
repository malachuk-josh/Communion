"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import type { BarnabasStatus } from "@/lib/barnabasTypes";

/**
 * The way in to Barnabas, at the top of the Journal.
 *
 * Every account has it: the devotionals and sermons are there to read, and to
 * add to from a link, whether or not the reader has been given Barnabas
 * himself to build with.
 */
export default function BarnabasCard() {
  const { t } = useI18n();
  const [status, setStatus] = useState<BarnabasStatus | null>(null);

  useEffect(() => {
    let live = true;
    api<BarnabasStatus>("/api/barnabas")
      .then((s) => live && setStatus(s))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!status?.on && !status?.library) return null;
  const n = (status.devotionals ?? 0) + (status.sermons ?? 0);
  return (
    <Link href="/menu/journal/barnabas" className="glass card bn-card">
      <span className="bn-card-icon" aria-hidden>
        <Icon name="dove" />
      </span>
      <span className="bn-card-text">
        <strong>{t("barnabas.name")}</strong>
        <small>
          {!status.on
            ? t("barnabas.cardLibrary", { n: String(n) })
            : n > 0
              ? t(n === 1 ? "barnabas.cardOne" : "barnabas.cardMany", { n: String(n) })
              : t("barnabas.cardNone")}
        </small>
      </span>
      <span className="bn-card-go" aria-hidden>
        ›
      </span>
    </Link>
  );
}
