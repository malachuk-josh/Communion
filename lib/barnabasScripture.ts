// Scripture for Barnabas, read from the text the app ships.
//
// He never quotes from memory. A passage he means to use is read here first,
// and a passage written into a devotional is written from here, whatever he
// sent — so a quotation cannot drift from the text the reader will find when
// they open the chapter. English is the King James Version and Spanish the
// Reina-Valera 1909: the two the app holds whole and that are nobody's to
// license.

import { readFile } from "fs/promises";
import path from "path";
import { BOOKS, getBook, type Book } from "@/lib/bible";
import { DEVOTIONAL_LIMITS, type PassageRef } from "@/lib/barnabasTypes";

type BookFile = Record<string, [number, string][]>;

const TEXT = {
  en: { id: "kjv", abbrev: "KJV" },
  es: { id: "valera", abbrev: "RV1909" },
} as const;
export type ScriptureLang = keyof typeof TEXT;

const cache = new Map<string, BookFile>();

async function bookFile(lang: ScriptureLang, nr: number): Promise<BookFile | null> {
  const key = `${lang}:${nr}`;
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const file = JSON.parse(
      await readFile(
        path.join(process.cwd(), "public", "bible", TEXT[lang].id, `${nr}.json`),
        "utf8"
      )
    ) as BookFile;
    cache.set(key, file);
    return file;
  } catch {
    return null;
  }
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");

/** Names people use that the list of books does not spell that way. */
const ALSO: Record<string, number> = {
  psalm: 19,
  salmo: 19,
  songofsongs: 22,
  canticles: 22,
  cantares: 22,
  revelations: 66,
  apocalipsis: 66,
};

/** A book by its name in either language, or by a clear beginning of it. */
export function findBook(name: string): Book | null {
  const want = plain(name);
  if (!want) return null;
  if (ALSO[want]) return getBook(ALSO[want]) ?? null;
  const exact = BOOKS.find((b) => plain(b.en) === want || plain(b.es) === want);
  if (exact) return exact;
  if (want.length < 3) return null;
  const starts = BOOKS.filter(
    (b) => plain(b.en).startsWith(want) || plain(b.es).startsWith(want)
  );
  return starts.length === 1 ? starts[0] : null;
}

export function refLabel(ref: PassageRef, lang: ScriptureLang): string {
  const book = getBook(ref.b);
  const name = book ? (lang === "es" ? book.es : book.en) : "";
  return `${name} ${ref.c}:${ref.v}${ref.end > ref.v ? `-${ref.end}` : ""}`;
}

export interface Read {
  ref: PassageRef;
  label: string;
  translation: string;
  verses: { v: number; text: string }[];
}

/**
 * A passage inside one chapter. With no verses given, the whole chapter.
 * Null when there is no such book, chapter or verse.
 */
export async function readPassage(
  lang: ScriptureLang,
  bookName: string,
  chapter: number,
  from?: number,
  to?: number
): Promise<Read | null> {
  const book = findBook(bookName);
  if (!book || !Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters) return null;
  const rows = (await bookFile(lang, book.nr))?.[String(chapter)];
  if (!rows?.length) return null;
  const first = from ?? rows[0][0];
  const last = to ?? (from ? from : rows[rows.length - 1][0]);
  if (!Number.isInteger(first) || !Number.isInteger(last) || last < first) return null;
  const verses = rows
    .filter(([v]) => v >= first && v <= last)
    .map(([v, text]) => ({ v, text: text.trim() }));
  if (!verses.length) return null;
  const ref = { b: book.nr, c: chapter, v: verses[0].v, end: verses[verses.length - 1].v };
  return { ref, label: refLabel(ref, lang), translation: TEXT[lang].abbrev, verses };
}

/** The words to write out under a day's passage, when it is short enough to. */
export function quoteOf(read: Read): string | undefined {
  if (read.verses.length > DEVOTIONAL_LIMITS.quoteVerses) return undefined;
  return read.verses.map((x) => x.text).join(" ");
}
