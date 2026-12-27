import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { sameOrigin } from "@/lib/admin";
import { hasBarnabasVoice } from "@/lib/barnabas";
import { resolvedBarnabas } from "@/lib/barnabasSettings";
import {
  MAX_SENTENCE,
  giveBackSpeech,
  say,
  saySigned,
  speechText,
  takeSpeech,
  voice,
} from "@/lib/barnabasVoice";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const sorry = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * One sentence of a reply Barnabas is giving right now, in his voice.
 *
 * In a spoken turn the sentences are said as they are written, so there is
 * no stored reply to name. Each one arrives with a signature the turn's own
 * stream made for this reader, and only a sentence that carries it is spoken:
 * the voice says his words, to the person he said them to, and nothing else.
 */
export async function POST(req: Request) {
  const userId = await getUserId(req);
  if (!(await hasBarnabasVoice(userId)) || !sameOrigin(req)) return sorry("Not found", 404);
  const set = await resolvedBarnabas();
  if (!voice.configured() || !set.voice) return sorry("not-ready", 503);

  const body = (await req.json().catch(() => null)) as {
    text?: unknown;
    sig?: unknown;
    lang?: unknown;
  } | null;
  const said = typeof body?.text === "string" ? body.text : "";
  const lang = body?.lang === "es" ? "es" : "en";
  if (!said || said.length > MAX_SENTENCE || !saySigned(userId!, lang, said, String(body?.sig ?? ""))) {
    return sorry("Not found", 404);
  }
  const text = speechText(said, lang);
  if (!text) return new Response(null, { status: 204 });
  if (!(await takeSpeech(userId!, text.length))) return sorry("day-limit", 429);

  const spoken = await say(
    text,
    lang,
    { stability: set.voiceStability, style: set.voiceStyle },
    set.voiceId
  );
  if (!spoken.ok) {
    await giveBackSpeech(userId!, text.length).catch(() => {});
    return sorry(spoken.error, spoken.status);
  }
  return new Response(spoken.body, {
    headers: { "content-type": "audio/mpeg", "cache-control": "no-store" },
  });
}
