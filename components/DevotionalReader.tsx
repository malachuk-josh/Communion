"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AddShared, useShare } from "@/components/BarnabasShare";
import DevotionalPlan from "@/components/DevotionalPlan";
import Icon from "@/components/Icon";
import { getBook } from "@/lib/bible";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import type { Devotional, PassageRef } from "@/lib/barnabasTypes";

function refLabel(ref: PassageRef, lang: "en" | "es"): string {
  const book = getBook(ref.b);
  const name = book ? (lang === "es" ? book.es : book.en) : "";
  return `${name} ${ref.c}:${ref.v}${ref.end > ref.v ? `-${ref.end}` : ""}`;
}

/** What a share link hands the reader, in place of one of their own. */
export interface SharedDevotional {
  token: string;
  devotional: Devotional;
  sharedBy: string;
  mine?: string;
}

/** One devotional, a day at a time: the reader's own, or one shared by a link. */
export default function DevotionalReader({ id, shared }: { id: string; shared?: SharedDevotional }) {
  const { t } = useI18n();
  const router = useRouter();
  const [dev, setDev] = useState<Devotional | null | undefined>(shared?.devotional);
  /** whether they have Barnabas, to change it with and to share it */
  const [ai, setAi] = useState(false);
  const [day, setDay] = useState(0);
  const placeKey = `communion.devotional.${id}`;
  const share = useShare(id, dev?.title ?? "");

  useEffect(() => {
    if (shared) return;
    let live = true;
    api<{ devotional: Devotional; ai?: boolean }>(`/api/barnabas/devotionals/${id}`)
      .then((r) => {
        if (!live) return;
        setDev(r.devotional);
        setAi(!!r.ai);
        // open on the day a reminder or their reading plan asked for, or
        // else on the day they were last on
        const asked = Number(new URLSearchParams(window.location.search).get("day")) - 1;
        const kept = Number(window.localStorage.getItem(placeKey));
        const within = (n: number) => Number.isInteger(n) && n >= 0 && n < r.devotional.days.length;
        if (within(asked)) setDay(asked);
        else if (within(kept)) setDay(kept);
      })
      .catch(() => live && setDev(null));
    return () => {
      live = false;
    };
  }, [id, placeKey, shared]);

  const go = (n: number) => {
    setDay(n);
    try {
      window.localStorage.setItem(placeKey, String(n));
    } catch {
      // private mode: the place is simply not kept
    }
    document.getElementById("app-scroll")?.scrollTo({ top: 0 });
  };

  const remove = async () => {
    if (!dev || !window.confirm(t("barnabas.removeConfirm", { title: dev.title }))) return;
    try {
      await api(`/api/barnabas/devotionals/${id}`, { method: "DELETE" });
      window.localStorage.removeItem(placeKey);
      router.replace("/menu/journal/barnabas");
    } catch (e) {
      window.alert((e as Error).message);
    }
  };

  const back = (
    <Link href="/menu/journal/barnabas" className="passage-link back-link">
      ← {t("barnabas.name")}
    </Link>
  );

  if (dev === undefined) {
    return (
      <div>
        {back}
        <p className="cal-hint">{t("common.loading")}</p>
      </div>
    );
  }
  if (dev === null) {
    return (
      <div>
        {back}
        <div className="glass card jr-empty">
          <p>{t("barnabas.gone")}</p>
        </div>
      </div>
    );
  }

  const at = Math.min(day, dev.days.length - 1);
  const d = dev.days[at];
  return (
    <div className="bn">
      {back}
      <h1 className="page-title">{dev.title}</h1>
      {dev.summary && <p className="subtitle">{dev.summary}</p>}
      {(shared?.sharedBy || dev.sharedBy) && (
        <p className="cal-hint bn-from">
          {t("barnabas.sharedLead", { name: shared?.sharedBy || dev.sharedBy || "" })}
        </p>
      )}

      {dev.days.length > 1 && (
        <div className="bn-days" role="group" aria-label={t("barnabas.devotionals")}>
          {dev.days.map((_, i) => (
            <button
              key={i}
              type="button"
              className={`chip${i === at ? " chip-active" : ""}`}
              aria-pressed={i === at}
              onClick={() => go(i)}
            >
              {t("barnabas.day", { n: String(i + 1) })}
            </button>
          ))}
        </div>
      )}

      <article className="glass card bn-day">
        <p className="bn-eyebrow">{t("barnabas.day", { n: String(at + 1) })}</p>
        <h2>{d.title}</h2>

        {d.passage && (
          <section className="bn-passage">
            {d.passageText && <blockquote>{d.passageText}</blockquote>}
            <Link
              href={`/?b=${d.passage.b}&c=${d.passage.c}&v=${d.passage.v}`}
              className="passage-link"
            >
              {refLabel(d.passage, dev.lang)}
              {d.translation ? ` · ${d.translation}` : ""} ›
            </Link>
          </section>
        )}

        {d.reflection && <p className="bn-reflection">{d.reflection}</p>}

        {d.questions.length > 0 && (
          <section>
            <h3>{t("barnabas.questions")}</h3>
            <ol className="bn-questions">
              {d.questions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ol>
          </section>
        )}

        {d.prayer && (
          <section>
            <h3>{t("barnabas.prayer")}</h3>
            <p className="bn-prayer">{d.prayer}</p>
          </section>
        )}
      </article>

      {dev.days.length > 1 && (
        <div className="bn-step">
          <button type="button" className="btn btn-sm" disabled={at === 0} onClick={() => go(at - 1)}>
            ← {t("barnabas.prevDay")}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={at === dev.days.length - 1}
            onClick={() => go(at + 1)}
          >
            {t("barnabas.nextDay")} →
          </button>
        </div>
      )}

      {shared ? (
        <AddShared token={shared.token} mine={shared.mine} />
      ) : (
        <>
          <DevotionalPlan dev={dev} day={at} onGo={go} />
          <div className="bn-actions">
            {ai && (
              <Link href={`/menu/journal/barnabas?d=${dev.id}`} className="rsvp-btn">
                <Icon name="dove" /> {t("barnabas.change")}
              </Link>
            )}
            {ai && share.button}
            <button type="button" className="rsvp-btn danger" onClick={() => void remove()}>
              <Icon name="trash" /> {t("barnabas.remove")}
            </button>
          </div>
          {share.panel}
        </>
      )}
      <p className="ask-hint">{t("barnabas.madeWith")}</p>
    </div>
  );
}
