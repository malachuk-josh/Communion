"use client";

// What a tap on a verse opens, outside study mode: a sheet at the foot of the
// screen for the verse, or the verses, the reader has touched. A colour to lay
// over them, a picture to send, the words to copy — and the ways into the
// study tools, for a reader who has not found the star.
//
// It does not cover the page: the text above it still scrolls, and tapping
// another verse of the chapter adds it to the selection.

import { useState } from "react";
import { createPortal } from "react-dom";
import Icon, { type IconName } from "@/components/Icon";
import VersePicture from "@/components/VersePicture";
import {
  HIGHLIGHT_COLORS,
  HIGHLIGHT_SWATCH,
  type HighlightColor,
} from "@/lib/highlights";
import { useI18n, type MessageKey } from "@/lib/i18n";

export interface StudyDoor {
  icon: IconName;
  label: string;
  open: () => void;
}

export default function VerseSheet({
  title,
  where,
  text,
  color,
  onColor,
  onJournal,
  doors,
  concordance,
  onClose,
}: {
  /** "John 1:4" */
  title: string;
  /** "John 1:4 · KJV", for the copy and the picture */
  where: string;
  text: string;
  /** the colour all the chosen verses share, if they do */
  color: HighlightColor | null;
  onColor: (color: HighlightColor | null) => void;
  /** the verse's page of the journal; absent where there is no account */
  onJournal?: () => void;
  doors: StudyDoor[];
  /** the verse's Hebrew or Greek words, each a way into the concordance */
  concordance?: { words: { num: string; word: string }[]; open: (num: string) => void };
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [picture, setPicture] = useState(false);
  // the concordance is of a word, so its pill first asks which
  const [choosing, setChoosing] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`“${text}” — ${where}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // no clipboard here: nothing to say that would help
    }
  };

  return createPortal(
    <>
      <section className="glass vsheet" aria-label={title}>
        <div className="vsheet-head">
          <h2>{title}</h2>
          <span className="cal-hint">{t("vsheet.more")}</span>
          <button type="button" className="lex-close" onClick={onClose} aria-label={t("common.close")}>
            ✕
          </button>
        </div>

        <div className="vsheet-colors" role="group" aria-label={t("vsheet.highlight")}>
          <span className="cal-label">{t("vsheet.highlight")}</span>
          {HIGHLIGHT_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`vsheet-color${color === c ? " active" : ""}`}
              style={{ background: HIGHLIGHT_SWATCH[c] }}
              aria-pressed={color === c}
              aria-label={t(`vsheet.color.${c}` as MessageKey)}
              onClick={() => onColor(color === c ? null : c)}
            />
          ))}
          <button
            type="button"
            className="vsheet-color vsheet-clear"
            aria-label={t("vsheet.clear")}
            onClick={() => onColor(null)}
          >
            ✕
          </button>
        </div>

        <div className="vsheet-acts">
          <button type="button" className="vsheet-act vsheet-main" onClick={() => setPicture(true)}>
            <Icon name="picture" />
            {t("vsheet.picture")}
          </button>
          <button type="button" className="vsheet-act" onClick={copy}>
            <Icon name={copied ? "check" : "link"} />
            {copied ? t("vsheet.copied") : t("vsheet.copy")}
          </button>
          {onJournal && (
            <button type="button" className="vsheet-act" onClick={onJournal}>
              <Icon name="scroll" />
              {t("reader.journal")}
            </button>
          )}
        </div>

        {(doors.length > 0 || concordance) && (
          <div className="vsheet-doors">
            {doors.map((door) => (
              <button key={door.label} type="button" className="xref-chip" onClick={door.open}>
                <Icon name={door.icon} /> {door.label}
              </button>
            ))}
            {concordance && (
              <button
                type="button"
                className={`xref-chip${choosing ? " active" : ""}`}
                aria-expanded={choosing}
                onClick={() => setChoosing(!choosing)}
              >
                <Icon name="search" /> {t("reader.concPanel")}
              </button>
            )}
          </div>
        )}
        {concordance && choosing && (
          <div className="vsheet-words">
            <span className="cal-label">{t("vsheet.whichWord")}</span>
            <div className="vsheet-doors">
              {concordance.words.map((w) => (
                <button
                  key={w.num}
                  type="button"
                  className="xref-chip"
                  onClick={() => concordance.open(w.num)}
                >
                  {/* the word alone: the text it was cut from can bring its
                      punctuation with it ("; and") */}
                  {w.word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "") || w.num}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>
      {picture && <VersePicture text={text} where={where} onClose={() => setPicture(false)} />}
    </>,
    document.body
  );
}
