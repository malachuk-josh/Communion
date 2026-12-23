"use client";

// One verse to a line, or the text set as paragraphs: how The Word is laid
// out. Study mode used to give the first and plain reading the second; with
// one way of reading, it is a setting, kept on the device like the typeface.

import { readLocal, writeLocal } from "@/lib/storage";

export const VERSE_LINES_KEY = "communion.verseLines";
export const VERSE_LINES_CHANGED = "communion:verse-lines";

export function readVerseLines(): boolean {
  try {
    return readLocal(VERSE_LINES_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeVerseLines(on: boolean): void {
  try {
    writeLocal(VERSE_LINES_KEY, on ? "1" : "0");
  } catch {
    // the choice just won't outlive this visit
  }
  window.dispatchEvent(new Event(VERSE_LINES_CHANGED));
}
