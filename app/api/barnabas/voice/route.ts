import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { hasBarnabasVoice, readConversation } from "@/lib/barnabas";
import { resolvedBarnabas } from "@/lib/barnabasSettings";
import { giveBackSpeech, say, speechText, takeSpeech, voice } from "@/lib/barnabasVoice";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const sorry = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * One of Barnabas's replies, in his voice, streamed as MP3.
 *
 * A GET so an audio element can play it straight from a tap, which is what a
 * phone's browser insists on. It names a reply in the reader's own
 * conversation rather than carrying any text, and it is only answered for a
 * request the page itself made: a link somewhere else cannot spend the
 * owner's credit by being opened.
 */
export async function GET(req: Request) {
  const userId = await getUserId(req);
  if (!(await hasBarnabasVoice(userId))) return sorry("Not found", 404);
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return sorry("Not found", 404);
  const set = await resolvedBarnabas();
  if (!voice.configured() || !set.voice) return sorry("not-ready", 503);

  const url = new URL(req.url);
  const conv = await readConversation(userId!);
  const turn = conv?.shown[Number(url.searchParams.get("turn"))];
  if (!conv || conv.id !== url.searchParams.get("c") || turn?.role !== "assistant") {
    return sorry("Not found", 404);
  }
  const text = speechText(turn.text, conv.lang);
  if (!text) return sorry("Not found", 404);
  if (!(await takeSpeech(userId!, text.length))) return sorry("day-limit", 429);

  const spoken = await say(
    text,
    conv.lang,
    {
      stability: set.voiceStability,
      style: set.voiceStyle,
    },
    set.voiceId
  );
  if (!spoken.ok) {
    await giveBackSpeech(userId!, text.length).catch(() => {});
    return sorry(spoken.error, spoken.status);
  }
  return new Response(spoken.body, {
    headers: { "content-type": "audio/mpeg", "cache-control": "private, max-age=3600" },
  });
}
