// The verse of the day, as a notification.
//
// One push each morning carrying the same verse Home shows that day, to
// readers who asked for it. Whether they asked is kept on the account
// ("votd": on, off, or not there at all — never yet answered, which is what
// the one-time question on opening the app looks for). The push itself goes
// to whichever of their devices have notifications allowed (lib/push).

import { readFile } from "fs/promises";
import path from "path";
import { getBook } from "@/lib/bible";
import { db, keys } from "@/lib/db";
import { verseOfTheDay } from "@/lib/devotional";
import { sendPushToUser } from "@/lib/push";
import { dayIn, hourIn } from "@/lib/zoneTime";

/** The hour it is sent, in the reader's own timezone, until they pick one. */
export const VOTD_HOUR = 8;

/** The hour this reader chose in Settings, or the eight it starts at. */
export function votdHour(profile: Record<string, string>): number {
  const hour = Number(profile.votdHour);
  return profile.votdHour !== undefined && Number.isInteger(hour) && hour >= 0 && hour <= 23
    ? hour
    : VOTD_HOUR;
}

export async function setVotdHour(userId: string, hour: number): Promise<void> {
  await db().hset(keys.user(userId), { votdHour: String(hour) });
}

export type VotdState = "on" | "off" | "unset";

export function votdState(profile: Record<string, string>): VotdState {
  return profile.votd === "on" ? "on" : profile.votd === "off" ? "off" : "unset";
}

type VotdLang = "en" | "es";

export async function setVotd(
  userId: string,
  on: boolean,
  tz: string | undefined,
  lang: string | undefined
): Promise<void> {
  const kv = db();
  const updates: Record<string, string> = { votd: on ? "on" : "off" };
  if (tz) updates.votdTz = tz.slice(0, 64);
  if (lang === "en" || lang === "es") updates.votdLang = lang;
  await kv.hset(keys.user(userId), updates);
  if (on) await kv.sadd(keys.votdUsers, userId);
  else await kv.srem(keys.votdUsers, userId);
}

type BookFile = Record<string, [number, string][]>;

/** Today's verse as a notification reads it: the words, then where they are. */
export async function todaysVerse(
  lang: VotdLang
): Promise<{ title: string; body: string } | null> {
  const ref = verseOfTheDay();
  const translation = lang === "es" ? "valera" : "kjv";
  try {
    const file = path.join(process.cwd(), "public", "bible", translation, `${ref.b}.json`);
    const book = JSON.parse(await readFile(file, "utf8")) as BookFile;
    const last = ref.ve ?? ref.v;
    const text = (book[String(ref.c)] ?? [])
      .filter(([verse]) => verse >= ref.v && verse <= last)
      .map(([, words]) => words)
      .join(" ")
      .trim();
    if (!text) return null;
    const name = getBook(ref.b)?.[lang] ?? "";
    const where = `${name} ${ref.c}:${ref.v}${ref.ve ? `–${ref.ve}` : ""}`;
    // a push carries about four kilobytes; a long passage is cut, not dropped
    const words = text.length > 600 ? `${text.slice(0, 597).trimEnd()}…` : text;
    return {
      title: lang === "es" ? "Versículo del Día" : "Verse of the Day",
      body: `“${words}” — ${where}`,
    };
  } catch {
    return null;
  }
}

/**
 * Send today's verse to everyone who asked, at the hour they chose (eight in
 * the morning unless they said otherwise) — or within two hours after, should a run be missed, as the plan
 * reminders allow. One a day: the date it went out is kept on the account.
 */
export async function sweepVerseOfDay(): Promise<{ notified: number }> {
  const kv = db();
  const userIds = await kv.smembers(keys.votdUsers);
  const verses = new Map<VotdLang, { title: string; body: string } | null>();
  let notified = 0;

  for (const userId of userIds) {
    const profile = (await kv.hgetall(keys.user(userId))) ?? {};
    if (profile.votd !== "on") continue;
    const tz = profile.votdTz || profile.planReminderTz;
    const nowHour = hourIn(tz);
    const hour = votdHour(profile);
    if (nowHour < hour || nowHour - hour > 2) continue;
    const today = dayIn(tz);
    if (profile.votdSent === today) continue;

    const lang: VotdLang = profile.votdLang === "es" ? "es" : "en";
    if (!verses.has(lang)) verses.set(lang, await todaysVerse(lang));
    const verse = verses.get(lang);
    if (!verse) continue;

    const sent = await sendPushToUser(userId, {
      ...verse,
      url: "/discover",
      // one a day: a second for the same day would replace the first
      tag: `votd-${today}`,
    }).catch(() => 0);
    await kv.hset(keys.user(userId), { votdSent: today });
    if (sent > 0) notified++;
  }
  return { notified };
}
