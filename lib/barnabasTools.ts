// What Barnabas can do, and nothing else.
//
// Every tool acts on the reader's own things only — the id it is run for is
// the session's, never anything he was told. A devotional, a sermon or a
// whole collection is removed by the reader, from the Journal; what he can
// take away is small and asked for: a verse out of a collection, a note.

import { NOTE_MAX, TRANSLATIONS, getBook } from "@/lib/bible";
import {
  addToCollection,
  collectionsOf,
  createCollection,
  notesOf,
  readingOf,
  removeFromCollection,
  wallOf,
  writeNote,
} from "@/lib/barnabasJournal";
import { parseBmKey } from "@/lib/bookmarkKey";
import { db, keys } from "@/lib/db";
import {
  addMemory,
  cardOf,
  listDevotionals,
  listSermons,
  readDevotional,
  readSermon,
  saveDevotional,
  saveSermon,
  sermonCardOf,
} from "@/lib/barnabas";
import {
  findBook,
  quoteOf,
  readPassage,
  refLabel,
  type ScriptureLang,
} from "@/lib/barnabasScripture";
import {
  DEVOTIONAL_LIMITS as L,
  SERMON_LIMITS as S,
  SERMON_STATUSES,
  type Devotional,
  type DevotionalDay,
  type OutlinePoint,
  type PassageRef,
  type Sermon,
  type SermonStatus,
} from "@/lib/barnabasTypes";

export interface ToolContext {
  userId: string;
  lang: ScriptureLang;
  /** the day it is where they are */
  today?: string;
}

export interface ToolResult {
  content: string;
  isError: boolean;
  /** a devotional this call saved or changed, for the button under the reply */
  link?: { id: string; title: string };
  /** a screen of the app to open for the reader, as a path inside the app */
  navigate?: string;
  /** what of the reader's Journal this call changed, for a page showing it to read again */
  changed?: "marks" | "notes";
}

/**
 * The screens he may open by name, and where each one is. Nothing outside
 * the app, and nothing that is not a screen a reader could tap their way to.
 */
export const PAGES: Record<string, string> = {
  word: "/",
  home: "/discover",
  journal: "/menu/journal",
  barnabas: "/menu/journal/barnabas",
  maps: "/maps",
  bookshelf: "/bookshelf",
  settings: "/settings",
};

const ok = (
  content: unknown,
  link?: ToolResult["link"],
  navigate?: string,
  changed?: ToolResult["changed"]
): ToolResult => ({
  content: typeof content === "string" ? content : JSON.stringify(content),
  isError: false,
  link,
  ...(navigate ? { navigate } : {}),
  ...(changed ? { changed } : {}),
});
const fail = (content: string): ToolResult => ({ content, isError: true });

const PASSAGE = {
  type: "object",
  description: "A passage inside one chapter",
  properties: {
    book: { type: "string", description: "The book's name, e.g. 'John', '1 Corinthians', 'Psalms'" },
    chapter: { type: "integer" },
    from_verse: { type: "integer" },
    to_verse: { type: "integer", description: "Leave out for a single verse" },
  },
  required: ["book", "chapter", "from_verse"],
} as const;

const DAY = {
  type: "object",
  properties: {
    title: { type: "string" },
    passage: PASSAGE,
    reflection: { type: "string", description: "80 to 160 words, spoken to the reader" },
    questions: { type: "array", items: { type: "string" }, description: "Two or three" },
    prayer: { type: "string", description: "A prayer prompt of a few sentences" },
  },
} as const;

/** A sermon's passage may be a whole chapter. */
const SERMON_PASSAGE = {
  type: "object",
  properties: {
    book: PASSAGE.properties.book,
    chapter: { type: "integer" },
    from_verse: { type: "integer", description: "Leave out for the whole chapter" },
    to_verse: { type: "integer" },
  },
  required: ["book", "chapter"],
} as const;

const POINT = {
  type: "object",
  properties: {
    text: { type: "string", description: "The point, in a sentence the reader could say aloud" },
    subpoints: { type: "array", items: { type: "string" } },
    passage: { ...PASSAGE, description: "The verse or verses this point stands on; the app writes the words" },
  },
} as const;

const SERMON_PARTS = {
  passages: { type: "array", items: SERMON_PASSAGE, description: "The passages it is preached from" },
  big_idea: { type: "string", description: "The one sentence the whole sermon says" },
  illustrations: { type: "string", description: "Stories or pictures that could carry a point, as notes" },
  application: { type: "string", description: "What the hearers are asked to do, believe or bring to God" },
  closing: { type: "string", description: "How it ends" },
  status: { type: "string", enum: [...SERMON_STATUSES] },
} as const;

/** The definitions sent with every request. Stable, so they cache. */
/** The translations The Word can show in this deployment, as he is told them. */
const TRANSLATION_LIST = `The app has: ${TRANSLATIONS.map((t) => `${t.id} = ${t.name} (${t.abbrev})`).join("; ")}`;

export const TOOLS = [
  {
    name: "read_scripture",
    description:
      "Read a passage, or a whole chapter when no verses are given, from the Bible text the app holds (KJV in English, Reina-Valera 1909 in Spanish). Always read a passage before quoting it or building a day on it.",
    input_schema: {
      type: "object",
      properties: {
        book: PASSAGE.properties.book,
        chapter: { type: "integer" },
        from_verse: { type: "integer", description: "Leave out to read the whole chapter" },
        to_verse: { type: "integer" },
      },
      required: ["book", "chapter"],
    },
  },
  {
    name: "save_devotional",
    description:
      "Keep a new devotional in the reader's Journal, once they have agreed to its shape. Give each day's passage as a reference: the app writes the words of the passage from its own text. Returns the devotional's id.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        summary: { type: "string", description: "One sentence on what it is for" },
        days: { type: "array", items: { ...DAY, required: ["title", "passage", "reflection"] } },
      },
      required: ["title", "days"],
    },
  },
  {
    name: "update_devotional",
    description:
      "Change one of the reader's devotionals: its title or summary, one day (day_number edits that day, counting from 1; leave it out to add a day at the end), several new days at the end (add_days), or remove one day. Only what you give is changed. It never deletes a devotional.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        summary: { type: "string" },
        day_number: { type: "integer", description: "Which day to edit, from 1; leave out to add one" },
        day: DAY,
        add_days: {
          type: "array",
          items: { ...DAY, required: ["title", "passage", "reflection"] },
          description: "New days to add at the end, in order; up to seven at a time",
        },
        remove_day: { type: "integer", description: "A day to take out, from 1" },
      },
      required: ["id"],
    },
  },
  {
    name: "list_devotionals",
    description: "The reader's devotionals: titles, how many days, and ids. Only when they ask about them or you need an id.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "read_devotional",
    description: "One of the reader's devotionals in full. Read it before changing a day, so you know what is there.",
    input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "save_sermon",
    description:
      "Keep a new sermon, lesson or talk in the reader's Journal, once they have agreed to its shape. Give each point's passage as a reference: the app writes the words of the verse from its own text. Returns the sermon's id.",
    input_schema: {
      type: "object",
      properties: {
        title: { type: "string" },
        ...SERMON_PARTS,
        outline: { type: "array", items: { ...POINT, required: ["text"] } },
      },
      required: ["title"],
    },
  },
  {
    name: "update_sermon",
    description:
      "Change one of the reader's sermons: its title, passages, big idea, illustrations, application, closing or status; one outline point (point_number edits that point, counting from 1; leave it out to add a point at the end); or remove one point. Only what you give is changed. It never deletes a sermon.",
    input_schema: {
      type: "object",
      properties: {
        id: { type: "string" },
        title: { type: "string" },
        ...SERMON_PARTS,
        point_number: { type: "integer", description: "Which point to edit, from 1; leave out to add one" },
        point: POINT,
        remove_point: { type: "integer", description: "A point to take out, from 1" },
      },
      required: ["id"],
    },
  },
  {
    name: "list_sermons",
    description: "The reader's sermons: titles, big ideas, status and ids. Only when they ask about them or you need an id.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "read_sermon",
    description: "One of the reader's sermons in full. Read it before changing it, so you know what is there.",
    input_schema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
  },
  {
    name: "my_journal",
    description:
      "The reader's most recent bookmarked verses and their own notes on verses, from their Journal. Only when they ask you to build from what they have been reading or marking, or agree to it.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "open_page",
    description:
      "Change the screen the reader is on, when they ask you to (\"take me to John 3\", \"open Psalm 23\", \"next chapter\", \"go to verse 16\", \"show me this in the ESV\", \"switch to the King James\", \"show me my devotional\", \"back to the Journal\", or yes to your offer). Give a book and chapter, and a verse when they named one, to open The Word there; or a page by name; or the id of one of their devotionals or sermons, with a day for one day of a devotional. " +
      "Your conversation carries on while the screen changes, and you go on listening when they are speaking with you. Then say in a few words what you opened. Never open a screen they did not ask for.",
    input_schema: {
      type: "object",
      properties: {
        book: PASSAGE.properties.book,
        chapter: { type: "integer" },
        verse: { type: "integer", description: "The verse to land on, when they named one" },
        translation: {
          type: "string",
          enum: TRANSLATIONS.map((t) => t.id),
          description: `The translation The Word should show, only when they ask for one. ${TRANSLATION_LIST}. On its own it changes the translation where they are reading and keeps their place; with a book and chapter it opens that passage in it. Any other translation is one the app does not have: say so and name these.`,
        },
        page: {
          type: "string",
          enum: ["word", "home", "journal", "barnabas", "maps", "bookshelf", "settings"],
          description:
            "A screen by name: word (The Word, where they last were), home, journal, barnabas (this conversation and their devotionals and sermons), maps, bookshelf, settings",
        },
        id: { type: "string", description: "One of their devotionals or sermons, by its id" },
        day: { type: "integer", description: "With a devotional's id: the day to open, counting from 1" },
      },
    },
  },
  {
    name: "my_collections",
    description:
      "The reader's verse collections from their Journal: each one's name and the verses in it, and the bookmarked verses filed in none. Use it when they ask what is in a collection, and before you add to one or take from one.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "create_collection",
    description:
      "Make a new collection in their Journal, when they ask for one, and put verses in it if they named any or agreed to yours. If they already have one by that name, the verses go into it. A verse put in a collection is bookmarked, and shows in its colour in The Word as well.",
    input_schema: {
      type: "object",
      properties: {
        name: { type: "string", description: "What the collection is called, a few words" },
        verses: { type: "array", items: PASSAGE, description: "Verses to put in it, each inside one chapter" },
      },
      required: ["name"],
    },
  },
  {
    name: "add_to_collection",
    description:
      "Put one or more verses into one of their collections, when they ask. A verse sits in one collection at a time: if it is already in another, you are told, and it is moved only if you call again with move true after they say to.",
    input_schema: {
      type: "object",
      properties: {
        collection: { type: "string", description: "The collection's name, or its id from my_collections" },
        verses: { type: "array", items: PASSAGE },
        label: { type: "string", description: "A short name to keep the verse under, only if they gave one" },
        move: { type: "boolean", description: "True only when they have said to move a verse out of another collection" },
      },
      required: ["collection", "verses"],
    },
  },
  {
    name: "remove_from_collection",
    description:
      "Take a verse out of one of their collections, when they ask. It stays bookmarked, under Unsorted in the Journal, unless they also asked for the bookmark itself to be removed.",
    input_schema: {
      type: "object",
      properties: {
        collection: { type: "string", description: "The collection's name, or its id from my_collections" },
        verse: PASSAGE,
        unbookmark: { type: "boolean", description: "True only when they asked for the bookmark to be removed as well" },
      },
      required: ["collection", "verse"],
    },
  },
  {
    name: "my_notes",
    description:
      "The reader's own notes on verses. With no book, all of them, long ones cut short; with a book, or a book and chapter, those in full. Use it when they ask about their notes, and before you change one.",
    input_schema: {
      type: "object",
      properties: {
        book: PASSAGE.properties.book,
        chapter: { type: "integer" },
      },
    },
  },
  {
    name: "write_note",
    description:
      "Write the reader's note on one verse, when they ask you to write, add to, change or remove a note. The text you give replaces the whole note, so to add to or change one, read it first with my_notes and give the full new text. Empty text removes the note; do that only when they ask. Write what they said or approved, in their words, not your own thoughts under their name.",
    input_schema: {
      type: "object",
      properties: {
        book: PASSAGE.properties.book,
        chapter: { type: "integer" },
        verse: { type: "integer" },
        text: { type: "string", description: "The whole note as it should now read. Empty to remove it." },
      },
      required: ["book", "chapter", "verse", "text"],
    },
  },
  {
    name: "my_reading",
    description:
      "The reading plans they are on and how far along each is, and how often they have been reading: days in the last week and month, the run of days in a row, and the last day. These are the days they read in The Word, which is the app's only record of how often they are in it. Use it when they ask, or when it would help you encourage them. Never to scold.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "my_wall",
    description:
      "The verses the reader has hung on their wall (My wall, on the home screen), newest first, each with the line they left about why. Only the verses: their prayer requests are private and you cannot see them. Use it when they ask about their wall, or to build from what they have put in front of themselves.",
    input_schema: { type: "object", properties: {} },
  },
  {
    name: "remember",
    description:
      "Keep one short line in mind for later conversations. Only what helps you serve the reader, and nothing sensitive unless they asked you to keep it.",
    input_schema: {
      type: "object",
      properties: { note: { type: "string", description: "One short sentence" } },
      required: ["note"],
    },
  },
] as const;

/** What the reader sees while a tool runs. */
export function toolLabel(name: string, input: Record<string, unknown>): string {
  if (name === "read_scripture") {
    const verses = input.from_verse
      ? `:${input.from_verse}${input.to_verse && input.to_verse !== input.from_verse ? `-${input.to_verse}` : ""}`
      : "";
    return `${String(input.book ?? "")} ${String(input.chapter ?? "")}${verses}`.trim();
  }
  if (name === "create_collection") return String(input.name ?? "");
  if (name === "add_to_collection" || name === "remove_from_collection") {
    return String(input.collection ?? "");
  }
  if (name === "write_note") {
    return `${String(input.book ?? "")} ${String(input.chapter ?? "")}:${String(input.verse ?? "")}`.trim();
  }
  if (name === "open_page" && input.book) {
    const tr = translationOf(input.translation)?.abbrev;
    return `${String(input.book)} ${String(input.chapter ?? "")}${input.verse ? `:${input.verse}` : ""}${tr ? ` (${tr})` : ""}`.trim();
  }
  if (name === "open_page" && input.translation) return translationOf(input.translation)?.abbrev ?? "";
  return "";
}

const text = (v: unknown, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

/** One of the app's translations, by its id, its short name or its full one. */
function translationOf(said: unknown) {
  const want = typeof said === "string" ? said.trim().toLowerCase() : "";
  if (!want) return undefined;
  return TRANSLATIONS.find(
    (t) => t.id === want || t.abbrev.toLowerCase() === want || t.name.toLowerCase() === want
  );
}
const int = (v: unknown): number | undefined =>
  Number.isInteger(v) ? (v as number) : undefined;

/** One day as it will be kept, with the passage written from the app's text. */
export async function dayFrom(
  raw: unknown,
  lang: ScriptureLang,
  notes: string[],
  base?: DevotionalDay
): Promise<DevotionalDay> {
  const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const day: DevotionalDay = base
    ? { ...base, questions: [...base.questions] }
    : { title: "", reflection: "", questions: [], prayer: "" };
  if (d.title !== undefined) day.title = text(d.title, L.dayTitle);
  if (d.reflection !== undefined) day.reflection = text(d.reflection, L.reflection);
  if (d.prayer !== undefined) day.prayer = text(d.prayer, L.prayer);
  if (Array.isArray(d.questions)) {
    day.questions = d.questions
      .map((q) => text(q, L.question))
      .filter(Boolean)
      .slice(0, L.questions);
  }
  if (d.passage && typeof d.passage === "object") {
    const p = d.passage as Record<string, unknown>;
    const read = await readPassage(
      lang,
      String(p.book ?? ""),
      Number(p.chapter),
      int(p.from_verse),
      int(p.to_verse)
    );
    if (read) {
      day.passage = read.ref;
      day.passageText = quoteOf(read);
      day.translation = read.translation;
    } else {
      notes.push(
        `"${String(p.book ?? "")} ${String(p.chapter ?? "")}:${String(p.from_verse ?? "")}" is not a passage the app can read, so that day has no passage. Check the reference with read_scripture and set it again.`
      );
    }
  }
  return day;
}

/** A passage as it will be kept, or null with a note for him. */
async function passageFrom(
  raw: unknown,
  lang: ScriptureLang,
  notes: string[]
): Promise<{ ref: PassageRef; text?: string; translation: string } | null> {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const read = await readPassage(
    lang,
    String(p.book ?? ""),
    Number(p.chapter),
    int(p.from_verse),
    int(p.to_verse)
  );
  if (!read) {
    notes.push(
      `"${String(p.book ?? "")} ${String(p.chapter ?? "")}${p.from_verse ? `:${String(p.from_verse)}` : ""}" is not a passage the app can read, so it was left out. Check the reference with read_scripture and set it again.`
    );
    return null;
  }
  return { ref: read.ref, text: quoteOf(read), translation: read.translation };
}

export async function passagesFrom(raw: unknown, lang: ScriptureLang, notes: string[]): Promise<PassageRef[]> {
  const out: PassageRef[] = [];
  for (const p of Array.isArray(raw) ? raw.slice(0, S.passages) : []) {
    const got = await passageFrom(p, lang, notes);
    if (got) out.push(got.ref);
  }
  return out;
}

/** One outline point as it will be kept, with its verse written from the app's text. */
export async function pointFrom(
  raw: unknown,
  lang: ScriptureLang,
  notes: string[],
  base?: OutlinePoint
): Promise<OutlinePoint> {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const point: OutlinePoint = base
    ? { ...base, subpoints: [...base.subpoints] }
    : { text: "", subpoints: [] };
  if (p.text !== undefined) point.text = text(p.text, S.point);
  if (Array.isArray(p.subpoints)) {
    point.subpoints = p.subpoints
      .map((x) => text(x, S.subpoint))
      .filter(Boolean)
      .slice(0, S.subpoints);
  }
  if (p.passage && typeof p.passage === "object") {
    const got = await passageFrom(p.passage, lang, notes);
    if (got) {
      point.passage = got.ref;
      point.passageText = got.text;
      point.translation = got.translation;
    }
  }
  return point;
}

const statusOf = (v: unknown): SermonStatus | undefined =>
  SERMON_STATUSES.find((s) => s === v);

const sermonOutline = (s: Sermon, lang: ScriptureLang) => ({
  id: s.id,
  title: s.title,
  status: s.status,
  passages: s.passages.map((p) => refLabel(p, lang)),
  big_idea: s.bigIdea,
  points: s.outline.map((p, i) => ({
    point: i + 1,
    text: p.text,
    passage: p.passage ? refLabel(p.passage, lang) : undefined,
  })),
});

const outline = (d: Devotional, lang: ScriptureLang) => ({
  id: d.id,
  title: d.title,
  days: d.days.map((day, i) => ({
    day: i + 1,
    title: day.title,
    passage: day.passage ? refLabel(day.passage, lang) : undefined,
  })),
});

async function journal(ctx: ToolContext) {
  const kv = db();
  const marks = (await kv.hgetall(keys.userBookmarks(ctx.userId))) ?? {};
  const bookmarks = Object.entries(marks)
    .map(([key, raw]) => {
      const ref = parseBmKey(key);
      let at = 0;
      try {
        at = Number((JSON.parse(raw) as { t?: number }).t) || 0;
      } catch {
        // an unreadable row still names a verse
      }
      return ref ? { ref, at } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => b.at - a.at)
    .slice(0, 30)
    .map(({ ref }) => refLabel(ref, ctx.lang));
  const perBook = await Promise.all(
    Array.from({ length: 66 }, (_, i) => kv.hgetall(keys.userNotes(ctx.userId, i + 1)))
  );
  const notes: { on: string; note: string }[] = [];
  perBook.forEach((bookNotes, i) => {
    const book = getBook(i + 1);
    for (const [ref, note] of Object.entries(bookNotes ?? {})) {
      if (!book || !note) continue;
      notes.push({
        on: `${ctx.lang === "es" ? book.es : book.en} ${ref}`,
        note: note.slice(0, 400),
      });
    }
  });
  return { bookmarks, notes: notes.slice(0, 30) };
}

const SHARED_NOTE =
  "This collection has a public link, which still shows the verses as they were. It catches up when they share the collection again from the Journal.";

/** A verse or run of verses as he named it, if there is such a thing. */
async function passageOf(raw: unknown, lang: ScriptureLang): Promise<PassageRef | null> {
  const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const from = int(p.from_verse);
  if (!from) return null;
  const read = await readPassage(lang, String(p.book ?? ""), Number(p.chapter), from, int(p.to_verse) ?? from);
  // every verse asked for has to be there, not only the first of them
  if (!read || read.ref.v !== from || read.ref.end !== (int(p.to_verse) ?? from)) return null;
  return read.ref;
}

/** Put a list of verses into one collection, and say what became of each. */
async function fileVerses(
  ctx: ToolContext,
  collection: string,
  verses: unknown[],
  opts: { label?: string; move?: boolean }
) {
  const out = {
    collection: "",
    added: [] as string[],
    moved: [] as string[],
    already_there: [] as string[],
    in_another_collection: [] as { verse: string; collection: string }[],
    not_found: [] as string[],
    error: "",
    note: "",
    shared: "",
  };
  let full = false;
  for (const raw of verses) {
    const ref = await passageOf(raw, ctx.lang);
    if (!ref) {
      const p = (raw ?? {}) as Record<string, unknown>;
      out.not_found.push(`${String(p.book ?? "")} ${String(p.chapter ?? "")}:${String(p.from_verse ?? "")}`.trim());
      continue;
    }
    const label = refLabel(ref, ctx.lang);
    const done = await addToCollection(ctx.userId, collection, ref, opts);
    if (done.status === "error") {
      out.error = done.error;
      break;
    }
    if (done.status === "full") {
      full = true;
      break;
    }
    if (done.status === "elsewhere") {
      out.in_another_collection.push({ verse: label, collection: done.in });
      continue;
    }
    out.collection = done.collection;
    if (done.shared) out.shared = SHARED_NOTE;
    if (done.status === "added") out.added.push(label);
    else if (done.status === "moved") out.moved.push(label);
    else out.already_there.push(label);
  }
  const notes: string[] = [];
  if (full) notes.push("Their Journal is full (200 bookmarked verses), so the rest were not added. They would need to remove some first.");
  if (out.in_another_collection.length) {
    notes.push("A verse sits in one collection at a time. Those already in another were left there: ask whether to move them, and if so call add_to_collection again with move true.");
  }
  if (out.not_found.length) notes.push("Some were not verses in the app's text and were left out.");
  if (out.added.length) notes.push("Added verses are bookmarked, and show in their colour in The Word as well.");
  out.note = notes.join(" ");
  // only what there is something to say about
  return out;
}

/** A result with its empty parts left out, so he reads only what happened. */
const said = (o: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(o).filter(([, v]) => (Array.isArray(v) ? v.length > 0 : v !== "" && v !== undefined))
  );

export async function runTool(
  name: string,
  raw: unknown,
  ctx: ToolContext
): Promise<ToolResult> {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  try {
    if (name === "open_page") {
      const opened = (href: string, what: string) =>
        ok({ opened: what, say: "Say in a few words what you opened; the conversation carries on." }, undefined, href);
      const asked = text(input.translation, 60);
      const tr = asked ? translationOf(asked) : undefined;
      if (asked && !tr) {
        return fail(`The app does not have that translation. ${TRANSLATION_LIST}.`);
      }
      const inIt = tr ? `, in the ${tr.name} (${tr.abbrev})` : "";
      if (input.book) {
        const book = findBook(String(input.book));
        const chapter = Number(input.chapter ?? 1);
        if (!book || !Number.isInteger(chapter) || chapter < 1 || chapter > book.chapters) {
          return fail("There is no such chapter. Check the book's name and the chapter.");
        }
        const verse = int(input.verse);
        const name = ctx.lang === "es" ? book.es : book.en;
        return opened(
          `/?b=${book.nr}&c=${chapter}${verse && verse > 0 ? `&v=${verse}` : ""}${tr ? `&t=${tr.id}` : ""}`,
          `The Word, at ${name} ${chapter}${verse && verse > 0 ? `:${verse}` : ""}${inIt}`
        );
      }
      // a translation on its own: The Word where they are, in that one
      if (tr && !text(input.id, 40) && ["", "word"].includes(text(input.page, 20))) {
        return opened(`/?t=${tr.id}`, `The Word where they were reading${inIt}`);
      }
      const id = text(input.id, 40);
      if (id) {
        const day = int(input.day);
        const devotional = await readDevotional(ctx.userId, id);
        if (devotional) {
          const at = day && day >= 1 && day <= devotional.days.length ? `?day=${day}` : "";
          return opened(
            `/menu/journal/barnabas/${devotional.id}${at}`,
            `their devotional "${devotional.title}"${at ? `, day ${day}` : ""}`
          );
        }
        const sermon = await readSermon(ctx.userId, id);
        if (sermon) return opened(`/menu/journal/barnabas/${sermon.id}`, `their sermon "${sermon.title}"`);
        return fail("They have nothing with that id. Use list_devotionals or list_sermons to find it.");
      }
      const page = text(input.page, 20);
      if (PAGES[page]) return opened(PAGES[page], `the ${page} screen`);
      return fail("Say what to open: a book and chapter, a page by name, or the id of a devotional or sermon.");
    }

    if (name === "read_scripture") {
      const read = await readPassage(
        ctx.lang,
        String(input.book ?? ""),
        Number(input.chapter),
        int(input.from_verse),
        int(input.to_verse)
      );
      if (!read) {
        return fail("There is no such passage. Check the book's name, the chapter and the verses.");
      }
      return ok({
        reference: read.label,
        translation: read.translation,
        text: read.verses.map((x) => `${x.v} ${x.text}`).join("\n"),
      });
    }

    if (name === "save_devotional") {
      const title = text(input.title, L.title);
      const days = Array.isArray(input.days) ? input.days.slice(0, L.days) : [];
      if (!title || days.length === 0) return fail("A devotional needs a title and at least one day.");
      const notes: string[] = [];
      const built: DevotionalDay[] = [];
      for (const d of days) built.push(await dayFrom(d, ctx.lang, notes));
      const saved = await saveDevotional(ctx.userId, {
        title,
        summary: text(input.summary, L.summary),
        lang: ctx.lang,
        days: built,
      });
      if (!saved) {
        return fail(`They already keep ${L.kept} devotionals, which is as many as there is room for. Tell them one has to be removed in the Journal first.`);
      }
      return ok(
        { saved: true, ...outline(saved, ctx.lang), notes, say: "Tell them in a sentence it is in their Journal, and offer one next step." },
        { id: saved.id, title: saved.title }
      );
    }

    if (name === "update_devotional") {
      const d = await readDevotional(ctx.userId, String(input.id ?? ""));
      if (!d) return fail("That is not one of their devotionals. Use list_devotionals for the ids.");
      const notes: string[] = [];
      const changed: string[] = [];
      if (input.title !== undefined && text(input.title, L.title)) {
        d.title = text(input.title, L.title);
        changed.push("title");
      }
      if (input.summary !== undefined) {
        d.summary = text(input.summary, L.summary);
        changed.push("summary");
      }
      const remove = int(input.remove_day);
      if (remove !== undefined) {
        if (remove < 1 || remove > d.days.length) return fail(`There is no day ${remove}; it has ${d.days.length}.`);
        if (d.days.length === 1) return fail("That is its only day. A devotional is removed by the reader, in the Journal.");
        d.days.splice(remove - 1, 1);
        changed.push(`removed day ${remove}`);
      }
      if (input.day !== undefined) {
        const at = int(input.day_number);
        if (at === undefined) {
          if (d.days.length >= L.days) return fail(`A devotional holds at most ${L.days} days.`);
          d.days.push(await dayFrom(input.day, ctx.lang, notes));
          changed.push(`added day ${d.days.length}`);
        } else {
          if (at < 1 || at > d.days.length) return fail(`There is no day ${at}; it has ${d.days.length}.`);
          d.days[at - 1] = await dayFrom(input.day, ctx.lang, notes, d.days[at - 1]);
          changed.push(`day ${at}`);
        }
      }
      if (Array.isArray(input.add_days) && input.add_days.length) {
        const room = L.days - d.days.length;
        if (room <= 0) return fail(`A devotional holds at most ${L.days} days.`);
        const from = d.days.length + 1;
        for (const raw of input.add_days.slice(0, room)) {
          d.days.push(await dayFrom(raw, ctx.lang, notes));
        }
        changed.push(`added days ${from} to ${d.days.length}`);
        if (input.add_days.length > room) {
          notes.push(`Only ${room} fitted: a devotional holds at most ${L.days} days.`);
        }
      }
      if (changed.length === 0) return fail("Nothing to change was given.");
      const saved = await saveDevotional(ctx.userId, d);
      if (!saved) return fail("It could not be saved.");
      return ok({ changed, ...outline(saved, ctx.lang), notes }, { id: saved.id, title: saved.title });
    }

    if (name === "list_devotionals") {
      const all = (await listDevotionals(ctx.userId)).map(cardOf);
      return ok(all.length ? { devotionals: all } : { devotionals: [], note: "They have none yet." });
    }

    if (name === "read_devotional") {
      const d = await readDevotional(ctx.userId, String(input.id ?? ""));
      if (!d) return fail("That is not one of their devotionals. Use list_devotionals for the ids.");
      return ok({
        id: d.id,
        title: d.title,
        summary: d.summary,
        days: d.days.map((day, i) => ({
          day: i + 1,
          title: day.title,
          passage: day.passage ? refLabel(day.passage, ctx.lang) : undefined,
          reflection: day.reflection,
          questions: day.questions,
          prayer: day.prayer,
        })),
      });
    }

    if (name === "save_sermon") {
      const title = text(input.title, S.title);
      if (!title) return fail("A sermon needs a title.");
      const notes: string[] = [];
      const points: OutlinePoint[] = [];
      for (const p of Array.isArray(input.outline) ? input.outline.slice(0, S.points) : []) {
        const point = await pointFrom(p, ctx.lang, notes);
        if (point.text) points.push(point);
      }
      const saved = await saveSermon(ctx.userId, {
        title,
        lang: ctx.lang,
        passages: await passagesFrom(input.passages, ctx.lang, notes),
        bigIdea: text(input.big_idea, S.text),
        outline: points,
        illustrations: text(input.illustrations, S.text),
        application: text(input.application, S.text),
        closing: text(input.closing, S.text),
        status: statusOf(input.status) ?? "drafting",
      });
      if (!saved) {
        return fail(`They already keep ${S.kept} sermons, which is as many as there is room for. Tell them one has to be removed in the Journal first.`);
      }
      return ok(
        { saved: true, ...sermonOutline(saved, ctx.lang), notes, say: "Tell them in a sentence it is in their Journal, and offer one next step." },
        { id: saved.id, title: saved.title }
      );
    }

    if (name === "update_sermon") {
      const s = await readSermon(ctx.userId, String(input.id ?? ""));
      if (!s) return fail("That is not one of their sermons. Use list_sermons for the ids.");
      const notes: string[] = [];
      const changed: string[] = [];
      if (input.title !== undefined && text(input.title, S.title)) {
        s.title = text(input.title, S.title);
        changed.push("title");
      }
      if (Array.isArray(input.passages)) {
        s.passages = await passagesFrom(input.passages, ctx.lang, notes);
        changed.push("passages");
      }
      if (input.big_idea !== undefined) {
        s.bigIdea = text(input.big_idea, S.text);
        changed.push("big idea");
      }
      if (input.illustrations !== undefined) {
        s.illustrations = text(input.illustrations, S.text);
        changed.push("illustrations");
      }
      if (input.application !== undefined) {
        s.application = text(input.application, S.text);
        changed.push("application");
      }
      if (input.closing !== undefined) {
        s.closing = text(input.closing, S.text);
        changed.push("closing");
      }
      const status = statusOf(input.status);
      if (status) {
        s.status = status;
        changed.push("status");
      }
      const remove = int(input.remove_point);
      if (remove !== undefined) {
        if (remove < 1 || remove > s.outline.length) return fail(`There is no point ${remove}; it has ${s.outline.length}.`);
        s.outline.splice(remove - 1, 1);
        changed.push(`removed point ${remove}`);
      }
      if (input.point !== undefined) {
        const at = int(input.point_number);
        if (at === undefined) {
          if (s.outline.length >= S.points) return fail(`An outline holds at most ${S.points} points.`);
          const point = await pointFrom(input.point, ctx.lang, notes);
          if (!point.text) return fail("A new point needs its text.");
          s.outline.push(point);
          changed.push(`added point ${s.outline.length}`);
        } else {
          if (at < 1 || at > s.outline.length) return fail(`There is no point ${at}; it has ${s.outline.length}.`);
          s.outline[at - 1] = await pointFrom(input.point, ctx.lang, notes, s.outline[at - 1]);
          changed.push(`point ${at}`);
        }
      }
      if (changed.length === 0) return fail("Nothing to change was given.");
      const saved = await saveSermon(ctx.userId, s);
      if (!saved) return fail("It could not be saved.");
      return ok({ changed, ...sermonOutline(saved, ctx.lang), notes }, { id: saved.id, title: saved.title });
    }

    if (name === "list_sermons") {
      const all = (await listSermons(ctx.userId)).map((s) => {
        const c = sermonCardOf(s);
        return { id: c.id, title: c.title, big_idea: c.bigIdea, status: c.status, points: c.points };
      });
      return ok(all.length ? { sermons: all } : { sermons: [], note: "They have none yet." });
    }

    if (name === "read_sermon") {
      const s = await readSermon(ctx.userId, String(input.id ?? ""));
      if (!s) return fail("That is not one of their sermons. Use list_sermons for the ids.");
      return ok({
        id: s.id,
        title: s.title,
        status: s.status,
        passages: s.passages.map((p) => refLabel(p, ctx.lang)),
        big_idea: s.bigIdea,
        outline: s.outline.map((p, i) => ({
          point: i + 1,
          text: p.text,
          subpoints: p.subpoints,
          passage: p.passage ? refLabel(p.passage, ctx.lang) : undefined,
        })),
        illustrations: s.illustrations,
        application: s.application,
        closing: s.closing,
      });
    }

    if (name === "my_journal") {
      const j = await journal(ctx);
      return ok(
        j.bookmarks.length || j.notes.length
          ? j
          : { bookmarks: [], notes: [], note: "They have not bookmarked or noted anything yet." }
      );
    }

    if (name === "my_collections") {
      const all = await collectionsOf(ctx.userId, ctx.lang);
      return ok({
        ...all,
        note: "A verse sits in one collection at a time. 'shared' means a public link exists, which shows the collection as it was when they last shared it.",
      });
    }

    if (name === "create_collection") {
      const made = await createCollection(ctx.userId, text(input.name, 80));
      if (!made.ok) return fail(made.error);
      const wanted = Array.isArray(input.verses) ? input.verses.slice(0, 40) : [];
      const filed = await fileVerses(ctx, made.id, wanted, {});
      return ok(
        {
          collection: made.name,
          id: made.id,
          ...(made.existed ? { note: "They already had a collection by that name, so it was used." } : { created: true }),
          ...(wanted.length ? said(filed) : {}),
        },
        undefined,
        undefined,
        "marks"
      );
    }

    if (name === "add_to_collection") {
      const wanted = Array.isArray(input.verses) ? input.verses.slice(0, 40) : [];
      if (!wanted.length) return fail("Say which verse to add.");
      const filed = await fileVerses(ctx, text(input.collection, 80), wanted, {
        label: wanted.length === 1 ? text(input.label, 80) : "",
        move: input.move === true,
      });
      if (filed.error) return fail(filed.error);
      const changed = filed.added.length + filed.moved.length > 0;
      return ok(said(filed), undefined, undefined, changed ? "marks" : undefined);
    }

    if (name === "remove_from_collection") {
      const ref = await passageOf(input.verse, ctx.lang);
      if (!ref) return fail("There is no such verse. Check the book's name, the chapter and the verse.");
      const gone = await removeFromCollection(
        ctx.userId,
        text(input.collection, 80),
        ref,
        input.unbookmark === true
      );
      if (gone.status === "error") return fail(gone.error);
      if (gone.status === "absent") {
        return fail(`${refLabel(ref, ctx.lang)} is not in "${gone.collection}". Look at my_collections to see what is.`);
      }
      return ok(
        {
          removed: refLabel(gone.ref, ctx.lang),
          from: gone.collection,
          note: gone.unhighlighted
            ? "The bookmark is gone as well."
            : "It is still bookmarked, under Unsorted in their Journal.",
          ...(gone.shared ? { shared: SHARED_NOTE } : {}),
        },
        undefined,
        undefined,
        "marks"
      );
    }

    if (name === "my_notes") {
      let bookNr: number | undefined;
      if (input.book) {
        const book = findBook(String(input.book));
        if (!book) return fail(`There is no book called "${String(input.book)}".`);
        bookNr = book.nr;
      }
      const found = await notesOf(ctx.userId, ctx.lang, bookNr, bookNr ? int(input.chapter) : undefined);
      return ok(
        found.notes.length
          ? found
          : { notes: [], note: bookNr ? "They have no notes there." : "They have not written any notes yet." }
      );
    }

    if (name === "write_note") {
      const verse = int(input.verse);
      const read = verse
        ? await readPassage(ctx.lang, String(input.book ?? ""), Number(input.chapter), verse, verse)
        : null;
      if (!read) return fail("There is no such verse. A note is written on one verse: check the book's name, the chapter and the verse.");
      const body = typeof input.text === "string" ? input.text : "";
      const done = await writeNote(ctx.userId, read.ref, body);
      if (done.status === "none") return fail(`There is no note on ${read.label} to remove.`);
      return ok(
        {
          [done.status]: read.label,
          ...(done.before ? { it_read_before: done.before } : {}),
          ...(done.cut ? { note: `It was longer than a note can be (${NOTE_MAX} characters) and was cut there. Tell them.` } : {}),
        },
        undefined,
        undefined,
        "notes"
      );
    }

    if (name === "my_reading") {
      const r = await readingOf(ctx.userId, ctx.lang, ctx.today);
      return ok({
        ...r,
        ...(r.plans.length ? {} : { plans_note: "They are not on a reading plan." }),
        note: "Days counted are days they read in The Word; the app keeps no other record of visits. A quiet stretch is not a failing: encourage, never scold.",
      });
    }

    if (name === "my_wall") {
      const verses = await wallOf(ctx.userId, ctx.lang);
      return ok({
        verses,
        note: verses.length
          ? "These are the verses only. Their prayer requests are private: you cannot see them, so do not speak as though you can."
          : "They have not hung a verse on their wall. Their prayer requests are private: you cannot see them.",
      });
    }

    if (name === "remember") {
      const note = text(input.note, 300);
      if (!note) return fail("There was nothing to keep.");
      await addMemory(ctx.userId, note);
      return ok({ kept: true });
    }

    return fail(`There is no tool called ${name}.`);
  } catch (err) {
    console.error("barnabas: tool failed", name, (err as Error)?.message);
    return fail("That did not work just now. Say so plainly, and offer to try again.");
  }
}
