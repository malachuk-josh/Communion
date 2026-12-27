// The shapes Barnabas and the Journal pass between them. No server code, so
// the browser can import it.

/** A passage in one chapter: book number, chapter, first verse, last verse. */
export interface PassageRef {
  b: number;
  c: number;
  v: number;
  end: number;
}

export interface DevotionalDay {
  title: string;
  passage?: PassageRef;
  /** the passage word for word, from the text the app ships */
  passageText?: string;
  /** which text that is: "KJV" or "RV1909" */
  translation?: string;
  reflection: string;
  questions: string[];
  prayer: string;
}

export interface Devotional {
  id: string;
  title: string;
  /** a sentence on what it is for */
  summary: string;
  lang: "en" | "es";
  days: DevotionalDay[];
  createdAt: number;
  updatedAt: number;
}

/** What the list shows. */
export interface DevotionalCard {
  id: string;
  title: string;
  summary: string;
  days: number;
  updatedAt: number;
}

/** A line of the conversation as the reader sees it. */
export interface ShownTurn {
  role: "user" | "assistant";
  text: string;
  /** devotionals this reply saved or changed */
  links?: { id: string; title: string }[];
}

export interface BarnabasStatus {
  /** whether this reader has Barnabas at all */
  on: boolean;
  /** whether the deployment has a key to answer with */
  ready?: boolean;
  /** turns left today; absent for no limit */
  left?: number;
  perDay?: number;
  resetsAt?: number;
  devotionals?: number;
  memory?: string;
  turns?: ShownTurn[];
}

export const DEVOTIONAL_LIMITS = {
  title: 120,
  summary: 400,
  days: 31,
  dayTitle: 120,
  reflection: 4000,
  questions: 8,
  question: 400,
  prayer: 1500,
  /** how many verses of a passage are written out in full */
  quoteVerses: 12,
  /** how many a reader may keep */
  kept: 40,
} as const;
