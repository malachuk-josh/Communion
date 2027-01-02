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
  /** the reading plan made from it, a day of it a day, once there is one */
  plan?: string;
  /** one of the reference pieces the app put there (lib/barnabasExamples) */
  example?: boolean;
  /** the link it is shared by, once it has been shared */
  share?: string;
  /** added from someone's link: the link, and the name they shared it under */
  from?: string;
  sharedBy?: string;
  createdAt: number;
  updatedAt: number;
}

export const SERMON_STATUSES = ["idea", "drafting", "ready", "preached"] as const;
export type SermonStatus = (typeof SERMON_STATUSES)[number];

/** One point of a sermon's outline. */
export interface OutlinePoint {
  text: string;
  subpoints: string[];
  passage?: PassageRef;
  /** the verse word for word, from the text the app ships */
  passageText?: string;
  translation?: string;
}

/** A sermon, lesson or talk the reader is preparing. */
export interface Sermon {
  id: string;
  title: string;
  lang: "en" | "es";
  /** the passages it is preached from */
  passages: PassageRef[];
  /** the one sentence the whole sermon says */
  bigIdea: string;
  outline: OutlinePoint[];
  illustrations: string;
  application: string;
  closing: string;
  status: SermonStatus;
  /** one of the reference pieces the app put there (lib/barnabasExamples) */
  example?: boolean;
  /** the link it is shared by, once it has been shared */
  share?: string;
  /** added from someone's link: the link, and the name they shared it under */
  from?: string;
  sharedBy?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SermonCard {
  id: string;
  title: string;
  bigIdea: string;
  passages: PassageRef[];
  points: number;
  status: SermonStatus;
  example?: boolean;
  sharedBy?: string;
  updatedAt: number;
}

/** What the list shows. */
export interface DevotionalCard {
  id: string;
  title: string;
  summary: string;
  days: number;
  example?: boolean;
  sharedBy?: string;
  updatedAt: number;
}

/** A line of the conversation as the reader sees it. */
export interface ShownTurn {
  role: "user" | "assistant";
  text: string;
  /** devotionals this reply saved or changed */
  links?: { id: string; title: string }[];
  /** it ended before he had finished: he went quiet, or ran out of time */
  cut?: "stopped" | "slow";
}

/** What a share link shows: the piece as it was when it was last shared. */
export type SharedPiece = (
  | { kind: "devotional"; devotional: Devotional }
  | { kind: "sermon"; sermon: Sermon }
) & {
  sharedBy: string;
  /** the id of the reader's own copy, when they have already added it */
  mine?: string;
};

export interface BarnabasStatus {
  /** whether this reader may talk with Barnabas, and so build with him: any signed-in account */
  on: boolean;
  /** whether they have a library of devotionals and sermons: every account does */
  library?: boolean;
  /** whether the deployment has a key to answer with */
  ready?: boolean;
  /** turns left today; absent for no limit */
  left?: number;
  perDay?: number;
  /** the day is the account's day of questions, spent on verses too */
  shared?: boolean;
  resetsAt?: number;
  devotionals?: number;
  sermons?: number;
  memory?: string;
  /** whether his replies can be heard: for the accounts the owner has chosen */
  voice?: boolean;
  /** how they may speak to him: live listening, or the device's own, one tap a turn */
  listen?: "cloud" | "device";
  /** a short sound while a spoken reply is being written */
  fillers?: boolean;
  /** which voice he is speaking in, as a short tag: clips kept for one are not played for another */
  voiceTag?: string;
  /** the conversation's id, which a reply's audio is asked for by */
  talk?: string;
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

export const SERMON_LIMITS = {
  title: 120,
  passages: 12,
  text: 4000,
  points: 30,
  point: 1000,
  subpoints: 12,
  subpoint: 600,
  quoteVerses: 12,
  kept: 60,
} as const;
