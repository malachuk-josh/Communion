"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AddShared, useShare } from "@/components/BarnabasShare";
import Icon from "@/components/Icon";
import { EditBar, Field, GrowText, Lines, refusal, useLeaveGuard } from "@/components/PieceEdit";
import { getBook } from "@/lib/bible";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import type { SermonEdit } from "@/lib/barnabasEdit";
import {
  SERMON_LIMITS as L,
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

/** What is being written over the sermon, while it is being edited by hand. */
type Draft = Omit<SermonEdit, "base">;

const draftOf = (s: Sermon): Draft => ({
  title: s.title,
  bigIdea: s.bigIdea,
  outline: s.outline.map((p, i) => ({ was: i, text: p.text, subpoints: [...p.subpoints] })),
  illustrations: s.illustrations,
  application: s.application,
  closing: s.closing,
});

/** What a share link hands the reader, in place of one of their own. */
export interface SharedSermon {
  token: string;
  sermon: Sermon;
  sharedBy: string;
  mine?: string;
}

/**
 * A sermon on one page, the outline and its parts: one the reader is
 * preparing, or one shared with them by a link.
 */
export default function SermonReader({ id, shared }: { id: string; shared?: SharedSermon }) {
  const { t } = useI18n();
  const router = useRouter();
  const [sermon, setSermon] = useState<Sermon | null | undefined>(shared?.sermon);
  /** whether they have Barnabas, to work on it with and to share it */
  const [ai, setAi] = useState(false);
  const [copied, setCopied] = useState(false);
  const share = useShare(id, sermon?.title ?? "");
  // editing by hand: the words as they are being rewritten, until saved
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const dirty = !!draft && !!sermon && JSON.stringify(draft) !== JSON.stringify(draftOf(sermon));
  useLeaveGuard(dirty, t("barnabas.editLeave"));

  useEffect(() => {
    if (shared) return;
    let live = true;
    api<{ sermon: Sermon; ai?: boolean }>(`/api/barnabas/sermons/${id}`)
      .then((r) => {
        if (!live) return;
        setSermon(r.sermon);
        setAi(!!r.ai);
      })
      .catch(() => live && setSermon(null));
    return () => {
      live = false;
    };
  }, [id, shared]);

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
      // kept as the server now has it: a hand edit is checked against when
      // the sermon last changed, and this is a change
      const r = await api<{ sermon: Sermon }>(`/api/barnabas/sermons/${id}`, {
        method: "PATCH",
        body: { status },
      });
      setSermon(r.sermon);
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
      const r = await api<{ sermon: Sermon }>(`/api/barnabas/sermons/${id}`, {
        method: "PUT",
        body: { ...draft, base: s.updatedAt } satisfies SermonEdit,
      });
      setSermon(r.sermon);
      setDraft(null);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2400);
    } catch (e) {
      window.alert(refusal(e, t));
    } finally {
      setSaving(false);
    }
  };

  /** Change one point of the outline, in the draft. */
  const setPoint = (i: number, change: Partial<Draft["outline"][number]>) =>
    setDraft((was) =>
      was
        ? { ...was, outline: was.outline.map((p, j) => (j === i ? { ...p, ...change } : p)) }
        : was
    );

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
    <div className={`bn${draft ? " bn-editing" : ""}`}>
      {back}
      {draft ? (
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
      ) : (
        <h1 className="page-title">{s.title}</h1>
      )}
      {(shared?.sharedBy || s.sharedBy) && (
        <p className="cal-hint bn-from">
          {t("barnabas.sharedLead", { name: shared?.sharedBy || s.sharedBy || "" })}
        </p>
      )}

      <div className="bn-sermon-head">
        {shared ? (
          <span className={`bn-status bn-status-${s.status}`}>{t(`barnabas.status.${s.status}`)}</span>
        ) : (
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
        )}
        {s.passages.map((p, i) => (
          <Link key={i} href={`/?b=${p.b}&c=${p.c}&v=${p.v}`} className="passage-link">
            {refLabel(p, s.lang)} ›
          </Link>
        ))}
      </div>

      {draft && (
        <article className="glass card bn-day">
          <section>
            <p className="bn-eyebrow">{t("barnabas.bigIdea")}</p>
            <GrowText
              className="bn-edit-big"
              value={draft.bigIdea}
              max={L.text}
              label={t("barnabas.bigIdea")}
              onChange={(bigIdea) => setDraft({ ...draft, bigIdea })}
            />
          </section>

          <section>
            <h3>{t("barnabas.outline")}</h3>
            <ol className="bn-outline bn-edit-outline">
              {draft.outline.map((p, i) => {
                const old = p.was === null ? undefined : s.outline[p.was];
                return (
                  <li key={i}>
                    <div className="bn-edit-row">
                      <GrowText
                        oneLine
                        className="bn-edit-point"
                        value={p.text}
                        max={L.point}
                        label={t("barnabas.editPoint", { n: String(i + 1) })}
                        onChange={(text) => setPoint(i, { text })}
                      />
                      <button
                        type="button"
                        className="bn-edit-x"
                        aria-label={`${t("barnabas.remove")}: ${t("barnabas.editPoint", { n: String(i + 1) })}`}
                        title={t("barnabas.remove")}
                        onClick={() =>
                          setDraft({ ...draft, outline: draft.outline.filter((_, j) => j !== i) })
                        }
                      >
                        <Icon name="close" />
                      </button>
                    </div>
                    {old?.passage && (
                      <div className="bn-passage">
                        {old.passageText && <blockquote>{old.passageText}</blockquote>}
                        <span className="bn-edit-ref">
                          {refLabel(old.passage, s.lang)}
                          {old.translation ? ` · ${old.translation}` : ""}
                        </span>
                      </div>
                    )}
                    <Lines
                      items={p.subpoints}
                      max={L.subpoint}
                      most={L.subpoints}
                      itemLabel={(n) => t("barnabas.editSub", { n: String(n) })}
                      removeLabel={t("barnabas.remove")}
                      addLabel={t("barnabas.editAddSub")}
                      onChange={(subpoints) => setPoint(i, { subpoints })}
                    />
                  </li>
                );
              })}
            </ol>
            {draft.outline.length < L.points && (
              <button
                type="button"
                className="bn-edit-add bn-edit-add-point"
                onClick={() =>
                  setDraft({
                    ...draft,
                    outline: [...draft.outline, { was: null, text: "", subpoints: [] }],
                  })
                }
              >
                + {t("barnabas.editAddPoint")}
              </button>
            )}
          </section>

          {(["illustrations", "application", "closing"] as const).map((part) => (
            <section key={part}>
              <h3>{t(`barnabas.${part}`)}</h3>
              <GrowText
                value={draft[part]}
                max={L.text}
                label={t(`barnabas.${part}`)}
                onChange={(v) => setDraft({ ...draft, [part]: v })}
              />
            </section>
          ))}
        </article>
      )}

      <article className="glass card bn-day" hidden={!!draft}>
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

      {shared ? (
        <AddShared token={shared.token} mine={shared.mine} />
      ) : draft ? (
        <>
          <p className="cal-hint bn-edit-hint">{t("barnabas.editHintSermon")}</p>
          <EditBar dirty={dirty} saving={saving} onSave={() => void save()} onCancel={cancel} />
        </>
      ) : (
        <>
          {saved && (
            <p className="cal-hint bn-edit-saved" role="status">
              {t("barnabas.editSaved")}
            </p>
          )}
          <div className="bn-actions">
            <button type="button" className="rsvp-btn" onClick={() => setDraft(draftOf(s))}>
              <Icon name="note" /> {t("barnabas.edit")}
            </button>
            {ai && (
              <Link href={`/menu/journal/barnabas?d=${s.id}`} className="rsvp-btn">
                <Icon name="dove" /> {t("barnabas.work")}
              </Link>
            )}
            {ai && share.button}
            <button type="button" className="rsvp-btn" onClick={() => void copy()}>
              <Icon name={copied ? "check" : "clipboard"} />{" "}
              {t(copied ? "common.copied" : "barnabas.copy")}
            </button>
            <button type="button" className="rsvp-btn danger" onClick={() => void remove()}>
              <Icon name="trash" /> {t("barnabas.remove")}
            </button>
          </div>
          {share.panel}
        </>
      )}
      <p className="ask-hint">{t("barnabas.sermonMadeWith")}</p>
    </div>
  );
}
