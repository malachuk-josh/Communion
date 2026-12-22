"use client";

// Highlights: a colour laid over a verse, from the sheet a tap on the verse
// opens (components/VerseSheet). Kept on this device, like the theme and the
// typeface: a mark on the page as this reader sees it.

import { useCallback, useEffect, useState } from "react";
import { readLocal, writeLocal } from "@/lib/storage";

export const HIGHLIGHT_COLORS = ["gold", "blue", "rose", "green"] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

/** What each colour paints: translucent, so it sits on all three themes. */
export const HIGHLIGHT_PAINT: Record<HighlightColor, string> = {
  gold: "rgba(229, 180, 91, 0.34)",
  blue: "rgba(111, 168, 232, 0.34)",
  rose: "rgba(232, 143, 160, 0.34)",
  green: "rgba(143, 207, 156, 0.34)",
};

/** The same colours solid, for the swatches that choose them. */
export const HIGHLIGHT_SWATCH: Record<HighlightColor, string> = {
  gold: "#e5b45b",
  blue: "#6fa8e8",
  rose: "#e88fa0",
  green: "#8fcf9c",
};

const KEY = "communion.highlights";
const EVENT = "communion:highlights";

/** "book:chapter:verse" → colour. */
export type Highlights = Record<string, HighlightColor>;

export const highlightKey = (book: number, ch: number, verse: number) =>
  `${book}:${ch}:${verse}`;

function read(): Highlights {
  try {
    const raw = JSON.parse(readLocal(KEY) ?? "{}") as Record<string, string>;
    const out: Highlights = {};
    for (const [key, color] of Object.entries(raw)) {
      if ((HIGHLIGHT_COLORS as readonly string[]).includes(color)) {
        out[key] = color as HighlightColor;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function useHighlights(): [
  Highlights,
  (keys: string[], color: HighlightColor | null) => void,
] {
  const [marks, setMarks] = useState<Highlights>({});

  useEffect(() => {
    const sync = () => setMarks(read());
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const paint = useCallback((keys: string[], color: HighlightColor | null) => {
    const next = read();
    for (const key of keys) {
      if (color) next[key] = color;
      else delete next[key];
    }
    writeLocal(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [marks, paint];
}
