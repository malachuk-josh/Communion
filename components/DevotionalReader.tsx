"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AddShared, useShare } from "@/components/BarnabasShare";
import DevotionalPlan from "@/components/DevotionalPlan";
import Icon from "@/components/Icon";
import { EditBar, Field, GrowText, Lines, refusal, useLeaveGuard } from "@/components/PieceEdit";
import { getBook } from "@/lib/bible";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import type { DevotionalEdit } from "@/lib/barnabasEdit";
import { DEVOTIONAL_LIMITS as L, type Devotional, type PassageRef } from "@/lib/barnabasTypes";

/** What is being written over the devotional, while it is being edited by hand. */
type Draft = Omit<DevotionalEdit, "base">;

const draftOf = (d: Devotional): Draft => ({
  title: d.title,
  summary: d.summary,
  days: d.days.map((x) => ({
    title: x.title,
    reflection: x.reflection,
    questions: [...x.questions],
    prayer: x.prayer,
  })),
});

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
  // editing by hand: the words as they are being rewritten, until saved
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const dirty = !!draft && !!dev && JSON.stringify(draft) !== JSON.stringify(draftOf(dev));
  useLeaveGuard(dirty, t("barnabas.editLeave"));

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
  const now = draft?.days[at];
  /** Change the day on the screen, in the draft. */
  const setNow = (change: Partial<Draft["days"][number]>) =>
    setDraft((was) =>
      was ? { ...was, days: was.days.map((x, i) => (i === at ? { ...x, ...change } : x)) } : was
    );

  const cancel = () => {
    if (dirty && !window.confirm(t("barnabas.editLeave"))) return;
    setDraft(null);
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.title.trim()) {
      window.alert(t("barnabas.editNeedsTitle"));
      return;
    }
    setSaving(true);
    try {
      const r = await api<{ devotional: Devotional }>(`/api/barnabas/devotionals/${id}`, {
        method: "PUT",
        body: { ...draft, base: dev.updatedAt } satisfies DevotionalEdit,
      });
      setDev(r.devotional);
      setDraft(null);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2400);
    } catch (e) {
      window.alert(refusal(e, t));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`bn${draft ? " bn-editing" : ""}`}>
      {back}
      {draft ? (
        <>
          <Field name={t("barnabas.editTitle")}>
            <GrowText
              oneLine
              className="bn-edit-title"
              value={draft.title}
              max={L.title}
              label={t("barnabas.editTitle")}
              onChange={(title) => setDraft({ ...draft, title })}
            />
          </Field>
          <Field name={t("barnabas.editSummary")}>
            <GrowText
              value={draft.summary}
              max={L.summary}
              label={t("barnabas.editSummary")}
              onChange={(summary) => setDraft({ ...draft, summary })}
            />
          </Field>
        </>
      ) : (
        <>
          <h1 className="page-title">{dev.title}</h1>
          {dev.summary && <p className="subtitle">{dev.summary}</p>}
        </>
      )}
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
        {now ? (
          <GrowText
            oneLine
            className="bn-edit-heading"
            value={now.title}
            max={L.dayTitle}
            label={t("barnabas.editDayTitle")}
            onChange={(title) => setNow({ title })}
          />
        ) : (
          <h2>{d.title}</h2>
        )}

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

        {now ? (
          <>
            <section>
              <h3>{t("barnabas.editReflection")}</h3>
              <GrowText
                value={now.reflection}
                max={L.reflection}
                label={t("barnabas.editReflection")}
                onChange={(reflection) => setNow({ reflection })}
              />
            </section>
            <section>
              <h3>{t("barnabas.questions")}</h3>
              <Lines
                items={now.questions}
                max={L.question}
                most={L.questions}
                itemLabel={(n) => t("barnabas.editQuestion", { n: String(n) })}
                removeLabel={t("barnabas.remove")}
                addLabel={t("barnabas.editAddQuestion")}
                onChange={(questions) => setNow({ questions })}
              />
            </section>
            <section>
              <h3>{t("barnabas.prayer")}</h3>
              <GrowText
                className="bn-edit-prayer"
                value={now.prayer}
                max={L.prayer}
                label={t("barnabas.prayer")}
                onChange={(prayer) => setNow({ prayer })}
              />
            </section>
          </>
        ) : (
          <>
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
          </>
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
      ) : draft ? (
        <>
          <p className="cal-hint bn-edit-hint">{t("barnabas.editHintDevotional")}</p>
          <EditBar dirty={dirty} saving={saving} onSave={() => void save()} onCancel={cancel} />
        </>
      ) : (
        <>
          <DevotionalPlan dev={dev} day={at} onGo={go} />
          {saved && (
            <p className="cal-hint bn-edit-saved" role="status">
              {t("barnabas.editSaved")}
            </p>
          )}
          <div className="bn-actions">
            <button type="button" className="rsvp-btn" onClick={() => setDraft(draftOf(dev))}>
              <Icon name="note" /> {t("barnabas.edit")}
            </button>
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
