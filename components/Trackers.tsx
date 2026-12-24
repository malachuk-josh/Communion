"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Icon, { type IconName } from "@/components/Icon";
import { useI18n } from "@/lib/i18n";
import {
  TRACKER_EVENT,
  dayBefore,
  dayName,
  has,
  pullDays,
  readDays,
  setMark,
  streak,
  thisMonth,
  type TrackDays,
  type TrackKind,
} from "@/lib/tracker";

/**
 * The two daily trackers at the head of My wall. Reading marks itself when
 * the reader scrolls The Word (components/Reader); prayer is ticked here.
 */
export default function Trackers() {
  const { t, lang } = useI18n();
  const [days, setDays] = useState<TrackDays | null>(null);

  useEffect(() => {
    setDays(readDays());
    void pullDays().then(setDays);
    const sync = () => setDays(readDays());
    window.addEventListener(TRACKER_EVENT, sync);
    return () => window.removeEventListener(TRACKER_EVENT, sync);
  }, []);

  if (days === null) return null;
  const today = dayName();
  const prayed = has(days, today, "p");
  const read = has(days, today, "r");

  // the last seven days, oldest first, each under its weekday's letter
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    return {
      day: dayBefore(6 - i),
      letter: new Intl.DateTimeFormat(lang, { weekday: "narrow" }).format(d),
    };
  });

  const card = (
    kind: TrackKind,
    icon: IconName,
    title: string,
    action: React.ReactNode
  ) => {
    const run = streak(days, kind);
    return (
      <div className="glass card trk">
        <div className="trk-head">
          <span className="trk-icon">
            <Icon name={icon} />
          </span>
          <strong>{title}</strong>
          <span className={`trk-streak${run > 0 ? " on" : ""}`}>
            <Icon name="fire" />{" "}
            {run === 1 ? t("trk.streakOne") : t("trk.streak", { count: String(run) })}
          </span>
        </div>
        <div className="trk-week" aria-hidden>
          {week.map((w) => (
            <span key={w.day} className="trk-day">
              <small>{w.letter}</small>
              <i
                className={`${has(days, w.day, kind) ? "on" : ""}${
                  w.day === today ? " today" : ""
                }`}
              />
            </span>
          ))}
        </div>
        <div className="trk-foot">
          <small>{t("trk.month", { count: String(thisMonth(days, kind)) })}</small>
          {action}
        </div>
      </div>
    );
  };

  return (
    <div className="trk-pair">
      {card(
        "r",
        "book",
        t("trk.reading"),
        read ? (
          <span className="trk-done">
            <Icon name="check" /> {t("trk.readToday")}
          </span>
        ) : (
          <Link href="/" className="btn btn-sm btn-primary">
            {t("trk.openWord")}
          </Link>
        )
      )}
      {card(
        "p",
        "prayer",
        t("trk.prayer"),
        <button
          type="button"
          className={`btn btn-sm${prayed ? " trk-checked" : " btn-primary"}`}
          aria-pressed={prayed}
          onClick={() => setMark("p", !prayed)}
        >
          {prayed ? (
            <>
              <Icon name="check" /> {t("trk.prayedToday")}
            </>
          ) : (
            t("trk.markPrayed")
          )}
        </button>
      )}
    </div>
  );
}
