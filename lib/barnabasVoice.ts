// Barnabas's voice.
//
// The same voice he has in the Barnabas app: the owner's own clone, spoken by
// ElevenLabs. Nothing is said unless a reader asks to hear a reply, because
// every character spoken is paid for from the owner's ElevenLabs credit; and
// only his own replies in the reader's own conversation can be spoken, so
// this is not a way to have the voice say whatever a caller likes.

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isOwner } from "@/lib/admin";
import { BOOKS } from "@/lib/bible";
import { db, keys } from "@/lib/db";
import { utcDay } from "@/lib/barnabas";
import { VOICE_CHOICES } from "@/lib/barnabasChoices";

/** "Barnabas Prime", unless the deployment names another. */
const DEFAULT_VOICE = "UbLs1O5heFZSdFZDLfnQ";
const VOICE_ID = /^[A-Za-z0-9]{8,40}$/;

export const voice = {
  key: () => process.env.ELEVENLABS_API_KEY?.trim() ?? "",
  id: () => {
    const named = (process.env.BARNABAS_VOICE_ID || process.env.ELEVENLABS_VOICE_ID || "").trim();
    return VOICE_ID.test(named) ? named : DEFAULT_VOICE;
  },
  /**
   * The voice to speak in: the one the owner chose in Settings, if it is one
   * of the voices on offer, or else his own. Never an id from a request.
   */
  pick: (chosen?: string): string =>
    VOICE_CHOICES.find((v) => v.id === chosen)?.id ?? voice.id(),
  /** A short name for the voice in use, so a browser keeps one voice's clips apart from another's. */
  tag: (chosen?: string): string =>
    createHash("sha256").update(voice.pick(chosen)).digest("hex").slice(0, 8),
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
  sliders: { stability: number; style: number },
  /**
   * The owner's choice from Settings (resolvedBarnabas().voiceId); empty is
   * his own. Asked for outright rather than left optional, so that a new way
   * of speaking cannot forget it and come out in the wrong voice.
   */
  chosen: string
): Promise<Spoken> {
  const model = voice.model();
  let upstream: Response;
  try {
    upstream = await fetch(
      `${voice.base()}/v1/text-to-speech/${voice.pick(chosen)}/stream?output_format=mp3_44100_128`,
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

// ---- Speaking with him ----------------------------------------------------
//
// In a spoken turn his reply is said sentence by sentence as it is written,
// before any of it is kept, so there is no stored reply to point at. Instead
// the server that streams the reply signs each sentence for the reader it is
// for, and the route that speaks will say only a sentence that carries that
// signature: still nothing but his own words, to the person he said them to.

/** The longest single sentence that is spoken. */
export const MAX_SENTENCE = 800;

const sayKey = () => `barnabas-say:${voice.key()}`;

export function signSay(userId: string, lang: "en" | "es", text: string): string {
  return createHmac("sha256", sayKey())
    .update(`${userId}\n${lang}\n${text}`)
    .digest("hex")
    .slice(0, 40);
}

export function saySigned(userId: string, lang: "en" | "es", text: string, sig: string): boolean {
  const want = Buffer.from(signSay(userId, lang, text));
  const got = Buffer.from(String(sig));
  return want.length === got.length && timingSafeEqual(want, got);
}

/**
 * Splits a reply into sentences as it is written, so the first can be spoken
 * while the rest is still arriving. Whole sentences only: an opening clause
 * said on its own comes out flat.
 */
export class SentenceChunker {
  private buffer = "";

  /** Add text as it arrives; returns the sentences that are now complete. */
  push(text: string): string[] {
    this.buffer += text;
    const out: string[] = [];
    const re = /[^.!?\n]+(?:[.!?]+["'”’)\]]*|\n+)/g;
    let match: RegExpExecArray | null;
    let consumed = 0;
    while ((match = re.exec(this.buffer))) {
      const end = match.index + match[0].length;
      // "Dr." and "St." and a verse like "3:16." are not ends: an end has a
      // space after it
      const next = this.buffer[end];
      if (next !== undefined && !/\s/.test(next)) continue;
      if (/\b(Dr|Mr|Mrs|Ms|St|Rev|Jr|Sr|vs|e\.g|i\.e|U\.S|Sra?|Srta)\.$/i.test(this.buffer.slice(0, end).trimEnd())) {
        continue;
      }
      if (next === undefined) break; // wait to see what follows
      const sentence = this.buffer.slice(consumed, end).trim();
      if (sentence) out.push(sentence);
      consumed = end;
    }
    this.buffer = this.buffer.slice(consumed);
    return out;
  }

  /** Whatever is left when he stops. */
  flush(): string[] {
    const rest = this.buffer.trim();
    this.buffer = "";
    return rest ? [rest] : [];
  }
}

/**
 * Short things he says right after someone finishes speaking, so there is
 * no dead air while the reply is written. The English lines are the owner's
 * own, chosen to sound like someone listening across a table; the Spanish
 * ones match them. When a line changes, bump FILLER_VERSION in
 * lib/barnabasTalk (browsers keep the old clip otherwise), and keep
 * FILLER_COUNT in components/Barnabas in step with the lists.
 */
export const FILLERS: Record<"en" | "es", string[]> = {
  en: ["Sure.", "Ok.", "Right.", "Ok, got it.", "Mm-hmm.", "Yeah.", "Oh.", "Uh."],
  es: ["Claro.", "Ok.", "Cierto.", "Ok, entendido.", "Ajá.", "Sí.", "Oh.", "Eh..."],
};

// ---- Hearing the reader ---------------------------------------------------

/**
 * Deepgram turns speech into words as it is spoken, which is what lets a
 * reader talk hands-free and interrupt. Without a key the page falls back on
 * the phone's own speech recognition, one tap for each thing said.
 */
export const listening = {
  key: () => process.env.DEEPGRAM_API_KEY?.trim() ?? "",
  base: () => process.env.DEEPGRAM_BASE_URL?.trim() || "https://api.deepgram.com",
  configured: () => !!process.env.DEEPGRAM_API_KEY?.trim(),
};

/** Times a day a reader may open the microphone to the listening service. */
export const LISTENS_PER_DAY = 150;

export async function takeListen(userId: string): Promise<boolean> {
  const kv = db();
  const key = keys.barnabasDay(utcDay());
  const mine = await kv.hincrby(key, `l:${userId}`, 1);
  if (!isOwner(userId) && mine > LISTENS_PER_DAY) return false;
  await kv.hincrby(key, "l", 1);
  return true;
}

/** Names he should hear correctly: his own, and the books people stumble over. */
export const KEYTERMS = [
  "Barnabas",
  "Habakkuk",
  "Zephaniah",
  "Haggai",
  "Nehemiah",
  "Ecclesiastes",
  "Philemon",
  "Thessalonians",
  "Colossians",
  "Deuteronomy",
  "Philippians",
  "Lamentations",
];
