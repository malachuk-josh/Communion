// The Book of Enoch for the Bookshelf: a retelling in modern English, verse
// for verse, of R. H. Charles's translation (1917), written out here as
// Markdown rather than read from a typeset edition as the other books are.
// Its cover is William Blake's lithograph "Enoch" (1806–7; The Metropolitan
// Museum of Art, public domain), cropped, toned and framed: scripts/enoch/cover.jpg.
//
//   node scripts/build-enoch.mjs           check every chapter, then write
//                                          public/books/book-of-enoch
//   node scripts/build-enoch.mjs --check   check only (all the files, or the
//                                          ones named after it)
//   node scripts/build-enoch.mjs --ref "Genesis 6:1–4; Jude 6"
//                                          the King James text of references,
//                                          to see that one says what it should
//
// The text is in scripts/enoch/, one file for the note and one for each of
// Enoch's five books, in the order they are read:
//
//   # The Book of the Watchers           a book: its own page in the contents,
//   Paragraphs about it.                 with the paragraphs under its title
//
//   ## 6 | The Watchers swear an oath    a chapter, its number and its title
//
//   {1} A verse of prose. {2} Another.   a paragraph; {n} is verse n
//
//   > {4} A line of verse,               verse, a line to a line; a ">" alone
//   > and the line after it.             between two lines starts a new stanza
//   >
//   > {5} The next stanza.
//
//   ### The Deluge                       a heading inside a long chapter
//
// *Words in asterisks* are italic, and **in two** bold.
//
// Its cross references are this edition's, not Charles's: Bible references
// in square brackets after the verse they go with, "[Genesis 6:1–4; Jude 6]",
// each a full book name, a chapter and its verses, as the reader makes into
// buttons (lib/bookshelf's readRefs). The build refuses one that names a
// book, chapter or verse the King James Bible does not have.
//
// Its pictures, one engraving at the head of every chapter and a plate on
// each of the five books' own pages, are made by the book's owner from the
// prompts in scripts/enoch/pictures.md and put in scripts/enoch/pictures/,
// named as that list names them (enoch-006.jpg, enoch-book-2.png). They are
// not committed — they are the originals, at full size — only what the
// build makes of them under public/books is. A picture not there yet is
// simply not in the book; the list's "Shows:" line is each one's
// description for screen readers. Every chapter must number its verses from
// {1} without a gap, and end on the verse Charles's chapter ends on (LAST,
// below); nothing of Charles's critical marks may be left in it.

import { existsSync, readdirSync, readFileSync, rmSync } from "fs";
import path from "path";
import { BOOKS } from "../lib/bible.ts";
import { writeBook } from "./book/write.mjs";

const DIR = path.join(process.cwd(), "scripts", "enoch");
const SLUG = "book-of-enoch";

/**
 * The last verse of each chapter in Charles's numbering, chapters 1 to 108,
 * read from his 1917 text (the Global Grey printing of it) and checked by
 * hand where that printing drops a verse number: 10:22, 74:17, 89:77.
 */
const LAST = [
  9, 3, 1, 1, 9, 8, 6, 4, 11, 22, 2, 6, 10, 25, 12, 4, 8, 16, 3, 8,
  10, 14, 4, 6, 7, 6, 5, 3, 2, 3, 3, 6, 4, 3, 1, 4, 5, 6, 14, 10,
  9, 3, 4, 1, 6, 8, 4, 10, 4, 5, 5, 9, 7, 10, 4, 8, 3, 6, 3, 25,
  13, 16, 12, 2, 12, 3, 13, 5, 29, 4, 17, 37, 8, 17, 9, 14, 8, 17, 6, 8,
  10, 20, 11, 6, 10, 6, 4, 3, 77, 42, 19, 5, 14, 11, 7, 8, 10, 16, 16, 13,
  9, 11, 15, 13, 2, 19, 3, 15,
];

const MARKS = /[⌈⌉†‡]|\[\[|\]\]|\. \. \./;

// ---- the cross references -----------------------------------------------------

const kjv = new Map();
/** A book of the King James Bible: its chapters, each a list of [verse, text]. */
function bookText(nr) {
  if (!kjv.has(nr)) {
    kjv.set(nr, JSON.parse(readFileSync(path.join(process.cwd(), "public", "bible", "kjv", `${nr}.json`), "utf8")));
  }
  return kjv.get(nr);
}

/**
 * One reference read, or why it cannot be: "Genesis 6:1–4", "Psalm 104:19",
 * "Matthew 25:31, 46", "Jude 14–15" (a one-chapter book's numbers are its
 * verses), "Ezekiel 1" (a whole chapter).
 */
function readRef(piece) {
  const m = piece.match(/^((?:[1-3] )?[A-Z][A-Za-z]*(?: (?:of )?[A-Z][a-z]+)*) (\d+)(?:[–-](\d+))?(?::(\d+)(?:[–-](\d+))?((?:, \d+(?:[–-]\d+)?)*))?$/);
  if (!m) return { error: "not read as a reference" };
  const name = m[1] === "Psalm" ? "Psalms" : m[1];
  const book = BOOKS.find((b) => b.en === name);
  if (!book) return { error: `no book "${m[1]}"` };
  let [c, cEnd, v, vEnd, more] = [Number(m[2]), m[3] && Number(m[3]), m[4] && Number(m[4]), m[5] && Number(m[5]), m[6]];
  if (book.chapters === 1 && !v) {
    // "Jude 14–15": verses 14 to 15 of its one chapter
    [v, vEnd, c, cEnd] = [c, cEnd, 1, undefined];
  }
  const text = bookText(book.nr);
  const last = cEnd ?? c;
  if (c < 1 || last > book.chapters || (cEnd && cEnd <= c)) return { error: "no such chapter" };
  const verses = (n) => text[String(n)] ?? [];
  // "31, 46" and "31, 40–46": further verses of the same chapter
  const extra = [...(more ?? "").matchAll(/(\d+)(?:[–-](\d+))?/g)].flatMap(([, a, b]) =>
    Array.from({ length: (b ? Number(b) : Number(a)) - Number(a) + 1 }, (_, i) => Number(a) + i)
  );
  const all = [v, vEnd, ...extra].filter(Boolean);
  if (all.some((n) => n > verses(c).length) || (vEnd && vEnd <= v)) return { error: "no such verse" };
  const shown = v
    ? verses(c).filter(([n]) => (n >= v && n <= (vEnd || v)) || extra.includes(n))
    : verses(c).slice(0, 2);
  return { book, c, v, text: shown.map(([n, t]) => `${n} ${t}`).join(" ") };
}

/** Every bracketed reference in a run of text, and what is wrong with any. */
function refsIn(text) {
  const found = [];
  for (const [, inside] of text.matchAll(/\[([^\]]+)\]/g)) {
    for (const piece of inside.split(/;\s*/)) found.push({ piece, ...readRef(piece.trim()) });
  }
  return found;
}

if (process.argv[2] === "--ref") {
  for (const r of refsIn(`[${process.argv.slice(3).join(" ")}]`)) {
    console.log(r.error ? `✗ ${r.piece}: ${r.error}` : `${r.piece}\n  ${r.text}\n`);
  }
  process.exit(0);
}

/** The Markdown's inline marks as the shelf's: verse numbers and italics. */
const inline = (s) =>
  s
    .replace(/\{(\d+)\}\s*/g, "<sup>$1</sup>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/\*([^*]+)\*/g, "<i>$1</i>")
    .replace(/\s+/g, " ")
    .trim();

/**
 * One file read into its parts, with what is wrong with it. A book of Enoch
 * may run on into the next file (the Parables are two): `group` is the book
 * the file before it ended in.
 */
function readFile(file, group = null) {
  const name = path.basename(file);
  const lines = readFileSync(file, "utf8").replace(/\r/g, "").split("\n");
  const parts = [];
  const problems = [];
  let part = null;
  let block = [];

  const flush = () => {
    if (!block.length || !part) {
      block = [];
      return;
    }
    if (block.every((l) => l.startsWith(">"))) {
      const stanzas = [[]];
      for (const l of block) {
        const line = l.replace(/^>\s?/, "");
        if (!line.trim()) {
          if (stanzas[stanzas.length - 1].length) stanzas.push([]);
        } else stanzas[stanzas.length - 1].push(inline(line));
      }
      part.blocks.push({ kind: "v", stanzas: stanzas.filter((s) => s.length) });
    } else if (block.some((l) => l.startsWith(">"))) {
      problems.push(`${name}: ${part.title}: a paragraph mixes verse (">") and prose: "${block[0].slice(0, 60)}"`);
    } else {
      part.blocks.push({ kind: "p", text: inline(block.join(" ")) });
    }
    block = [];
  };

  for (const raw of lines) {
    const l = raw.trimEnd();
    const book = l.match(/^# (.+)$/);
    const chapter = l.match(/^## (\d+) \| (.+)$/);
    const section = l.match(/^### (.+)$/);
    if (book) {
      flush();
      group = book[1].trim();
      // the note stands alone; a book of Enoch is a group, and its own page
      const note = name.startsWith("00");
      part = note
        ? { id: "note", title: group, blocks: [] }
        : { id: slugOf(group), group, title: group, blocks: [] };
      if (note) group = null;
      parts.push(part);
    } else if (chapter) {
      flush();
      const n = Number(chapter[1]);
      part = {
        id: String(n).padStart(3, "0"),
        n,
        label: `Chapter ${n}`,
        ...(group ? { group } : {}),
        title: chapter[2].trim(),
        blocks: [],
      };
      parts.push(part);
    } else if (/^#{1,3} /.test(l) && !section) {
      problems.push(`${name}: a heading not understood: "${l}"`);
    } else if (section) {
      flush();
      part?.blocks.push({ kind: "section", text: section[1].trim() });
    } else if (!l.trim()) {
      flush();
    } else {
      block.push(l.trim());
    }
  }
  flush();

  for (const p of parts) {
    const text = p.blocks.map((b) => (b.kind === "v" ? b.stanzas.flat().join(" ") : b.text)).join(" ");
    if (MARKS.test(text)) problems.push(`${name}: ${p.label ?? p.title}: Charles's critical marks left in: "${text.match(MARKS)[0]}"`);
    if (/[{}]/.test(text)) problems.push(`${name}: ${p.label ?? p.title}: a stray brace`);
    if (/\*/.test(text)) problems.push(`${name}: ${p.label ?? p.title}: an unclosed italic`);
    if (!p.blocks.length) problems.push(`${name}: ${p.label ?? p.title}: nothing in it`);
    for (const r of refsIn(text)) {
      if (r.error) problems.push(`${name}: ${p.label ?? p.title}: [${r.piece}]: ${r.error}`);
    }
    p.refs = refsIn(text).length;
    if (p.n === undefined) continue;
    const verses = [...text.matchAll(/<sup>(\d+)<\/sup>/g)].map((m) => Number(m[1]));
    const want = LAST[p.n - 1];
    const gap = verses.findIndex((v, i) => v !== i + 1);
    if (gap !== -1) {
      problems.push(`${name}: chapter ${p.n}: verse ${verses[gap]} where ${gap + 1} should be (verses ${verses.join(",")})`);
    } else if (verses.length !== want) {
      problems.push(`${name}: chapter ${p.n}: ends at verse ${verses.length}; Charles's ends at ${want}`);
    }
    if (!text.startsWith("<sup>1</sup>")) problems.push(`${name}: chapter ${p.n}: does not begin with verse 1`);
  }
  return { parts, problems, group };
}

function slugOf(title) {
  return title
    .toLowerCase()
    .replace(/^the (book|letter) of the /, "")
    .replace(/^the /, "")
    .replace(/[^a-z]+/g, "-")
    .replace(/^-|-$/g, "");
}

// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const checkOnly = args[0] === "--check";
const named = checkOnly ? args.slice(1) : [];
const files = named.length
  ? named.map((f) => path.resolve(f))
  : readdirSync(DIR)
      .filter((f) => /^\d\d-.+\.md$/.test(f))
      .sort()
      .map((f) => path.join(DIR, f));

const parts = [];
const problems = [];
let carried = null;
for (const f of files) {
  // a file checked alone that carries on a book from the file before it
  const r = readFile(f, carried ?? (named.length ? groupBefore(f) : null));
  parts.push(...r.parts);
  problems.push(...r.problems);
  carried = r.group;
}

/** The book the file before this one ends in, for a file checked by itself. */
function groupBefore(file) {
  const all = readdirSync(DIR).filter((f) => /^\d\d-.+\.md$/.test(f)).sort();
  const i = all.indexOf(path.basename(file));
  for (let j = i - 1; j >= 0; j--) {
    const heads = readFileSync(path.join(DIR, all[j]), "utf8").match(/^# .+$/gm);
    if (heads && !all[j].startsWith("00")) return heads[heads.length - 1].slice(2).trim();
  }
  return null;
}

const chapters = parts.filter((p) => p.n !== undefined).map((p) => p.n);
if (!named.length) {
  // the whole book: every chapter once, in order
  const missing = LAST.map((_, i) => i + 1).filter((n) => !chapters.includes(n));
  if (missing.length) problems.push(`chapters missing: ${missing.join(", ")}`);
}
chapters.forEach((n, i) => {
  if (i && n !== chapters[i - 1] + 1) problems.push(`chapter ${n} follows chapter ${chapters[i - 1]}`);
});

const words = parts
  .flatMap((p) => p.blocks)
  .map((b) => (b.kind === "v" ? b.stanzas.flat().join(" ") : b.text ?? ""))
  .join(" ")
  .replace(/<sup>\d+<\/sup>/g, "")
  .replace(/<[^>]+>/g, "")
  .split(/\s+/)
  .filter(Boolean).length;

const refs = parts.reduce((n, p) => n + (p.refs ?? 0), 0);
console.log(`${files.length} file(s), ${chapters.length} chapters, ${words} words, ${refs} cross references`);
if (problems.length) {
  for (const p of problems) console.log(`  ✗ ${p}`);
  console.log(`${problems.length} problem(s)`);
  process.exit(1);
}
console.log("  every chapter checks");
if (checkOnly) process.exit(0);

// ---- the pictures ----------------------------------------------------------

const PICTURES = path.join(DIR, "pictures");
/** Each picture's description, by its name, from the list of them. */
const shows = new Map();
if (existsSync(path.join(DIR, "pictures.md"))) {
  let name = null;
  for (const line of readFileSync(path.join(DIR, "pictures.md"), "utf8").split("\n")) {
    const head = line.match(/^### (enoch-[a-z0-9-]+) \|/);
    if (head) name = head[1];
    const said = line.match(/^Shows: (.+)$/);
    if (said && name) shows.set(name, said[1].trim());
  }
}
const made = existsSync(PICTURES) ? readdirSync(PICTURES) : [];
/** The file a picture was saved as, whatever kind of image it is. */
const pictureOf = (name) => {
  const file = made.find((f) => f.replace(/\.(jpe?g|png|webp)$/i, "").toLowerCase() === name);
  return file ? path.join(PICTURES, file) : null;
};
let books = 0;
let placed = 0;
for (const p of parts) {
  const name =
    p.n !== undefined
      ? `enoch-${String(p.n).padStart(3, "0")}`
      : p.group && p.group === p.title
        ? `enoch-book-${++books}`
        : null;
  if (!name || !pictureOf(name)) continue;
  p.picture = name;
  if (shows.has(name)) p.pictureAlt = shows.get(name);
  placed++;
}
console.log(`  ${placed} of ${chapters.length + books} pictures in place`);

const cover = path.join(DIR, "cover.jpg");
if (!existsSync(cover)) {
  console.error(`no cover: ${cover}`);
  process.exit(1);
}
// written afresh every time, so that a picture taken out leaves nothing behind
const OUT = path.join(process.cwd(), "public", "books", SLUG);
rmSync(OUT, { recursive: true, force: true });
await writeBook({
  slug: SLUG,
  out: OUT,
  parts: parts.map(({ n, refs, ...p }) => p),
  title: "The Book of Enoch",
  author: "After R. H. Charles’s translation (1917)",
  coverFile: cover,
  pictureFile: async (name) => pictureOf(name),
});
console.log(`written to public/books/${SLUG}`);
