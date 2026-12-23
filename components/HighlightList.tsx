"use client";

// The verses this reader has highlighted, under their prayers in the Journal:
// each a link back to its place in The Word, with its colour beside it.

import Link from "next/link";
import { getBook } from "@/lib/bible";
import { HIGHLIGHT_SWATCH, useHighlights } from "@/lib/highlights";
import { useI18n } from "@/lib/i18n";

export default function HighlightList() {
  const { lang, t } = useI18n();
  const [marks] = useHighlights();
  const rows = Object.entries(marks)
    .map(([key, color]) => {
      const [b, c, v] = key.split(":").map(Number);
      return { b, c, v, color };
    })
    .sort((x, y) => x.b - y.b || x.c - y.c || x.v - y.v);

  // Highlights are kept on the account now, as bookmarks were, and listed on
  // the Journal's first tab. These are the ones made on this device without
  // an account, which have nowhere else to be listed.
  if (rows.length === 0) return null;

  return (
    <>
      <div className="section-head">
        <h2>{t("journal.highlights")}</h2>
      </div>
      {rows.length === 0 ? (
        <p className="cal-hint">{t("journal.noHighlights")}</p>
      ) : (
        <div className="hl-list">
          {rows.map((row) => {
            const book = getBook(row.b);
            return (
              <Link
                key={`${row.b}:${row.c}:${row.v}`}
                className="glass search-result hl-row"
                href={`/?b=${row.b}&c=${row.c}&v=${row.v}&from=journal`}
              >
                <span className="hl-dot" style={{ background: HIGHLIGHT_SWATCH[row.color] }} />
                <span className="ref">
                  {lang === "es" ? book?.es : book?.en} {row.c}:{row.v}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
