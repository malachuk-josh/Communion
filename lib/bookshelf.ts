"use client";

// The Bookshelf: books to read beside Scripture, in the Discover tab.
//
// Each book is a folder under public/books/<slug>, written by
// scripts/build-book.mjs from the book's typeset PDF: book.json with the
// contents and the cover, one JSON file per part (the front matter, each
// chapter, the back matter), and the illustrations. They are fetched as they
// are opened, and stored for offline reading when the book is downloaded in
// Settings — the service worker treats /books/ as data, like the Bible.
//
// What is said about a book on the shelf — its blurb, in both languages — is
// here rather than in the book's own files, because the files are the book and
// the blurb is the app talking about it.

import { api } from "@/lib/client";
import { parsePassage } from "@/lib/passage";
import { readLocal, writeLocal } from "@/lib/storage";

export interface ShelfBook {
  slug: string;
  title: string;
  /** which volume of a work in more than one, as its cover names it */
  subtitle?: string;
  author: string;
  /** the language the book is written in; the shelf says so when it differs */
  lang: "en" | "es";
  blurb: { en: string; es: string };
  /** its chapter-a-day plan, in lib/plans */
  plan?: string;
  /** what a day of that plan reads, where it is not a chapter */
  unit?: "book" | "canto";
  /** the book that carries on from this one, offered at its end */
  sequel?: string;
}

export const SHELF: ShelfBook[] = [
  {
    slug: "from-this-world",
    title: "From This World to the Next",
    subtitle: "Part One",
    author: "John Bunyan",
    lang: "en",
    blurb: {
      en: "The Pilgrim’s Progress, retold in modern English: Bunyan’s story scene for scene, with nothing added and nothing taken away. His verses are kept as rhymed verse and his Bible references stand where he placed them. Illustrated.",
      es: "El progreso del peregrino, contado de nuevo en inglés moderno: la historia de Bunyan escena por escena, sin añadir ni quitar nada. Sus versos siguen siendo versos rimados y sus referencias bíblicas están donde él las puso. Ilustrado.",
    },
    plan: "pilgrim21",
    sequel: "from-this-world-part-two",
  },
  {
    slug: "from-this-world-part-two",
    title: "From This World to the Next",
    subtitle: "Part Two: Christiana’s Journey",
    author: "John Bunyan",
    lang: "en",
    blurb: {
      en: "The second part of The Pilgrim’s Progress in modern English. Six years after Christian’s journey, his wife Christiana, their four sons and their neighbor Mercy set out on the same road, with Mr. Great-heart as their guide. Scene for scene, nothing added or removed. Illustrated.",
      es: "La segunda parte de El progreso del peregrino en inglés moderno. Seis años después del viaje de Cristiano, su esposa Cristiana, sus cuatro hijos y su vecina Misericordia emprenden el mismo camino, con el señor Gran-corazón como guía. Escena por escena, sin añadir ni quitar nada. Ilustrado.",
    },
    plan: "pilgrimtwo16",
  },
  {
    slug: "siege-of-mansoul",
    title: "The Siege of Mansoul",
    author: "John Bunyan",
    lang: "en",
    blurb: {
      en: "Bunyan’s Holy War, retold in modern English. The town of Mansoul, built by King Shaddai for his own delight, is taken by the giant Diabolus, besieged and won back by the King’s son Emmanuel, lost again through its own carelessness, and delivered at last. Scene for scene, nothing added or removed. Illustrated.",
      es: "La guerra santa de Bunyan, contada de nuevo en inglés moderno. La ciudad de Mansoul, el alma del hombre, construida por el rey Shaddai para su propio deleite, es tomada por el gigante Diabolus, sitiada y reconquistada por Emanuel, el hijo del rey, perdida otra vez por su propio descuido y, al fin, liberada. Escena por escena, sin añadir ni quitar nada. Ilustrado.",
    },
    plan: "siege23",
  },
  {
    slug: "the-fall",
    title: "The Fall",
    subtitle: "Paradise Lost",
    author: "John Milton",
    lang: "en",
    blurb: {
      en: "Paradise Lost, rendered in modern English verse: Milton’s epic line for line, still in unrhymed blank verse, in his twelve Books, each with his own Argument and brief notes on what a reader today is least likely to know. Nothing added and nothing cut. Illustrated with engravings.",
      es: "El paraíso perdido, vertido en verso inglés moderno: la épica de Milton verso a verso, todavía en verso blanco sin rima, en sus doce libros, cada uno con su propio argumento y breves notas sobre lo que un lector de hoy menos conoce. Sin añadir ni quitar nada. Ilustrado con grabados.",
    },
    plan: "fall12",
    unit: "book",
  },
  {
    slug: "divine-comedy",
    title: "The Divine Comedy",
    subtitle: "Longfellow’s translation",
    author: "Dante Alighieri",
    lang: "en",
    blurb: {
      en: "Dante’s journey through Hell, Purgatory and Paradise, in Henry Wadsworth Longfellow’s translation of 1867, line for line with the Italian. All one hundred cantos, each headed by a summary of what happens in it, with two pictures to every canto.",
      es: "El viaje de Dante por el Infierno, el Purgatorio y el Paraíso, en la traducción inglesa de Henry Wadsworth Longfellow de 1867, verso a verso con el italiano. Los cien cantos, cada uno encabezado por un resumen de lo que ocurre en él, con dos ilustraciones en cada canto.",
    },
    plan: "comedy100",
    unit: "canto",
  },
  {
    slug: "book-of-enoch",
    title: "The Book of Enoch",
    subtitle: "1 Enoch, in modern English",
    author: "After R. H. Charles’s translation (1917)",
    lang: "en",
    blurb: {
      en: "The ancient book of Enoch, who walked with God: the fall of the Watchers, Enoch’s journeys through heaven and earth, his visions of the Son of Man and the judgment to come, the laws of the sun, moon and stars, and his last words to his children. The Letter of Jude quotes it. R. H. Charles’s translation of 1917 in modern English, verse for verse, with nothing added and nothing taken away. From the world of Scripture, written near its time, but not Scripture: the words of godly men, and their imaginings of God and His story, not the word of God. Where it touches the Bible, the verse is a tap away: let Scripture be the judge.",
      es: "El antiguo libro de Enoc, el que caminó con Dios: la caída de los Vigilantes, los viajes de Enoc por el cielo y la tierra, sus visiones del Hijo del Hombre y del juicio venidero, las leyes del sol, la luna y las estrellas, y sus últimas palabras a sus hijos. La Epístola de Judas lo cita. La traducción de R. H. Charles de 1917 en inglés moderno, versículo por versículo, sin añadir ni quitar nada. Del mundo de las Escrituras, escrito cerca de su tiempo, pero no Escritura: palabras de hombres piadosos, y lo que imaginaron de Dios y de Su historia, no la palabra de Dios. Donde toca la Biblia, el versículo está a un toque: que la Escritura sea el juez.",
    },
  },
  {
    slug: "book-of-jasher",
    title: "The Book of Jasher",
    subtitle: "Sefer haYashar, in modern English",
    author: "After the English translation of 1840",
    lang: "en",
    blurb: {
      en: "The Bible twice names a book of Jasher, now lost; this is the Hebrew book that bears its name, a medieval retelling of the story from Adam to the judges filled out with the legends of Jewish tradition: Abraham in Nimrod’s furnace, Joseph in Egypt, Moses king of Cush, the sun standing still at Gibeon. The English translation of 1840 in modern English, verse for verse, with nothing added and nothing taken away. From the world of Scripture, but not Scripture: the words of godly men, and their imaginings of God and His story, not the word of God. Where it touches the Bible, the verse is a tap away: let Scripture be the judge.",
      es: "La Biblia nombra dos veces un libro de Jaser, hoy perdido; este es el libro hebreo que lleva su nombre, un relato medieval de la historia desde Adán hasta los jueces, completado con las leyendas de la tradición judía: Abraham en el horno de Nimrod, José en Egipto, Moisés rey de Cus, el sol detenido en Gabaón. La traducción inglesa de 1840 en inglés moderno, versículo por versículo, sin añadir ni quitar nada. Del mundo de las Escrituras, pero no Escritura: palabras de hombres piadosos, y lo que imaginaron de Dios y de Su historia, no la palabra de Dios. Donde toca la Biblia, el versículo está a un toque: que la Escritura sea el juez.",
    },
  },
  {
    slug: "book-of-jubilees",
    title: "The Book of Jubilees",
    subtitle: "The Little Genesis, in modern English",
    author: "After R. H. Charles’s translation (1913)",
    lang: "en",
    blurb: {
      en: "On Mount Sinai the angel of the presence tells Moses the whole story from the creation to the exodus, read from the heavenly tablets and dated by jubilees of forty-nine years: Genesis told again, with the patriarchs keeping the feasts, Mastema and his spirits, Abram burning the house of idols. Written in Hebrew in the second century before Christ and found among the Dead Sea Scrolls. R. H. Charles’s translation in modern English, verse for verse, with nothing added and nothing taken away. From the world of Scripture, written near its time, but not Scripture: the words of godly men, and their imaginings of God and His story, not the word of God. Where it touches the Bible, the verse is a tap away: let Scripture be the judge.",
      es: "En el monte Sinaí el ángel de la presencia cuenta a Moisés toda la historia desde la creación hasta el éxodo, leída en las tablas celestiales y fechada por jubileos de cuarenta y nueve años: el Génesis contado de nuevo, con los patriarcas guardando las fiestas, Mastema y sus espíritus, Abram quemando la casa de los ídolos. Escrito en hebreo en el siglo II antes de Cristo y hallado entre los manuscritos del mar Muerto. La traducción de R. H. Charles en inglés moderno, versículo por versículo, sin añadir ni quitar nada. Del mundo de las Escrituras, escrito cerca de su tiempo, pero no Escritura: palabras de hombres piadosos, y lo que imaginaron de Dios y de Su historia, no la palabra de Dios. Donde toca la Biblia, el versículo está a un toque: que la Escritura sea el juez.",
    },
  },
  {
    slug: "apocrypha",
    title: "The Apocrypha",
    subtitle: "Fourteen books, in modern English",
    author: "After the King James Version (1611)",
    lang: "en",
    blurb: {
      en: "The fourteen books printed between the Testaments in the King James Bible of 1611: the histories of Esdras and the Maccabees, the stories of Tobit and the angel Raphael, of Judith, Susanna, and Bel and the Dragon, the Wisdom of Solomon and the sayings of Ecclesiasticus, Baruch, the Prayer of Manasses and the Rest of Esther. The King James text in modern English, verse for verse, with nothing added and nothing taken away. From the world of Scripture, written near its time, but not Scripture: the words of godly men, and their imaginings of God and His story, not the word of God. Where it touches the Bible, the verse is a tap away: let Scripture be the judge.",
      es: "Los catorce libros impresos entre los dos Testamentos en la Biblia del rey Jacobo de 1611: las historias de Esdras y de los Macabeos, los relatos de Tobías y el ángel Rafael, de Judit, de Susana y de Bel y el Dragón, la Sabiduría de Salomón y las sentencias del Eclesiástico, Baruc, la Oración de Manasés y el resto de Ester. El texto del rey Jacobo en inglés moderno, versículo por versículo, sin añadir ni quitar nada. Del mundo de las Escrituras, escrito cerca de su tiempo, pero no Escritura: palabras de hombres piadosos, y lo que imaginaron de Dios y de Su historia, no la palabra de Dios. Donde toca la Biblia, el versículo está a un toque: que la Escritura sea el juez.",
    },
  },
  {
    slug: "sion",
    title: "Sion",
    author: "Jack Malachuk",
    lang: "en",
    blurb: {
      en: "A novel of faith in a far future, where a church has promised its people everything and asks only that they never look too closely. It is a story about mercy, memory and the cost of believing. Illustrated throughout.",
      es: "Una novela de fe en un futuro lejano, donde una iglesia lo ha prometido todo a su pueblo y solo le pide que nunca mire demasiado de cerca. Es una historia sobre la misericordia, la memoria y el precio de creer. Ilustrada de principio a fin.",
    },
    plan: "sion32",
  },
];

export function shelfBook(slug: string | null | undefined): ShelfBook | undefined {
  return SHELF.find((b) => b.slug === slug);
}

// ---- what the files hold -----------------------------------------------------

export interface BookImage {
  src: string;
  w: number;
  h: number;
  /** what the picture shows, where the book gives it a title */
  alt?: string;
  /** the same picture larger, fetched only to be looked at closely */
  full?: string;
}

export interface ContentsEntry {
  id: string;
  /** "Chapter 1", where the part is a chapter */
  label?: string;
  /** the part of the work it is in — The Divine Comedy's Inferno — whose own
   *  page is the entry titled the same */
  group?: string;
  title: string;
  words: number;
}

/**
 * A part's name standing alone, where it is not a numbered chapter (those say
 * "Chapter 5 · …" for themselves): "Interlude · The Record", for a part named
 * as well as titled, or "Inferno · Canto I", where cantos repeat.
 */
export function partName(e: { label?: string; group?: string; title: string }): string {
  if (e.label && !/\d/.test(e.label)) return `${e.label} · ${e.title}`;
  return e.group && e.group !== e.title ? `${e.group} · ${e.title}` : e.title;
}

export interface BookIndex {
  slug: string;
  title: string;
  author: string;
  /** "Part One": the heading over the chapters, from the book's own title page */
  part?: string;
  cover: BookImage;
  contents: ContentsEntry[];
}

/**
 * One block of a part. Inline text carries <i> and <b> and nothing else, and
 * Bible references stay in the text in their brackets, as printed.
 *
 * A poem in Books (The Fall) adds three: its engravings where they stand in
 * the verse (`img`), the poet's prose Argument at a Book's head and the notes
 * at its end (a paragraph's `style`), and the notes' own title (`section`).
 * A novel's letters and records, set in from its margin, are paragraphs in
 * the style "quote"; an epigraph at a chapter's head is a "source" saying
 * what the document is, then the "epigraph" itself.
 */
export type Block =
  | { p: string; drop?: boolean; style?: "argument" | "note" | "quote" | "source" | "epigraph" }
  | { v: string[][] }
  | { h: string }
  | { img: BookImage }
  | { section: string }
  | { table: { head: string[]; rows: string[][] } };

export interface BookPart {
  id: string;
  label?: string;
  group?: string;
  title: string;
  image?: BookImage;
  blocks: Block[];
}

export const bookUrl = (slug: string, file: string) => `/books/${slug}/${file}`;

/** Where a picture's larger copy is, if it has one. */
export const fullUrl = (slug: string, img?: { full?: string } | null) =>
  img?.full ? bookUrl(slug, img.full) : undefined;

const indexes = new Map<string, Promise<BookIndex>>();

export function fetchBookIndex(slug: string): Promise<BookIndex> {
  let found = indexes.get(slug);
  if (!found) {
    found = fetch(bookUrl(slug, "book.json")).then((res) => {
      if (!res.ok) throw new Error(`book ${slug}: ${res.status}`);
      return res.json() as Promise<BookIndex>;
    });
    // a failure is not remembered, so coming back online can try again
    found.catch(() => indexes.delete(slug));
    indexes.set(slug, found);
  }
  return found;
}

export async function fetchBookPart(slug: string, id: string): Promise<BookPart> {
  const res = await fetch(bookUrl(slug, `${id}.json`));
  if (!res.ok) throw new Error(`book ${slug}/${id}: ${res.status}`);
  return res.json() as Promise<BookPart>;
}

/** Where a part opens: the book's own page, or one of its parts. */
export function bookHref(slug: string, part?: string, from?: string): string {
  const q = new URLSearchParams({ b: slug });
  if (part) q.set("p", part);
  if (from) q.set("from", from);
  return `/bookshelf?${q.toString()}`;
}

// ---- where the reader is ------------------------------------------------------

/**
 * A reader's place in a book: which part, and how far down it, as a fraction
 * of the part's height so a different text size or screen still lands near
 * the same sentence. `ts` decides between this device and the account.
 */
export interface Place {
  part: string;
  at: number;
  ts: number;
}

const placeKey = (slug: string) => `communion.shelf.${slug}`;

export function readPlace(slug: string): Place | null {
  try {
    const raw = readLocal(placeKey(slug));
    if (!raw) return null;
    const place = JSON.parse(raw) as Place;
    return typeof place.part === "string" ? place : null;
  } catch {
    return null;
  }
}

let sendTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Remember the place here at once, and on the account a moment later: a
 * reader scrolling sends one save when they settle, not one per frame.
 */
export function writePlace(slug: string, part: string, at: number): void {
  const place: Place = { part, at: Math.min(1, Math.max(0, at)), ts: Date.now() };
  writeLocal(placeKey(slug), JSON.stringify(place));
  if (sendTimer) clearTimeout(sendTimer);
  sendTimer = setTimeout(() => {
    sendTimer = null;
    void api("/api/bookshelf/place", {
      method: "PUT",
      body: { book: slug, ...place },
    }).catch(() => {
      // offline or signed out: this device still has it, and the next save
      // carries it to the account
    });
  }, 2500);
}

/**
 * The newer of this device's place and the account's, so a reader who moved
 * on on their phone opens on that place on their tablet. The account's copy
 * is kept here once it has won.
 */
export async function syncPlace(slug: string): Promise<Place | null> {
  const local = readPlace(slug);
  try {
    const res = await api<{ place: Place | null }>(
      `/api/bookshelf/place?book=${encodeURIComponent(slug)}`
    );
    const remote = res.place;
    if (remote && (!local || remote.ts > local.ts)) {
      writeLocal(placeKey(slug), JSON.stringify(remote));
      return remote;
    }
  } catch {
    // offline, or no account: what this device knows is the answer
  }
  return local;
}

// ---- Bible references in the text -----------------------------------------------

/**
 * Bunyan's abbreviations that are not a unique beginning of a book's name.
 * "Phil." could be Philippians or Philemon, and he means Philippians; "Jas."
 * is how James was abbreviated for centuries and is no prefix of it.
 */
const BUNYAN: Record<string, string> = {
  phil: "philippians",
  jas: "james",
  cant: "song of solomon",
  eccles: "ecclesiastes",
};

export interface BookRef {
  /** the reference as printed, for the button's text */
  text: string;
  b: number;
  c: number;
  /** a verse, or nothing for a whole chapter ("Rom. 3") */
  v?: number;
  /** last verse of a range in the same chapter */
  ve?: number;
  /** further single verses in the same chapter: "2:11, 17" */
  more?: number[];
}

/** Books of one chapter, where "Jude 14" is a verse and not a chapter. */
const ONE_CHAPTER = new Set([31, 57, 63, 64, 65]);

/**
 * Read one bracket's worth of references — "Isa. 64:6; Luke 14:33" — into
 * pieces. A chapter on its own ("Rom. 3") is the whole chapter; a piece that
 * is only numbers ("16:21", or "25" after "Matt. 13") belongs to the book
 * before it; "2:11, 17" is two verses of one chapter, and "see vv. 22-26" more
 * verses of the chapter named before it. A piece that cannot be read comes
 * back as text, so it is still printed, just not tappable.
 */
export function readRefs(inside: string): Array<BookRef | string> {
  let lastBook = "";
  let previous: BookRef | null = null;
  return inside.split(/;\s*/).map((raw) => {
    const piece = raw.trim();
    // "see vv. 22-26" after "James 1:27": more verses of the chapter just named
    const vv = piece.match(/^(?:see\s+)?vv?\.\s*(\d+)(?:[-–](\d+))?$/i);
    if (vv) {
      if (!previous) return piece;
      const from = Number(vv[1]);
      const to = vv[2] ? Number(vv[2]) : 0;
      return { text: piece, b: previous.b, c: previous.c, v: from, ...(to > from ? { ve: to } : {}) };
    }
    // book, chapter, then a verse, the end of a range and further verses — any
    // of them missing. "Jude 14-15" is a range with no colon at all; the
    // further verses may be a range of their own ("Ps. 2:2, 6–8").
    const named = piece.match(
      /^((?:[1-3]\s)?[A-Za-z][A-Za-z. ]*?)\.?\s+(\d+)(?::(\d+))?(?:[-–](\d+))?((?:,\s*\d+(?:[-–]\d+)?)*)$/
    );
    const bare = named ? null : piece.match(/^(\d+)(?::(\d+))?(?:[-–](\d+))?((?:,\s*\d+(?:[-–]\d+)?)*)$/);
    if (!named && !(bare && lastBook)) return piece;
    const name = named ? named[1].trim().replace(/\.$/, "") : lastBook;
    const [c, v, ve, list] = named ? named.slice(2) : bare!.slice(1);
    if (named) lastBook = name;
    const key = name.toLowerCase().replace(/\./g, "").trim();
    const found = parsePassage(`${BUNYAN[key] ?? name} ${numbersFor(key, c, v)}`);
    if (!found) return piece;
    // "Jude 14", "3 John 5-6": a one-chapter book's numbers are its verses
    if (ONE_CHAPTER.has(found.bookNr) && !v) {
      const end = ve ? Number(ve) : 0;
      return (previous = {
        text: piece,
        b: found.bookNr,
        c: 1,
        v: Number(c),
        ...(end > Number(c) ? { ve: end } : {}),
      });
    }
    const first = v ? Number(v) : undefined;
    // a range of whole chapters ("Matt. 5-7") opens at its first chapter
    const last = v && ve ? Number(ve) : undefined;
    const more: number[] = [];
    for (const [, from, to] of list ? list.matchAll(/(\d+)(?:[-–](\d+))?/g) : []) {
      for (let n = Number(from); n <= Number(to ?? from); n++) more.push(n);
    }
    return (previous = {
      text: piece,
      b: found.bookNr,
      c: found.chapter,
      ...(first ? { v: first } : {}),
      ...(first && last && last > first ? { ve: last } : {}),
      ...(more.length ? { more } : {}),
    });
  });
}

/**
 * What to hand the passage parser for the number part: "1" for a one-chapter
 * book cited by verse alone, since its "chapter 14" does not exist and the
 * parser would refuse it.
 */
const ONE_CHAPTER_NAMES = new Set(["jude", "obad", "obadiah", "philem", "philemon", "2 john", "3 john"]);

function numbersFor(key: string, c: string, v?: string): string {
  if (!v && ONE_CHAPTER_NAMES.has(key)) return "1";
  return v ? `${c}:${v}` : c;
}
