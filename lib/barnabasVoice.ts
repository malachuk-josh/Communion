// Barnabas's voice.
//
// The same voice he has in the Barnabas app: the owner's own clone, spoken by
// ElevenLabs. Nothing is said unless a reader asks to hear a reply, because
// every character spoken is paid for from the owner's ElevenLabs credit; and
// only his own replies in the reader's own conversation can be spoken, so
// this is not a way to have the voice say whatever a caller likes.

import { isOwner } from "@/lib/admin";
import { BOOKS } from "@/lib/bible";
import { db, keys } from "@/lib/db";
import { utcDay } from "@/lib/barnabas";

/** "Barnabas Prime", unless the deployment names another. */
const DEFAULT_VOICE = "UbLs1O5heFZSdFZDLfnQ";
const VOICE_ID = /^[A-Za-z0-9]{8,40}$/;

export const voice = {
  key: () => process.env.ELEVENLABS_API_KEY?.trim() ?? "",
  id: () => {
    const named = (process.env.BARNABAS_VOICE_ID || process.env.ELEVENLABS_VOICE_ID || "").trim();
    return VOICE_ID.test(named) ? named : DEFAULT_VOICE;
  },
  model: () => process.env.ELEVENLABS_MODEL?.trim() || "eleven_v4_turbo",
  base: () => process.env.ELEVENLABS_BASE_URL?.trim() || "https://api.elevenlabs.io",
  configured: () => !!process.env.ELEVENLABS_API_KEY?.trim(),
};

export type Spoken =
  | { ok: true; body: ReadableStream<Uint8Array> }
  | { ok: false; error: "busy" | "failed"; status: number };

/**
 * Say this in his voice, streamed as MP3. Lower stability lets the voice vary
 * its intonation; style adds a little of the speaker's natural warmth.
 */
export async function say(
  text: string,
  lang: "en" | "es",
  sliders: { stability: number; style: number }
): Promise<Spoken> {
  const model = voice.model();
  let upstream: Response;
  try {
    upstream = await fetch(
      `${voice.base()}/v1/text-to-speech/${voice.id()}/stream?output_format=mp3_44100_128`,
      {
        method: "POST",
        headers: {
          "xi-api-key": voice.key(),
          "content-type": "application/json",
          accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text,
          model_id: model,
          voice_settings: {
            stability: sliders.stability,
            similarity_boost: 0.8,
            style: sliders.style,
            use_speaker_boost: true,
          },
          ...(model.startsWith("eleven_v4") ? { language_code: lang } : {}),
        }),
        signal: AbortSignal.timeout(30_000),
      }
    );
  } catch (err) {
    console.error("barnabas: voice unreachable", (err as Error)?.message);
    return { ok: false, error: "failed", status: 502 };
  }
  if (!upstream.ok || !upstream.body) {
    console.error(
      "barnabas: voice failed",
      upstream.status,
      (await upstream.text().catch(() => "")).slice(0, 300)
    );
    return upstream.status === 429
      ? { ok: false, error: "busy", status: 429 }
      : { ok: false, error: "failed", status: 502 };
  }
  return { ok: true, body: upstream.body };
}

/** The most of one reply that is spoken. */
export const MAX_SPOKEN = 2500;
/** Characters a day for a reader who has him. The owner has no ceiling. */
export const CHARS_PER_DAY = 20_000;

const names = [...new Set(BOOKS.flatMap((b) => [b.en, b.es]))]
  .sort((a, b) => b.length - a.length)
  .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+"));
const REFERENCE = new RegExp(
  `(${names.join("|")})\\s+(\\d{1,3}):(\\d{1,3})(?:\\s*[-–]\\s*(\\d{1,3}))?`,
  "g"
);

/** A reply as it should be said: no list marks, and references read as people read them. */
export function speechText(text: string, lang: "en" | "es"): string {
  const es = lang === "es";
  return text
    .replace(/^\s*(?:[-•]|\d+\.)\s+/gm, "")
    .replace(/\*\*|__|`/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(REFERENCE, (_m, book: string, c: string, v: string, end?: string) =>
      es
        ? `${book} ${c}, ${end ? `versículos ${v} al ${end}` : `versículo ${v}`}`
        : `${book} ${c}, ${end ? `verses ${v} to ${end}` : `verse ${v}`}`
    )
    .replace(/\s*&\s*/g, es ? " y " : " and ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim()
    .slice(0, MAX_SPOKEN);
}

/** Take these characters out of today, or say there is no more voice today. */
export async function takeSpeech(userId: string, chars: number): Promise<boolean> {
  const kv = db();
  const key = keys.barnabasDay(utcDay());
  const mine = await kv.hincrby(key, `v:${userId}`, chars);
  if (!isOwner(userId) && mine > CHARS_PER_DAY) {
    await kv.hincrby(key, `v:${userId}`, -chars);
    return false;
  }
  await kv.hincrby(key, "v", chars);
  return true;
}

export async function giveBackSpeech(userId: string, chars: number): Promise<void> {
  const key = keys.barnabasDay(utcDay());
  await db().hincrby(key, `v:${userId}`, -chars);
  await db().hincrby(key, "v", -chars);
}
