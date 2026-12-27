// A devotional or sermon changed by hand: the reader's own words laid over
// what Barnabas wrote with them.
//
// What can be changed is the writing: titles, the reflection, the questions,
// the prayer; a sermon's big idea, its points and what is under them, and its
// three closing parts. Scripture is left as it stands. A passage and its text
// are the app's own, written out word for word, and a hand edit has no way to
// keep them so; a different passage is asked of Barnabas, who looks it up.
//
// No server code here: the pages import the shapes and the limits, and the
// routes import the functions.

import {
  DEVOTIONAL_LIMITS as D,
  SERMON_LIMITS as S,
  type Devotional,
  type OutlinePoint,
  type Sermon,
} from "@/lib/barnabasTypes";

export interface DevotionalEdit {
  /** when the piece was last changed, as the page had it: see `stale` */
  base: number;
  title: string;
  summary: string;
  /** every day, in order; the days themselves are neither added nor removed */
  days: { title: string; reflection: string; questions: string[]; prayer: string }[];
}

export interface SermonEdit {
  base: number;
  title: string;
  bigIdea: string;
  /**
   * The points as they now stand. `was` is where a point stood before, so the
   * verse that belongs to it goes with it; null for one written in by hand.
   */
  outline: { was: number | null; text: string; subpoints: string[] }[];
  illustrations: string;
  application: string;
  closing: string;
}

export type Edited<T> = { ok: true; piece: T } | { ok: false; why: "title" | "stale" | "shape" };

/** One line: no breaks, no doubled spaces. */
const line = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Running text: the writer's paragraphs kept, the ends trimmed. */
const prose = (v: unknown, max: number): string =>
  typeof v === "string"
    ? v.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max)
    : "";

const lines = (v: unknown, each: number, most: number): string[] =>
  Array.isArray(v) ? v.map((x) => line(x, each)).filter(Boolean).slice(0, most) : [];

/**
 * The page's copy is older than the piece: Barnabas, or another screen, has
 * changed it since. Laying the edit over it would undo that unseen.
 */
const stale = (piece: { updatedAt: number }, base: unknown) => piece.updatedAt !== base;

export function editDevotional(d: Devotional, raw: unknown): Edited<Devotional> {
  const e = (raw ?? {}) as Partial<DevotionalEdit>;
  if (!Array.isArray(e.days)) return { ok: false, why: "shape" };
  if (stale(d, e.base) || e.days.length !== d.days.length) return { ok: false, why: "stale" };
  const title = line(e.title, D.title);
  if (!title) return { ok: false, why: "title" };
  return {
    ok: true,
    piece: {
      ...d,
      title,
      summary: prose(e.summary, D.summary),
      days: d.days.map((day, i) => {
        const now = (e.days![i] ?? {}) as Partial<DevotionalEdit["days"][number]>;
        return {
          ...day,
          // a day is found by its title in the reading plan: it keeps one
          title: line(now.title, D.dayTitle) || day.title,
          reflection: prose(now.reflection, D.reflection),
          questions: lines(now.questions, D.question, D.questions),
          prayer: prose(now.prayer, D.prayer),
        };
      }),
    },
  };
}

export function editSermon(s: Sermon, raw: unknown): Edited<Sermon> {
  const e = (raw ?? {}) as Partial<SermonEdit>;
  if (!Array.isArray(e.outline)) return { ok: false, why: "shape" };
  if (stale(s, e.base)) return { ok: false, why: "stale" };
  const title = line(e.title, S.title);
  if (!title) return { ok: false, why: "title" };
  const taken = new Set<number>();
  const outline: OutlinePoint[] = [];
  for (const p of e.outline.slice(0, S.points)) {
    const now = (p ?? {}) as Partial<SermonEdit["outline"][number]>;
    const text = line(now.text, S.point);
    const subpoints = lines(now.subpoints, S.subpoint, S.subpoints);
    // each point's verse is carried once, by the point it belonged to
    const was = now.was;
    const old =
      typeof was === "number" && Number.isInteger(was) && s.outline[was] && !taken.has(was)
        ? s.outline[was]
        : undefined;
    if (old) taken.add(was as number);
    // a point emptied of everything it said is a point taken out
    if (!text && subpoints.length === 0) continue;
    outline.push({
      text,
      subpoints,
      ...(old?.passage ? { passage: old.passage } : {}),
      ...(old?.passageText ? { passageText: old.passageText } : {}),
      ...(old?.translation ? { translation: old.translation } : {}),
    });
  }
  return {
    ok: true,
    piece: {
      ...s,
      title,
      bigIdea: prose(e.bigIdea, S.text),
      outline,
      illustrations: prose(e.illustrations, S.text),
      application: prose(e.application, S.text),
      closing: prose(e.closing, S.text),
    },
  };
}
