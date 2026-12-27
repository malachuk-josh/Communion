import { NextResponse } from "next/server";
import { getRealUserId } from "@/lib/auth";
import { isOwner } from "@/lib/admin";
import { resolvedBarnabas } from "@/lib/barnabasSettings";
import { say, voice } from "@/lib/barnabasVoice";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SAMPLE = {
  en: "Hello, friend. It's good to be with you. The Lord is my shepherd; I shall not want.",
  es: "Hola, amigo. Me alegra estar contigo. Jehová es mi pastor; nada me faltará.",
};

const sorry = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * A line in Barnabas's voice, for the owner to hear the sliders before
 * saving them. A GET so an audio element can play it straight from a tap.
 */
export async function GET(req: Request) {
  if (!isOwner(await getRealUserId(req))) return sorry("Not found", 404);
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return sorry("Not found", 404);
  if (!voice.configured()) return sorry("not-ready", 503);

  const url = new URL(req.url);
  const set = await resolvedBarnabas();
  const unit = (name: string, fallback: number) => {
    const raw = url.searchParams.get(name);
    const n = Number(raw);
    return raw !== null && raw !== "" && Number.isFinite(n) && n >= 0 && n <= 1 ? n : fallback;
  };
  const lang = url.searchParams.get("lang") === "es" ? "es" : "en";
  // the voice as the form has it, saved or not; say() takes only one on offer
  const asked = url.searchParams.get("voice");
  const spoken = await say(
    SAMPLE[lang],
    lang,
    {
      stability: unit("stability", set.voiceStability),
      style: unit("style", set.voiceStyle),
    },
    asked === null ? set.voiceId : asked
  );
  if (!spoken.ok) return sorry(spoken.error, spoken.status);
  return new Response(spoken.body, {
    headers: { "content-type": "audio/mpeg", "cache-control": "no-store" },
  });
}
