// What a shared devotional or sermon says about itself to whatever unfurls its
// link: a messaging app, a social feed, a search engine. Without this every
// shared link looked like any other link to the app.
//
// No React and no client code: the page's metadata and the picture's route
// both read it on the server.

import { getBook } from "@/lib/bible";
import type { PassageRef, SharedPiece } from "@/lib/barnabasTypes";

export interface PiecePreview {
  kind: SharedPiece["kind"];
  lang: "en" | "es";
  title: string;
  /** the small line above the title: what it is, and how long or from where */
  label: string;
  /** a sentence on it: the devotional's summary, the sermon's big idea */
  line: string;
  /** "Shared by …", when a name was given */
  by: string;
  /** that it was built with Barnabas AI */
  made: string;
  /** changes when the piece does, so a changed piece is a fresh picture */
  version: number;
}

const ref = (p: PassageRef, lang: "en" | "es"): string => {
  const book = getBook(p.b);
  if (!book) return "";
  return `${lang === "es" ? book.es : book.en} ${p.c}:${p.v}${p.end > p.v ? `-${p.end}` : ""}`;
};

export function previewOf(shared: SharedPiece): PiecePreview {
  const es = (shared.kind === "sermon" ? shared.sermon.lang : shared.devotional.lang) === "es";
  const lang = es ? "es" : "en";
  const by = shared.sharedBy
    ? `${es ? "Compartido por" : "Shared by"} ${shared.sharedBy}`
    : "";
  const made = es ? "Preparado con Barnabas AI" : "Built with Barnabas AI";
  if (shared.kind === "sermon") {
    const s = shared.sermon;
    const refs = s.passages.map((p) => ref(p, lang)).filter(Boolean).slice(0, 2).join("; ");
    return {
      kind: "sermon",
      lang,
      title: s.title,
      label: [es ? "Sermón" : "Sermon", refs].filter(Boolean).join(" · "),
      line: s.bigIdea,
      by,
      made,
      version: s.updatedAt ?? 0,
    };
  }
  const d = shared.devotional;
  const n = d.days.length;
  const days = es ? `${n} ${n === 1 ? "día" : "días"}` : `${n} ${n === 1 ? "day" : "days"}`;
  return {
    kind: "devotional",
    lang,
    title: d.title,
    label: `${es ? "Devocional" : "Devotional"} · ${days}`,
    line: d.summary,
    by,
    made,
    version: d.updatedAt ?? 0,
  };
}

/** A sentence for the link's description when the piece has none of its own. */
export function fallbackLine(p: PiecePreview): string {
  if (p.lang === "es") {
    return p.kind === "sermon"
      ? "Un sermón preparado con Barnabas en Communion."
      : "Un devocional preparado con Barnabas en Communion.";
  }
  return p.kind === "sermon"
    ? "A sermon built with Barnabas in Communion."
    : "A devotional built with Barnabas in Communion.";
}
