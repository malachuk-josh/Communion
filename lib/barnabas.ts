// Barnabas: the companion in the Journal who builds devotionals out of a
// conversation. Brought over from the Barnabas app, where he does this for
// ministry leaders; here he does it for one reader at a time.
//
// This file is what the server keeps for him:
//
//   who has him     switched on per account by the owner, from the dashboard.
//                   The owner always has him. Nobody else does until they are
//                   given him — every turn is paid for from the owner's key,
//                   on a far dearer model than Illumination's.
//   a day's tally   turns and tokens, so the owner can see what he is used
//                   for; and a ceiling on turns a day for each reader.
//   the talk        one conversation per reader, whole, because his turns
//                   carry tool calls and their results and the model must be
//                   handed them back exactly as they were.
//   what he keeps   a short note of what the reader has asked him to bear in
//                   mind, which they can read and clear.
//   devotionals     what the two of them have built.

import { randomUUID } from "crypto";
import { isOwner } from "@/lib/admin";
import { resolvedBarnabas } from "@/lib/barnabasSettings";
import { getBook } from "@/lib/bible";
import {
  MAX_DAYS,
  cleanName,
  newCustomId,
  readCustomPlan,
  removeCustomPlan,
  writeCustomPlan,
  type Ref,
} from "@/lib/customPlans";
import { db, keys } from "@/lib/db";
import {
  DEVOTIONAL_LIMITS,
  SERMON_LIMITS,
  type Devotional,
  type DevotionalCard,
  type Sermon,
  type SermonCard,
  type SharedPiece,
  type ShownTurn,
} from "@/lib/barnabasTypes";

/** Turns a day for a reader who has him. The owner has no ceiling. */
export const TURNS_PER_DAY = 40;
/** A reader's message, at most. */
export const MAX_MESSAGE = 4000;
/** A conversation this long is started afresh rather than carried on. */
export const MAX_TURNS = 40;
const MAX_CONVERSATION_BYTES = 600_000;
export const MAX_MEMORY = 2000;
const DAY_TTL_SECONDS = 40 * 24 * 60 * 60;

export function barnabasConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY?.trim();
}

/** Where there is sign-in, only a signed-in account can be given him. */
export function accountsOnly(): boolean {
  return !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
}

function signedIn(userId: string): boolean {
  return userId.startsWith("user_") || !accountsOnly();
}

// ---- who has him ----------------------------------------------------------

export async function barnabasIds(): Promise<string[]> {
  return db().smembers(keys.barnabasUsers);
}

export async function hasBarnabas(userId: string | null): Promise<boolean> {
  if (!userId) return false;
  if (isOwner(userId)) return true;
  if (!signedIn(userId)) return false;
  return (await barnabasIds()).includes(userId);
}

/**
 * Whether there is somewhere to keep devotionals and sermons for them. Every
 * reader the app knows has one, with or without Barnabas himself: what he
 * built with one reader can be shared with another, and read there.
 */
export function hasLibrary(userId: string | null): userId is string {
  return !!userId;
}

export async function setBarnabas(userId: string, on: boolean): Promise<void> {
  if (isOwner(userId)) return;
  if (on) await db().sadd(keys.barnabasUsers, userId);
  else await db().srem(keys.barnabasUsers, userId);
}

// ---- a day's tally --------------------------------------------------------

export function utcDay(at = Date.now()): string {
  return new Date(at).toISOString().slice(0, 10);
}

export function nextReset(at = Date.now()): number {
  const d = new Date(at);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

/** Turns left today, or null for no ceiling. */
export async function turnsLeft(userId: string): Promise<number | null> {
  if (isOwner(userId)) return null;
  const day = (await db().hgetall(keys.barnabasDay(utcDay()))) ?? {};
  return Math.max(0, TURNS_PER_DAY - (Number(day[`t:${userId}`]) || 0));
}

/** Take one turn out of today, or say there are none. */
export async function takeTurn(
  userId: string
): Promise<{ ok: true; day: string; left: number | null } | { ok: false }> {
  const kv = db();
  const day = utcDay();
  const key = keys.barnabasDay(day);
  const mine = await kv.hincrby(key, `t:${userId}`, 1);
  if (!isOwner(userId) && mine > TURNS_PER_DAY) {
    await kv.hincrby(key, `t:${userId}`, -1);
    return { ok: false };
  }
  await kv.hincrby(key, "t", 1);
  await kv.expire(key, DAY_TTL_SECONDS);
  return { ok: true, day, left: isOwner(userId) ? null : TURNS_PER_DAY - mine };
}

/** A turn that never reached him is not counted. */
export async function giveBackTurn(userId: string, day: string): Promise<void> {
  const key = keys.barnabasDay(day);
  await db().hincrby(key, `t:${userId}`, -1);
  await db().hincrby(key, "t", -1);
}

export interface BarnabasUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export async function recordBarnabasUsage(day: string, used: BarnabasUsage): Promise<void> {
  const kv = db();
  const key = keys.barnabasDay(day);
  const fields: [string, number][] = [
    ["in", used.input],
    ["out", used.output],
    ["cr", used.cacheRead],
    ["cw", used.cacheWrite],
  ];
  for (const [field, n] of fields) if (n) await kv.hincrby(key, field, n);
}

export interface BarnabasSummary {
  configured: boolean;
  model: string;
  perDay: number;
  accountsOnly: boolean;
  /** how many accounts have him, the owners aside */
  people: number;
  today: { turns: number; tokensIn: number; tokensOut: number };
  /** the last thirty UTC days, today included */
  month: { turns: number; tokensIn: number; tokensOut: number };
  /** today's turns by person */
  turns: Record<string, number>;
}

export async function barnabasSummary(): Promise<BarnabasSummary> {
  const kv = db();
  const now = Date.now();
  const days = await Promise.all(
    Array.from({ length: 30 }, (_, i) =>
      kv.hgetall(keys.barnabasDay(utcDay(now - i * 86_400_000)))
    )
  );
  const sum = (day: Record<string, string> | null) => ({
    turns: Number(day?.t) || 0,
    // what was read, cached or not, and what was written back
    tokensIn: (Number(day?.in) || 0) + (Number(day?.cr) || 0) + (Number(day?.cw) || 0),
    tokensOut: Number(day?.out) || 0,
  });
  const month = { turns: 0, tokensIn: 0, tokensOut: 0 };
  for (const day of days) {
    const s = sum(day);
    month.turns += s.turns;
    month.tokensIn += s.tokensIn;
    month.tokensOut += s.tokensOut;
  }
  const turns: Record<string, number> = {};
  for (const [field, n] of Object.entries(days[0] ?? {})) {
    if (field.startsWith("t:")) turns[field.slice(2)] = Number(n) || 0;
  }
  return {
    configured: barnabasConfigured(),
    model: (await resolvedBarnabas()).model,
    perDay: TURNS_PER_DAY,
    accountsOnly: accountsOnly(),
    people: (await barnabasIds()).length,
    today: sum(days[0]),
    month,
    turns,
  };
}

// ---- the talk -------------------------------------------------------------

export interface Conversation {
  id: string;
  startedAt: number;
  updatedAt: number;
  /** the language it began in, which its scripture is read in */
  lang: "en" | "es";
  /** the reader's context as it was when the talk began, kept as it was */
  context: string;
  /** what the model is handed back: every block, exactly as it was */
  messages: unknown[];
  /** what the reader sees */
  shown: ShownTurn[];
}

export async function readConversation(userId: string): Promise<Conversation | null> {
  const raw = (await db().hgetall(keys.userBarnabas(userId)))?.conv;
  if (!raw) return null;
  try {
    const conv = JSON.parse(raw) as Conversation;
    return Array.isArray(conv.messages) && Array.isArray(conv.shown) ? conv : null;
  } catch {
    return null;
  }
}

/** False when it has grown past what one more turn should be added to. */
export function roomLeft(conv: Conversation): boolean {
  const asked = conv.shown.filter((t) => t.role === "user").length;
  return asked < MAX_TURNS && JSON.stringify(conv.messages).length < MAX_CONVERSATION_BYTES;
}

export async function writeConversation(userId: string, conv: Conversation): Promise<void> {
  await db().hset(keys.userBarnabas(userId), { conv: JSON.stringify(conv) });
}

export async function clearConversation(userId: string): Promise<void> {
  await db().hdel(keys.userBarnabas(userId), "conv");
}

export function newConversation(context: string, lang: "en" | "es"): Conversation {
  const now = Date.now();
  return { id: randomUUID(), startedAt: now, updatedAt: now, lang, context, messages: [], shown: [] };
}

// ---- what he keeps --------------------------------------------------------

export async function readMemory(userId: string): Promise<string> {
  return (await db().hgetall(keys.userBarnabas(userId)))?.memory ?? "";
}

/** Add a line, letting go of the oldest when there is no more room. */
export async function addMemory(userId: string, note: string): Promise<void> {
  const line = `- ${note.replace(/\s+/g, " ").trim().slice(0, 300)}`;
  const lines = [...(await readMemory(userId)).split("\n").filter(Boolean), line];
  while (lines.join("\n").length > MAX_MEMORY && lines.length > 1) lines.shift();
  await db().hset(keys.userBarnabas(userId), { memory: lines.join("\n") });
}

export async function clearMemory(userId: string): Promise<void> {
  await db().hdel(keys.userBarnabas(userId), "memory");
}

// ---- devotionals ----------------------------------------------------------

export async function listDevotionals(userId: string): Promise<Devotional[]> {
  const all = (await db().hgetall(keys.userDevotionals(userId))) ?? {};
  const out: Devotional[] = [];
  for (const raw of Object.values(all)) {
    try {
      out.push(JSON.parse(raw) as Devotional);
    } catch {
      // an unreadable row is not a devotional
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const cardOf = (d: Devotional): DevotionalCard => ({
  id: d.id,
  title: d.title,
  summary: d.summary,
  days: d.days.length,
  ...(d.example ? { example: true } : {}),
  ...(d.sharedBy ? { sharedBy: d.sharedBy } : {}),
  updatedAt: d.updatedAt,
});

const DEVOTIONAL_ID = /^dev-[a-f0-9]{12}$/;

export async function readDevotional(userId: string, id: string): Promise<Devotional | null> {
  if (!DEVOTIONAL_ID.test(id)) return null;
  const raw = (await db().hgetall(keys.userDevotionals(userId)))?.[id];
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Devotional;
  } catch {
    return null;
  }
}

/** Keep a devotional, new or changed. Null when the shelf is full. */
export async function saveDevotional(
  userId: string,
  draft: Omit<Devotional, "id" | "createdAt" | "updatedAt"> & { id?: string; createdAt?: number }
): Promise<Devotional | null> {
  const now = Date.now();
  if (!draft.id && (await listDevotionals(userId)).length >= DEVOTIONAL_LIMITS.kept) return null;
  const saved: Devotional = {
    ...draft,
    id: draft.id ?? `dev-${randomUUID().replace(/-/g, "").slice(0, 12)}`,
    createdAt: draft.createdAt ?? now,
    updatedAt: now,
  };
  await db().hset(keys.userDevotionals(userId), { [saved.id]: JSON.stringify(saved) });
  // the reading plan made from it says what the devotional now says
  if (saved.plan) {
    await writeDevotionalPlan(userId, saved, saved.plan).catch((err) =>
      console.error("barnabas plan:", err)
    );
  }
  return saved;
}

// ---- a devotional as a reading plan -----------------------------------------
//
// A devotional can be walked as one of the reader's reading plans: a day of
// it a day, with the hour it asks at, the reminder and the count of days all
// kept where every other plan keeps them. The plan is a row of the reader's
// own plans that names the devotional; this file writes it, and writes it
// again whenever the devotional changes, so the two do not drift.

/**
 * The chapter each day is read from. A day that was left without a passage
 * keeps company with its neighbour, so that day five of the plan is day five
 * of the devotional whatever happened to day three.
 */
function planDaysOf(d: Devotional): Ref[][] {
  const refs = d.days.map((day): Ref | null =>
    day.passage && getBook(day.passage.b) ? [day.passage.b, day.passage.c] : null
  );
  let near = refs.find((r) => r !== null) ?? null;
  if (!near) return [];
  return refs.map((r) => {
    if (r) near = r;
    return [r ?? near!];
  });
}

async function writeDevotionalPlan(userId: string, d: Devotional, planId: string): Promise<boolean> {
  const days = planDaysOf(d).slice(0, MAX_DAYS);
  if (days.length === 0) return false;
  const had = await readCustomPlan(userId, planId);
  await writeCustomPlan(userId, {
    id: planId,
    name: cleanName(d.title) || "Devotional",
    days,
    createdAt: had?.createdAt ?? Date.now(),
    devotional: d.id,
    titles: d.days.slice(0, MAX_DAYS).map((day) => day.title.slice(0, 80)),
  });
  return true;
}

/**
 * Put one of their devotionals among their reading plans, at day nought, or
 * pick it up again if they had left it. Null when it is not theirs, or has no
 * passage to read on any day.
 */
export async function planFromDevotional(
  userId: string,
  id: string
): Promise<{ planId: string; total: number } | null> {
  const d = await readDevotional(userId, id);
  if (!d) return null;
  const planId = d.plan ?? newCustomId();
  if (!(await writeDevotionalPlan(userId, d, planId))) return null;
  const kv = db();
  if (!d.plan) {
    // written as it is, so this does not count as changing the devotional
    await kv.hset(keys.userDevotionals(userId), { [id]: JSON.stringify({ ...d, plan: planId }) });
  }
  if ((await kv.hgetall(keys.userPlans(userId)))?.[planId] === undefined) {
    await kv.hset(keys.userPlans(userId), { [planId]: 0 });
  }
  await kv.sadd(keys.planUsers, userId);
  return { planId, total: Math.min(d.days.length, MAX_DAYS) };
}

export async function deleteDevotional(userId: string, id: string): Promise<boolean> {
  const d = await readDevotional(userId, id);
  if (!d) return false;
  // its link goes with it, and so does the reading plan made from it
  if (d.share) await db().del(keys.sharedBarnabas(d.share));
  if (d.plan) await removeCustomPlan(userId, d.plan);
  await db().hdel(keys.userDevotionals(userId), id);
  return true;
}

// ---- sermons --------------------------------------------------------------

export async function listSermons(userId: string): Promise<Sermon[]> {
  const all = (await db().hgetall(keys.userSermons(userId))) ?? {};
  const out: Sermon[] = [];
  for (const raw of Object.values(all)) {
    try {
      out.push(JSON.parse(raw) as Sermon);
    } catch {
      // an unreadable row is not a sermon
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

export const sermonCardOf = (s: Sermon): SermonCard => ({
  id: s.id,
  title: s.title,
  bigIdea: s.bigIdea,
  passages: s.passages,
  points: s.outline.length,
  status: s.status,
  ...(s.example ? { example: true } : {}),
  ...(s.sharedBy ? { sharedBy: s.sharedBy } : {}),
  updatedAt: s.updatedAt,
});

const SERMON_ID = /^ser-[a-f0-9]{12}$/;
export const isSermonId = (id: string) => SERMON_ID.test(id);

export async function readSermon(userId: string, id: string): Promise<Sermon | null> {
  if (!SERMON_ID.test(id)) return null;
  const raw = (await db().hgetall(keys.userSermons(userId)))?.[id];
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Sermon;
  } catch {
    return null;
  }
}

/** Keep a sermon, new or changed. Null when there is no more room. */
export async function saveSermon(
  userId: string,
  draft: Omit<Sermon, "id" | "createdAt" | "updatedAt"> & { id?: string; createdAt?: number }
): Promise<Sermon | null> {
  const now = Date.now();
  if (!draft.id && (await listSermons(userId)).length >= SERMON_LIMITS.kept) return null;
  const saved: Sermon = {
    ...draft,
    id: draft.id ?? `ser-${randomUUID().replace(/-/g, "").slice(0, 12)}`,
    createdAt: draft.createdAt ?? now,
    updatedAt: now,
  };
  await db().hset(keys.userSermons(userId), { [saved.id]: JSON.stringify(saved) });
  return saved;
}

export async function deleteSermon(userId: string, id: string): Promise<boolean> {
  const s = await readSermon(userId, id);
  if (!s) return false;
  // its link goes with it
  if (s.share) await db().del(keys.sharedBarnabas(s.share));
  await db().hdel(keys.userSermons(userId), id);
  return true;
}

// ---- sharing --------------------------------------------------------------
//
// A link carries a copy of the piece as it was when it was last shared, kept
// apart from the original: whoever holds the link reads that copy and nothing
// else of its owner's. Sharing again refreshes the same link. Removing the
// piece removes the link; copies other readers have already added are theirs.

const SHARE_TOKEN = /^[a-f0-9]{16}$/;

/** What does not travel with a piece: where it is kept, and whose it was. */
function bare<T extends Devotional | Sermon>(piece: T): T {
  const { share: _share, from: _from, sharedBy: _by, example: _example, ...rest } = piece;
  // nor does the reading plan a devotional was made into
  delete (rest as { plan?: string }).plan;
  return rest as T;
}

/** Publish one of their pieces, or refresh its link. Null when it is not theirs. */
export async function sharePiece(
  userId: string,
  id: string,
  sharedBy: string
): Promise<string | null> {
  const kv = db();
  const sermon = isSermonId(id);
  const piece = sermon ? await readSermon(userId, id) : await readDevotional(userId, id);
  if (!piece) return null;
  const token = piece.share ?? randomUUID().replace(/-/g, "").slice(0, 16);
  const shown: SharedPiece = sermon
    ? { kind: "sermon", sermon: bare(piece as Sermon), sharedBy }
    : { kind: "devotional", devotional: bare(piece as Devotional), sharedBy };
  await kv.hset(keys.sharedBarnabas(token), { data: JSON.stringify(shown) });
  if (!piece.share) {
    // written as it is, so sharing does not count as changing it
    const key = sermon ? keys.userSermons(userId) : keys.userDevotionals(userId);
    await kv.hset(key, { [id]: JSON.stringify({ ...piece, share: token }) });
  }
  return token;
}

export async function readShared(token: string): Promise<SharedPiece | null> {
  if (!SHARE_TOKEN.test(token)) return null;
  const raw = (await db().hgetall(keys.sharedBarnabas(token)))?.data;
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SharedPiece;
  } catch {
    return null;
  }
}

/** The reader's own copy of what a link shares, if they have added it. */
export async function copyOfShared(
  userId: string,
  token: string,
  kind: SharedPiece["kind"]
): Promise<string | null> {
  const mine = kind === "sermon" ? await listSermons(userId) : await listDevotionals(userId);
  return mine.find((p) => p.from === token || p.share === token)?.id ?? null;
}

/**
 * Add what a link shares to the reader's own library, as a copy that is
 * theirs from then on. The id of the copy; "full" when there is no room; null
 * when the link shares nothing.
 */
export async function addShared(userId: string, token: string): Promise<string | "full" | null> {
  const shared = await readShared(token);
  if (!shared) return null;
  const had = await copyOfShared(userId, token, shared.kind);
  if (had) return had;
  const mark = { from: token, sharedBy: shared.sharedBy };
  if (shared.kind === "sermon") {
    const { id: _id, createdAt: _at, updatedAt: _up, ...rest } = bare(shared.sermon);
    return (await saveSermon(userId, { ...rest, ...mark }))?.id ?? "full";
  }
  const { id: _id, createdAt: _at, updatedAt: _up, ...rest } = bare(shared.devotional);
  return (await saveDevotional(userId, { ...rest, ...mark }))?.id ?? "full";
}
