"use client";

// Today: what Home opens on. One screen to take in at a glance — the verse of
// the day, the plan this reader is walking and where it stands, the days of
// this week they were in the Word, and the two places they go next.
//
// It took the place of a long page of everything there is to read, which now
// has a tab of its own (components/Library).

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import Icon from "@/components/Icon";
import VersePicture from "@/components/VersePicture";
import { getBook } from "@/lib/bible";
import { api } from "@/lib/client";
import { verseOfTheDay } from "@/lib/devotional";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { PLANS, readingHref, readingLabel, type Plan } from "@/lib/plans";
import { dayKey, readingDays } from "@/lib/readingDays";
import { fetchChapter } from "@/lib/scripture";
import { arriveOnTab } from "@/lib/stickyTab";
import { readLocalState } from "@/lib/sync";

interface Walking {
  plan: Plan;
  done: number;
}

/** The first plan this reader has begun and not finished. */
function walking(progress: Record<string, number>): Walking | null {
  for (const plan of PLANS) {
    if (!(plan.id in progress)) continue;
    const done = Number(progress[plan.id]) || 0;
    if (done < plan.days.length) return { plan, done };
  }
  return null;
}

export default function Today() {
  const { lang, t } = useI18n();
  const [name, setName] = useState("");
  const [verse, setVerse] = useState<string | null>(null);
  const [picture, setPicture] = useState(false);
  const [plan, setPlan] = useState<Walking | null>(null);
  const [days, setDays] = useState<string[]>([]);
  const ref = useMemo(() => verseOfTheDay(), []);
  const book = getBook(ref.b);
  const where = `${lang === "es" ? book?.es : book?.en} ${ref.c}:${ref.v}${
    ref.ve ? `–${ref.ve}` : ""
  }`;

  useEffect(() => {
    setDays(readingDays());
    api<{ displayName: string }>("/api/profile")
      .then((p) => setName(p.displayName.trim().split(/\s+/)[0] ?? ""))
      .catch(() => {});
    // local first, as the plans themselves are; then what the account holds
    void readLocalState().then((state) => {
      if (state?.plans) setPlan(walking(state.plans));
    });
    api<{ progress: Record<string, number> }>("/api/plans/progress")
      .then((res) => setPlan(walking(res.progress)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchChapter(lang === "es" ? "valera" : "kjv", ref.b, ref.c)
      .then((json) => {
        const last = ref.ve ?? ref.v;
        setVerse(
          json.verses
            .filter((v) => v.verse >= ref.v && v.verse <= last)
            .map((v) => v.text)
            .join(" ")
        );
      })
      .catch(() => setVerse(null));
  }, [lang, ref]);

  const now = new Date();
  const hour = now.getHours();
  const greeting = t(hour < 12 ? "today.morning" : hour < 18 ? "today.afternoon" : "today.evening");
  const date = now.toLocaleDateString(lang === "es" ? "es" : "en", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  // this week, Sunday first, on the reader's own calendar
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - now.getDay() + i);
    return {
      letter: d.toLocaleDateString(lang === "es" ? "es" : "en", { weekday: "narrow" }),
      read: days.includes(dayKey(d)),
      today: i === now.getDay(),
    };
  });
  const readCount = week.filter((d) => d.read).length;

  const reading = plan ? plan.plan.days[plan.done].readings[0] : null;
  const readingBook = reading ? getBook(reading.b) : undefined;

  return (
    <div className="today">
      <header className="today-head">
        <p className="today-date">{date}</p>
        <h2 className="today-hello">
          {greeting}
          {name ? `, ${name}` : ""}
        </h2>
      </header>

      <section className="glass card today-verse">
        <p className="today-label">{t("discover.votd")}</p>
        {verse === null ? (
          <p className="skeleton">{t("common.loading")}</p>
        ) : (
          <blockquote className="today-verse-text">{verse}</blockquote>
        )}
        <div className="today-verse-foot">
          <span className="today-ref">{where}</span>
          <span className="today-verse-acts">
            {verse && (
              <button type="button" className="share-pill" onClick={() => setPicture(true)}>
                <Icon name="share" /> {t("discover.share")}
              </button>
            )}
            <Link className="btn btn-sm" href={`/?b=${ref.b}&c=${ref.c}&v=${ref.v}`}>
              {t("today.read")}
            </Link>
          </span>
        </div>
      </section>

      <section className="glass card today-plan">
        {plan && reading ? (
          <>
            <div className="today-row">
              <p className="today-label">{t("today.continue")}</p>
              <span className="cal-label">
                {t("today.dayOf", {
                  n: String(plan.done + 1),
                  total: String(plan.plan.days.length),
                })}
              </span>
            </div>
            <h3 className="today-plan-name">{t(`plan.${plan.plan.id}` as MessageKey)}</h3>
            <p className="today-plan-reading">
              {readingLabel(reading, (lang === "es" ? readingBook?.es : readingBook?.en) ?? "")}
            </p>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{ width: `${Math.round((plan.done / plan.plan.days.length) * 100)}%` }}
              />
            </div>
            <Link className="btn today-plan-go" href={readingHref(reading)}>
              {t("today.start")}
            </Link>
          </>
        ) : (
          <>
            <p className="today-label">{t("journal.plans")}</p>
            <p className="today-plan-reading">{t("today.noPlan")}</p>
            <Link className="btn today-plan-go" href="/library#plans">
              {t("today.choosePlan")}
            </Link>
          </>
        )}
      </section>

      <section className="glass card today-week">
        <div className="today-row">
          <p className="today-label">{t("today.week")}</p>
          <span className="today-count">{t("today.daysRead", { n: String(readCount) })}</span>
        </div>
        <div className="today-days" role="img" aria-label={t("today.daysRead", { n: String(readCount) })}>
          {week.map((d, i) => (
            <span key={i} className="today-day">
              <span className={d.today ? "today-day-now" : ""}>{d.letter}</span>
              <span
                className={`today-dot${d.read ? " read" : ""}${d.today ? " now" : ""}`}
              >
                {d.read ? "✓" : ""}
              </span>
            </span>
          ))}
        </div>
      </section>

      <div className="today-links">
        <Link
          className="glass card today-link"
          href="/menu/journal"
          onClick={() => arriveOnTab("journal", "prayer")}
        >
          <strong>{t("today.prayer")}</strong>
          <small>{t("today.prayerHint")}</small>
        </Link>
        <Link className="glass card today-link" href="/library">
          <strong>{t("nav.library")}</strong>
          <small>{t("today.libraryHint")}</small>
        </Link>
      </div>

      {picture && verse && (
        <VersePicture
          text={verse}
          where={`${where} · ${lang === "es" ? "RV1909" : "KJV"}`}
          onClose={() => setPicture(false)}
        />
      )}
    </div>
  );
}
