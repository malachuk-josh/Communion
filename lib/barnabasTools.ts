// What Barnabas can do, and nothing else.
//
// Every tool acts on the reader's own things only — the id it is run for is
// the session's, never anything he was told — and none of them deletes. A
// devotional is removed by the reader, from the Journal.

import { getBook } from "@/lib/bible";
import { parseBmKey } from "@/lib/bookmarkKey";
import { db, keys } from "@/lib/db";
import {
  addMemory,
  cardOf,
  listDevotionals,
  readDevotional,
  saveDevotional,
} from "@/lib/barnabas";
import { quoteOf, readPassage, refLabel, type ScriptureLang } from "@/lib/barnabasScripture";
import {
  DEVOTIONAL_LIMITS as L,
  type Devotional,
  type DevotionalDay,
} from "@/lib/barnabasTypes";

export interface ToolContext {
  userId: string;
  lang: ScriptureLang;
}

export interface ToolResult {
  content: string;
  isError: boolean;
  /** a devotional this call saved or changed, for the button under the reply */
  link?: { id: string; title: string };
}

const ok = (content: unknown, link?: ToolResult["link"]): ToolResult => ({
  content: typeof content === "string" ? content : JSON.stringify(content),
  isError: false,
  link,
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

/** The definitions sent with every request. Stable, so they cache. */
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
    name: "my_journal",
    description:
      "The reader's most recent highlighted verses and their own notes on verses, from their Journal. Only when they ask you to build from what they have been reading or marking, or agree to it.",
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
  return "";
}

const text = (v: unknown, max: number): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";
const int = (v: unknown): number | undefined =>
  Number.isInteger(v) ? (v as number) : undefined;

/** One day as it will be kept, with the passage written from the app's text. */
async function dayFrom(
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
  const highlights = Object.entries(marks)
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
  return { highlights, notes: notes.slice(0, 30) };
}

export async function runTool(
  name: string,
  raw: unknown,
  ctx: ToolContext
): Promise<ToolResult> {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  try {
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

    if (name === "my_journal") {
      const j = await journal(ctx);
      return ok(
        j.highlights.length || j.notes.length
          ? j
          : { highlights: [], notes: [], note: "They have not highlighted or noted anything yet." }
      );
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
