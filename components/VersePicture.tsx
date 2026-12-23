"use client";

// A verse as a picture, to send or to keep: the words set on a card in one of
// a few plain styles, drawn here on a canvas and handed to the phone's own
// share sheet as an image. Nothing leaves the device until the reader sends it.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import { useI18n, type MessageKey } from "@/lib/i18n";

type Style = "parchment" | "illuminated" | "grey" | "plain";
type Shape = "square" | "story";

const STYLES: Record<Style, { bg: string; ink: string; accent: string; faint: string }> = {
  parchment: { bg: "#f3e8cf", ink: "#2b2112", accent: "#8a5d14", faint: "#c9b88f" },
  illuminated: { bg: "#0b0d1a", ink: "#ece7da", accent: "#e5b45b", faint: "#3a3f5a" },
  grey: { bg: "#1c1c1e", ink: "#f2f2f2", accent: "#c9c9c9", faint: "#48484a" },
  plain: { bg: "#ffffff", ink: "#16171c", accent: "#55565c", faint: "#d7d7db" },
};
const STYLE_ORDER: Style[] = ["parchment", "illuminated", "grey", "plain"];
const SIZE: Record<Shape, [number, number]> = { square: [1080, 1080], story: [1080, 1920] };
const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

/** Break text into lines no wider than the measure, at the current font. */
function wrap(ctx: CanvasRenderingContext2D, text: string, measure: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const tried = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(tried).width > measure) {
      lines.push(line);
      line = word;
    } else {
      line = tried;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function draw(canvas: HTMLCanvasElement, text: string, where: string, style: Style, shape: Shape) {
  const [w, h] = SIZE[shape];
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const look = STYLES[style];
  ctx.fillStyle = look.bg;
  ctx.fillRect(0, 0, w, h);

  // two faint arcs and a small cross at the head, a rule at the foot
  ctx.strokeStyle = look.faint;
  ctx.lineWidth = 3;
  for (const r of [w * 0.46, w * 0.58]) {
    ctx.beginPath();
    ctx.arc(w / 2, -w * 0.14, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = look.accent;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  const top = h * 0.105;
  ctx.beginPath();
  // a Latin cross, not a plus: the bar is narrower than the upright is tall
  // and sits a third of the way down. The same 104 tall, so the words below
  // keep their room.
  ctx.moveTo(w / 2, top);
  ctx.lineTo(w / 2, top + 104);
  ctx.moveTo(w / 2 - 31, top + 33);
  ctx.lineTo(w / 2 + 31, top + 33);
  ctx.stroke();
  ctx.strokeStyle = look.faint;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.12, h - 150);
  ctx.lineTo(w * 0.88, h - 150);
  ctx.stroke();

  // the words: as large as fits the room between the cross and the rule
  const measure = w * 0.8;
  const roomTop = top + 104 + 70;
  const room = h - 150 - 150 - roomTop;
  ctx.fillStyle = look.ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  let size = 84;
  let lines: string[] = [];
  for (; size >= 26; size -= 2) {
    ctx.font = `${size}px ${SERIF}`;
    lines = wrap(ctx, text, measure);
    if (lines.length * size * 1.3 <= room) break;
  }
  const leading = size * 1.3;
  const block = lines.length * leading;
  let y = roomTop + (room - block) / 2 + size;
  for (const line of lines) {
    ctx.fillText(line, w / 2, y);
    y += leading;
  }

  // where it is from, spaced out in small capitals
  ctx.fillStyle = look.accent;
  ctx.font = `600 34px ${SANS}`;
  const label = where.toUpperCase().split("").join("\u200a\u200a");
  ctx.fillText(label, w / 2, y + 44);

  ctx.fillStyle = look.accent;
  ctx.font = `600 40px ${SERIF}`;
  ctx.fillText("Communion", w / 2, h - 84);
}

export default function VersePicture({
  text,
  where,
  onText,
  onClose,
}: {
  text: string;
  /** "John 1:4 · KJV" */
  where: string;
  /** the share this replaced, as words; where given, a third button */
  onText?: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [style, setStyle] = useState<Style>("parchment");
  const [shape, setShape] = useState<Shape>("square");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (canvas.current) draw(canvas.current, text, where, style, shape);
  }, [text, where, style, shape]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);

  const file = (): Promise<File | null> =>
    new Promise((resolve) => {
      const el = canvas.current;
      if (!el) return resolve(null);
      el.toBlob(
        (blob) =>
          resolve(blob ? new File([blob], "communion-verse.png", { type: "image/png" }) : null),
        "image/png"
      );
    });

  const save = async () => {
    const made = await file();
    if (!made) return;
    const url = URL.createObjectURL(made);
    const a = document.createElement("a");
    a.href = url;
    a.download = made.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setNote(t("vpic.saved"));
  };

  const share = async () => {
    const made = await file();
    if (!made) return;
    try {
      if (navigator.canShare?.({ files: [made] })) {
        await navigator.share({ files: [made] });
        return;
      }
    } catch {
      return; // the share sheet was closed
    }
    // a browser that cannot share a file: saving it is what is left
    await save();
  };

  return createPortal(
    <div className="modal-overlay over-panel" onClick={onClose}>
      <div
        className="glass modal vpic"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vpic-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mh-head">
          <h2 id="vpic-title">
            <Icon name="picture" /> {t("vpic.title")}
          </h2>
          <button type="button" className="lex-close" onClick={onClose} aria-label={t("common.close")}>
            ✕
          </button>
        </div>
        <canvas
          ref={canvas}
          className={`vpic-canvas vpic-${shape}`}
          role="img"
          aria-label={`${text} ${where}`}
        />
        <div className="vpic-styles" role="group" aria-label={t("vpic.style")}>
          {STYLE_ORDER.map((s) => (
            <button
              key={s}
              type="button"
              className={`vpic-style${style === s ? " active" : ""}`}
              style={{ background: STYLES[s].bg, color: STYLES[s].ink }}
              aria-pressed={style === s}
              aria-label={t(`vpic.style.${s}` as MessageKey)}
              onClick={() => setStyle(s)}
            >
              Aa
            </button>
          ))}
        </div>
        <div className="lang-toggle vpic-shapes" role="group" aria-label={t("vpic.shape")}>
          {(["square", "story"] as Shape[]).map((s) => (
            <button
              key={s}
              type="button"
              className={shape === s ? "active" : ""}
              aria-pressed={shape === s}
              onClick={() => setShape(s)}
            >
              {t(`vpic.shape.${s}` as MessageKey)}
            </button>
          ))}
        </div>
        {note && <p className="cal-hint vpic-note">{note}</p>}
        <div className="share-actions">
          <button type="button" className="btn" onClick={save}>
            <Icon name="download" /> {t("vpic.save")}
          </button>
          <button type="button" className="btn btn-primary" onClick={share}>
            <Icon name="share" /> {t("vpic.share")}
          </button>
        </div>
        {onText && (
          <button type="button" className="btn btn-sm vpic-text" onClick={onText}>
            {t("vpic.text")}
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}
