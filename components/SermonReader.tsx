"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import { getBook } from "@/lib/bible";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import {
  SERMON_STATUSES,
  type PassageRef,
  type Sermon,
  type SermonStatus,
} from "@/lib/barnabasTypes";

function refLabel(ref: PassageRef, lang: "en" | "es"): string {
  const book = getBook(ref.b);
  const name = book ? (lang === "es" ? book.es : book.en) : "";
  return `${name} ${ref.c}:${ref.v}${ref.end > ref.v ? `-${ref.end}` : ""}`;
}

/** A sermon the reader is preparing: the outline and its parts, on one page. */
export default function SermonReader({ id }: { id: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [sermon, setSermon] = useState<Sermon | null | undefined>(undefined);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    api<{ sermon: Sermon }>(`/api/barnabas/sermons/${id}`)
      .then((r) => live && setSermon(r.sermon))
      .catch(() => live && setSermon(null));
    return () => {
      live = false;
    };
  }, [id]);

  const back = (
    <Link href="/menu/journal/barnabas" className="passage-link back-link">
      ← {t("barnabas.name")}
    </Link>
  );

  if (sermon === undefined) {
    return (
      <div>
        {back}
        <p className="cal-hint">{t("common.loading")}</p>
      </div>
    );
  }
  if (sermon === null) {
    return (
      <div>
        {back}
        <div className="glass card jr-empty">
          <p>{t("barnabas.sermonGone")}</p>
        </div>
      </div>
    );
  }

  const s = sermon;
  const setStatus = async (status: SermonStatus) => {
    const before = s.status;
    setSermon({ ...s, status });
    try {
      await api(`/api/barnabas/sermons/${id}`, { method: "PATCH", body: { status } });
    } catch (e) {
      setSermon({ ...s, status: before });
      window.alert((e as Error).message);
    }
  };

  const remove = async () => {
    if (!window.confirm(t("barnabas.removeConfirm", { title: s.title }))) return;
    try {
      await api(`/api/barnabas/sermons/${id}`, { method: "DELETE" });
      router.replace("/menu/journal/barnabas");
    } catch (e) {
      window.alert((e as Error).message);
    }
  };

  /** The whole sermon as plain text, to take into notes or a document. */
  const asText = () => {
    const out: string[] = [s.title];
    if (s.passages.length) out.push(s.passages.map((p) => refLabel(p, s.lang)).join("; "));
    if (s.bigIdea) out.push("", t("barnabas.bigIdea").toUpperCase(), s.bigIdea);
    if (s.outline.length) {
      out.push("", t("barnabas.outline").toUpperCase());
      s.outline.forEach((p, i) => {
        out.push(`${i + 1}. ${p.text}${p.passage ? ` (${refLabel(p.passage, s.lang)})` : ""}`);
        if (p.passageText) out.push(`   “${p.passageText}”${p.translation ? ` (${p.translation})` : ""}`);
        for (const sub of p.subpoints) out.push(`   - ${sub}`);
      });
    }
    if (s.illustrations) out.push("", t("barnabas.illustrations").toUpperCase(), s.illustrations);
    if (s.application) out.push("", t("barnabas.application").toUpperCase(), s.application);
    if (s.closing) out.push("", t("barnabas.closing").toUpperCase(), s.closing);
    return out.join("\n");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(asText());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // no clipboard here: nothing is lost, the page is still the sermon
    }
  };

  const empty =
    !s.bigIdea && !s.outline.length && !s.illustrations && !s.application && !s.closing;

  return (
    <div className="bn">
      {back}
      <h1 className="page-title">{s.title}</h1>

      <div className="bn-sermon-head">
        <label className="bn-status-pick">
          <select
            className={`bn-status bn-status-${s.status}`}
            value={s.status}
            aria-label={t("barnabas.statusLabel")}
            onChange={(e) => void setStatus(e.target.value as SermonStatus)}
          >
            {SERMON_STATUSES.map((x) => (
              <option key={x} value={x}>
                {t(`barnabas.status.${x}`)}
              </option>
            ))}
          </select>
        </label>
        {s.passages.map((p, i) => (
          <Link key={i} href={`/?b=${p.b}&c=${p.c}&v=${p.v}`} className="passage-link">
            {refLabel(p, s.lang)} ›
          </Link>
        ))}
      </div>

      <article className="glass card bn-day">
        {empty && <p className="cal-hint">{t("barnabas.sermonEmpty")}</p>}

        {s.bigIdea && (
          <section>
            <p className="bn-eyebrow">{t("barnabas.bigIdea")}</p>
            <p className="bn-big">{s.bigIdea}</p>
          </section>
        )}

        {s.outline.length > 0 && (
          <section>
            <h3>{t("barnabas.outline")}</h3>
            <ol className="bn-outline">
              {s.outline.map((p, i) => (
                <li key={i}>
                  <p className="bn-point">{p.text}</p>
                  {p.passage && (
                    <div className="bn-passage">
                      {p.passageText && <blockquote>{p.passageText}</blockquote>}
                      <Link
                        href={`/?b=${p.passage.b}&c=${p.passage.c}&v=${p.passage.v}`}
                        className="passage-link"
                      >
                        {refLabel(p.passage, s.lang)}
                        {p.translation ? ` · ${p.translation}` : ""} ›
                      </Link>
                    </div>
                  )}
                  {p.subpoints.length > 0 && (
                    <ul>
                      {p.subpoints.map((sub, j) => (
                        <li key={j}>{sub}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {s.illustrations && (
          <section>
            <h3>{t("barnabas.illustrations")}</h3>
            <p className="bn-reflection">{s.illustrations}</p>
          </section>
        )}
        {s.application && (
          <section>
            <h3>{t("barnabas.application")}</h3>
            <p className="bn-reflection">{s.application}</p>
          </section>
        )}
        {s.closing && (
          <section>
            <h3>{t("barnabas.closing")}</h3>
            <p className="bn-reflection">{s.closing}</p>
          </section>
        )}
      </article>

      <div className="bn-actions">
        <Link href={`/menu/journal/barnabas?d=${s.id}`} className="rsvp-btn">
          <Icon name="dove" /> {t("barnabas.work")}
        </Link>
        <button type="button" className="rsvp-btn" onClick={() => void copy()}>
          <Icon name={copied ? "check" : "clipboard"} />{" "}
          {t(copied ? "common.copied" : "barnabas.copy")}
        </button>
        <button type="button" className="rsvp-btn danger" onClick={() => void remove()}>
          <Icon name="trash" /> {t("barnabas.remove")}
        </button>
      </div>
      <p className="ask-hint">{t("barnabas.sermonMadeWith")}</p>
    </div>
  );
}
