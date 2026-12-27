"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { signInNeeded, useAccount } from "@/lib/account";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import { readLocal, writeLocal } from "@/lib/storage";
import type { BarnabasStatus } from "@/lib/barnabasTypes";

/** What the card needs to say, kept from the last visit. */
interface Kept {
  on: boolean;
  n: number;
}
const KEPT = "communion.barnabas.card";

function readKept(): Kept | null {
  try {
    const k = JSON.parse(readLocal(KEPT) ?? "null") as Kept | null;
    return k && typeof k.on === "boolean" ? { on: k.on, n: Number(k.n) || 0 } : null;
  } catch {
    return null;
  }
}

/**
 * The way in to Barnabas, at the top of the Journal.
 *
 * Every account has it: the devotionals and sermons are there to read, and to
 * add to from a link, whether or not the reader has been given Barnabas
 * himself to build with.
 *
 * So it does not wait to be told. It used to appear only once the server had
 * answered, a moment after everything else on the page, and pushed the page
 * down as it did. Now it is drawn with the Journal, saying what it said last
 * time, and the answer only corrects the line under his name.
 */
export default function BarnabasCard() {
  const { t } = useI18n();
  const account = useAccount();
  const [kept, setKept] = useState<Kept | null>(null);
  /** the server's word: null until it comes, false when there is nothing here for them */
  const [told, setTold] = useState<Kept | false | null>(null);

  useEffect(() => {
    setKept(readKept());
    let live = true;
    api<BarnabasStatus>("/api/barnabas")
      .then((s) => {
        if (!live) return;
        if (!s.on && !s.library) {
          setTold(false);
          return;
        }
        const now = { on: !!s.on, n: (s.devotionals ?? 0) + (s.sermons ?? 0) };
        setTold(now);
        writeLocal(KEPT, JSON.stringify(now));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  // nobody signed in has no library; anyone else has one
  if (told === false || signInNeeded(account)) return null;
  const known = told ?? kept;
  // never seen here before, and the account not yet known: a moment more
  if (!known && !account.known) return null;
  return (
    <Link href="/menu/journal/barnabas" className="glass card bn-card">
      <span className="bn-card-icon" aria-hidden>
        <Icon name="dove" />
      </span>
      <span className="bn-card-text">
        <strong>{t("barnabas.name")}</strong>
        <small>
          {!known
            ? t("barnabas.cardPlain")
            : known.on
              ? t("barnabas.cardBuild")
              : t("barnabas.cardLibrary", { n: String(known.n) })}
        </small>
      </span>
      <span className="bn-card-go" aria-hidden>
        ›
      </span>
    </Link>
  );
}
