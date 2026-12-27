// The reader's collections and notes, as Barnabas reads and changes them.
//
// These are the same rows the Journal and The Word write: a kept verse is a
// field of `user:<id>:bookmarks` keyed "book:chapter:verse[-last]", a
// collection a field of `user:<id>:collections`, and a note a field of the
// book's notes hash keyed "chapter:verse". Nothing here is a second copy, so
// what he changes is what the reader sees the next time either page loads.
//
// The id every function takes is the session's own. He never names an account.

import { randomUUID } from "node:crypto";
import { NOTE_MAX, getBook } from "@/lib/bible";
import { bmKeyOf, parseBmKey } from "@/lib/bookmarkKey";
import { refLabel, type ScriptureLang } from "@/lib/barnabasScripture";
import type { PassageRef } from "@/lib/barnabasTypes";
import { resolvePlan } from "@/lib/customPlans";
import { db, keys } from "@/lib/db";
import { seedDefaultCollections } from "@/lib/defaultCollections";
import { isPlanId } from "@/lib/planReminders";
import { readingLabel } from "@/lib/plans";
import { listWall } from "@/lib/wall";

/** The same ceilings the Journal's own routes hold to. */
const MAX_BOOKMARKS = 200;
const MAX_COLLECTIONS = 40;
const NAME_MAX = 80;
const LABEL_MAX = 80;

interface Mark {
  t: number;
  l?: string;
  c?: string;
  o?: number;
  h?: string;
}

function markOf(raw: string): Mark {
  try {
    const parsed = JSON.parse(raw) as Mark;
    if (parsed && typeof parsed === "object" && parsed.t) return parsed;
  } catch {
    // a verse kept before labels existed: a plain timestamp
  }
  return { t: Number(raw) || 0 };
}

interface Shelf {
  name: string;
  share?: string;
}

function shelfOf(raw: string): Shelf | null {
  try {
    const parsed = JSON.parse(raw) as Shelf;
    return parsed && typeof parsed.name === "string" ? parsed : null;
  } catch {
    return null;
  }
}

async function load(userId: string) {
  const kv = db();
  const [rawMarks, rawShelves] = await Promise.all([
    kv.hgetall(keys.userBookmarks(userId)),
    kv.hgetall(keys.userCollections(userId)),
  ]);
  const shelves: Record<string, Shelf> = {};
  for (const [id, raw] of Object.entries(rawShelves ?? {})) {
    const shelf = shelfOf(raw);
    if (shelf) shelves[id] = shelf;
  }
  return { kv, marks: rawMarks ?? {}, shelves };
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A collection by its id, or by its name as the reader would say it. */
function findShelf(
  shelves: Record<string, Shelf>,
  wanted: string
): { id: string; shelf: Shelf } | { error: string } {
  const names = Object.values(shelves).map((s) => s.name);
  const none = `There is no collection called "${wanted}". Their collections: ${names.join(", ") || "none yet"}.`;
  if (!wanted.trim()) return { error: none };
  if (Object.prototype.hasOwnProperty.call(shelves, wanted)) {
    return { id: wanted, shelf: shelves[wanted] };
  }
  const named = Object.entries(shelves).filter(([, s]) => same(s.name, wanted));
  if (named.length === 1) return { id: named[0][0], shelf: named[0][1] };
  if (named.length > 1) {
    return {
      error: `More than one collection is called "${wanted}". Use the id: ${named.map(([id]) => id).join(", ")}.`,
    };
  }
  return { error: none };
}

/** In the order the Journal shows a collection: by hand where it has been, else by the Bible's. */
function inOrder(a: { ref: PassageRef; mark: Mark }, b: { ref: PassageRef; mark: Mark }): number {
  const ao = a.mark.o ?? Number.MAX_SAFE_INTEGER;
  const bo = b.mark.o ?? Number.MAX_SAFE_INTEGER;
  return ao - bo || a.ref.b - b.ref.b || a.ref.c - b.ref.c || a.ref.v - b.ref.v;
}

export interface ShelfView {
  id: string;
  name: string;
  /** a public link to it exists, which shows the verses as they were when it was last shared */
  shared?: true;
  verses: { ref: string; label?: string }[];
}

/** Every collection with its verses, and the kept verses filed in none. */
export async function collectionsOf(
  userId: string,
  lang: ScriptureLang
): Promise<{ collections: ShelfView[]; unsorted: { ref: string; label?: string }[] }> {
  // a reader who has not opened the Journal yet still has the two it starts with
  await seedDefaultCollections(userId, lang === "es").catch(() => {});
  const { marks, shelves } = await load(userId);
  const rows = Object.entries(marks)
    .map(([key, raw]) => {
      const ref = parseBmKey(key);
      return ref ? { ref, mark: markOf(raw) } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  const line = (row: (typeof rows)[number]) => ({
    ref: refLabel(row.ref, lang),
    ...(row.mark.l ? { label: row.mark.l } : {}),
  });
  const collections = Object.entries(shelves).map(([id, shelf]) => ({
    id,
    name: shelf.name,
    ...(shelf.share ? { shared: true as const } : {}),
    verses: rows.filter((r) => r.mark.c === id).sort(inOrder).map(line),
  }));
  const unsorted = rows
    .filter((r) => !r.mark.c || !shelves[r.mark.c])
    .sort(inOrder)
    .map(line);
  return { collections, unsorted };
}

export type Made =
  | { ok: true; id: string; name: string; existed: boolean }
  | { ok: false; error: string };

/** A new collection, or the one already kept under that name. */
export async function createCollection(userId: string, rawName: string): Promise<Made> {
  const name = rawName.trim().slice(0, NAME_MAX);
  if (!name) return { ok: false, error: "A collection needs a name." };
  const { kv, shelves } = await load(userId);
  const had = Object.entries(shelves).find(([, s]) => same(s.name, name));
  if (had) return { ok: true, id: had[0], name: had[1].name, existed: true };
  if (Object.keys(shelves).length >= MAX_COLLECTIONS) {
    return {
      ok: false,
      error: `They already have ${MAX_COLLECTIONS} collections, which is the most the Journal keeps. One has to be removed in the Journal first.`,
    };
  }
  const id = randomUUID().replace(/-/g, "").slice(0, 12);
  await kv.hset(keys.userCollections(userId), { [id]: JSON.stringify({ name }) });
  return { ok: true, id, name, existed: false };
}

export type Added =
  | { status: "added" | "moved" | "already"; collection: string; shared: boolean; from?: string }
  | { status: "elsewhere"; in: string }
  | { status: "full" }
  | { status: "error"; error: string };

/**
 * File a verse, or a run of verses in one chapter, in a collection.
 *
 * A verse in a collection is a kept (highlighted) verse with the collection
 * written on it, so one not kept yet is kept on the way. It sits in one
 * collection at a time: one already filed elsewhere is left where it is
 * unless `move` says the reader wants it moved.
 */
export async function addToCollection(
  userId: string,
  wanted: string,
  ref: PassageRef,
  opts: { label?: string; move?: boolean } = {}
): Promise<Added> {
  const { kv, marks, shelves } = await load(userId);
  const found = findShelf(shelves, wanted);
  if ("error" in found) return { status: "error", error: found.error };
  const key = bmKeyOf(ref.b, ref.c, ref.v, ref.end);
  const label = opts.label?.trim().slice(0, LABEL_MAX);
  const shared = !!found.shelf.share;
  const kept = Object.prototype.hasOwnProperty.call(marks, key) ? markOf(marks[key]) : null;

  if (kept) {
    if (kept.c === found.id) {
      if (label && label !== kept.l) {
        await kv.hset(keys.userBookmarks(userId), { [key]: JSON.stringify({ ...kept, l: label }) });
      }
      return { status: "already", collection: found.shelf.name, shared };
    }
    const from = kept.c && shelves[kept.c] ? shelves[kept.c].name : undefined;
    if (from && !opts.move) return { status: "elsewhere", in: from };
    const next: Mark = { ...kept, c: found.id };
    // its place was a place in the collection it is leaving
    delete next.o;
    if (label) next.l = label;
    await kv.hset(keys.userBookmarks(userId), { [key]: JSON.stringify(next) });
    return { status: from ? "moved" : "added", collection: found.shelf.name, shared, from };
  }

  // The Journal makes room by dropping the oldest kept verse. He does not:
  // losing a verse the reader chose is not his to decide.
  if (Object.keys(marks).length >= MAX_BOOKMARKS) return { status: "full" };
  const made: Mark = { t: Date.now(), c: found.id };
  if (label) made.l = label;
  await kv.hset(keys.userBookmarks(userId), { [key]: JSON.stringify(made) });
  return { status: "added", collection: found.shelf.name, shared };
}

export type Removed =
  | { status: "removed"; collection: string; ref: PassageRef; shared: boolean; unhighlighted: boolean }
  | { status: "absent"; collection: string }
  | { status: "error"; error: string };

/**
 * Take a verse out of a collection.
 *
 * It stays a kept verse, under Unsorted in the Journal, unless `unhighlight`
 * says the reader wants the highlight itself gone as well.
 */
export async function removeFromCollection(
  userId: string,
  wanted: string,
  ref: PassageRef,
  unhighlight = false
): Promise<Removed> {
  const { kv, marks, shelves } = await load(userId);
  const found = findShelf(shelves, wanted);
  if ("error" in found) return { status: "error", error: found.error };
  const filed = Object.entries(marks)
    .map(([key, raw]) => ({ key, at: parseBmKey(key), mark: markOf(raw) }))
    .filter((x) => x.at && x.mark.c === found.id) as {
    key: string;
    at: PassageRef;
    mark: Mark;
  }[];
  const exact = bmKeyOf(ref.b, ref.c, ref.v, ref.end);
  // the verse as they named it, or else the kept run it is part of
  const hit =
    filed.find((x) => x.key === exact) ??
    filed.find(
      (x) => x.at.b === ref.b && x.at.c === ref.c && x.at.v <= ref.end && x.at.end >= ref.v
    );
  if (!hit) return { status: "absent", collection: found.shelf.name };
  if (unhighlight) {
    await kv.hdel(keys.userBookmarks(userId), hit.key);
  } else {
    const next: Mark = { ...hit.mark };
    delete next.c;
    delete next.o;
    await kv.hset(keys.userBookmarks(userId), { [hit.key]: JSON.stringify(next) });
  }
  return {
    status: "removed",
    collection: found.shelf.name,
    ref: hit.at,
    shared: !!found.shelf.share,
    unhighlighted: unhighlight,
  };
}

// ---- Notes ------------------------------------------------------------------

/** How much of each note a listing of every book carries. One book is given whole. */
const NOTE_PEEK = 600;
const NOTE_ROWS = 120;

export interface NoteView {
  on: string;
  note: string;
  /** the listing cut it short: ask for the book to read all of it */
  cut?: true;
}

/** Their notes: all of them, or one book's or one chapter's in full. */
export async function notesOf(
  userId: string,
  lang: ScriptureLang,
  bookNr?: number,
  chapter?: number
): Promise<{ notes: NoteView[]; more?: number }> {
  const kv = db();
  const books = bookNr ? [bookNr] : Array.from({ length: 66 }, (_, i) => i + 1);
  const perBook = await Promise.all(books.map((b) => kv.hgetall(keys.userNotes(userId, b))));
  const rows: { b: number; c: number; v: number; text: string }[] = [];
  perBook.forEach((held, i) => {
    for (const [ref, text] of Object.entries(held ?? {})) {
      const [c, v] = ref.split(":").map(Number);
      if (!c || !v || !text) continue;
      if (chapter && c !== chapter) continue;
      rows.push({ b: books[i], c, v, text });
    }
  });
  rows.sort((a, b) => a.b - b.b || a.c - b.c || a.v - b.v);
  const whole = !!bookNr;
  const notes = rows.slice(0, NOTE_ROWS).map((row): NoteView => {
    const on = refLabel({ b: row.b, c: row.c, v: row.v, end: row.v }, lang);
    if (whole || row.text.length <= NOTE_PEEK) return { on, note: row.text };
    return { on, note: row.text.slice(0, NOTE_PEEK), cut: true };
  });
  return rows.length > NOTE_ROWS ? { notes, more: rows.length - NOTE_ROWS } : { notes };
}

/**
 * Write the note on a verse, in place of whatever was there; no words removes
 * it, as in the Journal. What it replaced comes back, so a wrong turn can be
 * put right.
 */
export async function writeNote(
  userId: string,
  ref: { b: number; c: number; v: number },
  text: string
): Promise<{ status: "written" | "removed" | "none"; before?: string; cut: boolean }> {
  const kv = db();
  const book = getBook(ref.b);
  if (!book) return { status: "none", cut: false };
  const key = keys.userNotes(userId, ref.b);
  const field = `${ref.c}:${ref.v}`;
  const before = (await kv.hgetall(key))?.[field] || undefined;
  const trimmed = text.trim();
  if (!trimmed) {
    if (!before) return { status: "none", cut: false };
    await kv.hdel(key, field);
    return { status: "removed", before, cut: false };
  }
  await kv.hset(key, { [field]: trimmed.slice(0, NOTE_MAX) });
  return { status: "written", before, cut: trimmed.length > NOTE_MAX };
}

// ---- Reading plans, and the days they have been in The Word ------------------

export interface ReadingView {
  /** today, on the reader's own calendar */
  today: string;
  plans: {
    name: string;
    days_done: number;
    days_in_all: number;
    finished?: true;
    /** what the next day holds */
    next?: string;
  }[];
  /**
   * The app's only record of how often they are in it: the days they read in
   * The Word, kept as they scroll. The prayer days beside them on My wall are
   * left out on purpose: the reader's prayer is not his to look at.
   */
  reading: Habit;
}

interface Habit {
  last_7_days: number;
  last_30_days: number;
  /** days in a row, up to today or yesterday */
  streak: number;
  /** the last day there is a mark for, if any */
  last?: string;
}

const dayOf = (d: Date) => d.toISOString().slice(0, 10);

function habit(days: Record<string, string>, kind: "r", today: string): Habit {
  const noon = Date.parse(`${today}T12:00:00Z`);
  const back = (n: number) => dayOf(new Date(noon - n * 86_400_000));
  const has = (day: string) => String(days[day] ?? "").includes(kind);
  const within = (n: number) =>
    Array.from({ length: n }, (_, i) => back(i)).filter(has).length;
  // a day not yet done does not break the run: it is still today
  let at = has(today) ? 0 : 1;
  let streak = 0;
  while (has(back(at))) {
    streak++;
    at++;
  }
  const last = Object.keys(days).filter(has).sort().pop();
  return { last_7_days: within(7), last_30_days: within(30), streak, ...(last ? { last } : {}) };
}

/** The plans they are walking and where they stand, and how often they have read. */
export async function readingOf(userId: string, lang: ScriptureLang): Promise<ReadingView> {
  const kv = db();
  const [rawPlans, rawDays, profile] = await Promise.all([
    kv.hgetall(keys.userPlans(userId)),
    kv.hgetall(keys.userDays(userId)),
    kv.hgetall(keys.user(userId)),
  ]);
  let today = dayOf(new Date());
  try {
    today = new Intl.DateTimeFormat("en-CA", {
      timeZone: profile?.planReminderTz || "UTC",
    }).format(new Date());
  } catch {
    // a zone this runtime does not know: the server's day stands
  }
  const plans: ReadingView["plans"] = [];
  for (const [id, count] of Object.entries(rawPlans ?? {})) {
    if (!isPlanId(id)) continue;
    const plan = await resolvePlan(userId, id);
    if (!plan) continue;
    const done = Math.min(Math.max(Number(count) || 0, 0), plan.days.length);
    const upcoming = plan.days[done];
    const next = upcoming
      ? [
          upcoming.title,
          upcoming.readings
            .map((r) => {
              const book = getBook(r.b);
              return readingLabel(r, book ? (lang === "es" ? book.es : book.en) : "");
            })
            .filter(Boolean)
            .join(", "),
        ]
          .filter(Boolean)
          .join(": ")
      : "";
    plans.push({
      name: plan.name,
      days_done: done,
      days_in_all: plan.days.length,
      ...(done >= plan.days.length ? { finished: true as const } : {}),
      ...(next ? { next: `Day ${done + 1}: ${next}` } : {}),
    });
  }
  const days = rawDays ?? {};
  return { today, plans, reading: habit(days, "r", today) };
}

// ---- The verses hung on their wall ------------------------------------------

/**
 * The verses on My wall, newest first, each with the line they left about why.
 *
 * Only the verses. The prayer requests on the same page are kept somewhere
 * else (lib/prayers) and nothing here, or anywhere in his tools, reads them.
 */
export async function wallOf(
  userId: string,
  lang: ScriptureLang
): Promise<{ ref: string; hung: string; why?: string }[]> {
  const entries = await listWall({ userId });
  return entries.map((e) => ({
    ref: refLabel({ b: e.b, c: e.c, v: e.v, end: e.end }, lang),
    hung: e.at ? dayOf(new Date(e.at)) : "",
    ...(e.note ? { why: e.note } : {}),
  }));
}
