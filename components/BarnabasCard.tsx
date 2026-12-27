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
 * Nothing at all for a reader who has not been given him: no locked card, no
 * hint that something is being withheld.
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

  if (!status?.on) return null;
  const n = (status.devotionals ?? 0) + (status.sermons ?? 0);
  return (
    <Link href="/menu/journal/barnabas" className="glass card bn-card">
      <span className="bn-card-icon" aria-hidden>
        <Icon name="dove" />
      </span>
      <span className="bn-card-text">
        <strong>{t("barnabas.name")}</strong>
        <small>
          {n > 0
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
