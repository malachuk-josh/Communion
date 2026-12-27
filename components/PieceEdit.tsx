"use client";

// The parts a devotional and a sermon share when they are edited by hand:
// a field that grows with what is written in it, a list of one-line entries
// that can be added to and taken from, the bar that saves or cancels, and
// the guard that stops unsaved work being walked away from.

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import Icon from "@/components/Icon";
import { useI18n } from "@/lib/i18n";

/**
 * A text field as tall as what is in it. `oneLine` is for a title, a question
 * or a point: it wraps on a narrow screen, where an input would run off the
 * side, but Return does not break it.
 */
export function GrowText({
  value,
  onChange,
  label,
  max,
  oneLine,
  className = "",
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  /** read out for the field; shown above it by `Field`, not here */
  label: string;
  max: number;
  oneLine?: boolean;
  className?: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // measured by letting it fall to its natural height, which for a moment
    // shortens the page: the place the reader has scrolled to is put back
    const box = el.closest<HTMLElement>("#app-scroll");
    const at = box?.scrollTop;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
    if (box && at !== undefined && box.scrollTop !== at) box.scrollTop = at;
  }, [value]);
  return (
    <textarea
      ref={ref}
      className={`bn-edit-text ${className}`.trim()}
      rows={oneLine ? 1 : 3}
      value={value}
      maxLength={max}
      aria-label={label}
      placeholder={placeholder}
      autoFocus={autoFocus}
      onChange={(e) => onChange(oneLine ? e.target.value.replace(/\n/g, " ") : e.target.value)}
      onKeyDown={oneLine ? (e) => e.key === "Enter" && e.preventDefault() : undefined}
    />
  );
}

/** A field under its name. */
export function Field({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="bn-edit-field">
      <p className="bn-edit-name">{name}</p>
      {children}
    </div>
  );
}

/** One-line entries, each with a way to take it out, and a way to add one. */
export function Lines({
  items,
  onChange,
  max,
  most,
  itemLabel,
  removeLabel,
  addLabel,
}: {
  items: string[];
  onChange: (items: string[]) => void;
  /** the longest one entry may be */
  max: number;
  /** how many there may be */
  most: number;
  itemLabel: (n: number) => string;
  removeLabel: string;
  addLabel: string;
}) {
  // the one just added is where the writing goes next
  const added = useRef(false);
  useEffect(() => {
    added.current = false;
  });
  return (
    <div className="bn-edit-lines">
      {items.map((item, i) => (
        <div className="bn-edit-row" key={i}>
          <GrowText
            oneLine
            value={item}
            max={max}
            label={itemLabel(i + 1)}
            autoFocus={added.current && i === items.length - 1}
            onChange={(v) => onChange(items.map((x, j) => (j === i ? v : x)))}
          />
          <button
            type="button"
            className="bn-edit-x"
            aria-label={`${removeLabel}: ${itemLabel(i + 1)}`}
            title={removeLabel}
            onClick={() => onChange(items.filter((_, j) => j !== i))}
          >
            <Icon name="close" />
          </button>
        </div>
      ))}
      {items.length < most && (
        <button
          type="button"
          className="bn-edit-add"
          onClick={() => {
            added.current = true;
            onChange([...items, ""]);
          }}
        >
          + {addLabel}
        </button>
      )}
    </div>
  );
}

/** Save or cancel, kept in reach at the foot of the screen. */
export function EditBar({
  dirty,
  saving,
  onSave,
  onCancel,
}: {
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="bn-edit-bar">
      <button type="button" className="btn btn-sm" disabled={saving} onClick={onCancel}>
        {t("common.cancel")}
      </button>
      <button
        type="button"
        className="btn btn-primary btn-sm"
        disabled={saving || !dirty}
        onClick={onSave}
      >
        {t(saving ? "barnabas.editSaving" : "common.save")}
      </button>
    </div>
  );
}

/**
 * While there is unsaved work: ask before a link is followed away from it,
 * and before the page is closed or reloaded. A link is caught on the way down
 * to it, so the app's own navigation never starts.
 */
export function useLeaveGuard(on: boolean, message: string) {
  useEffect(() => {
    if (!on) return;
    const unload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]");
      if (!a || a.getAttribute("target") === "_blank") return;
      if (window.confirm(message)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", click, true);
    };
  }, [on, message]);
}

/** The words for why a save was refused. */
export function refusal(e: unknown, t: ReturnType<typeof useI18n>["t"]): string {
  const why = (e as Error)?.message;
  if (why === "stale") return t("barnabas.editStale");
  if (why === "title") return t("barnabas.editNeedsTitle");
  return why || t("barnabas.editFailed");
}
