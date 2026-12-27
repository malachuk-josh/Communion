import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { hasBarnabasVoice } from "@/lib/barnabas";
import { resolvedBarnabas } from "@/lib/barnabasSettings";
import { FILLERS, say, voice } from "@/lib/barnabasVoice";
import { db, keys } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const sorry = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * One of his short thinking lines ("Sure.", "Ok, got it.") in his voice.
 * Spoken once for each voice, model, delivery and phrase and then kept, so
 * it costs nothing after the first time and plays at once; the browser keeps
 * it too.
 */
export async function GET(req: Request, { params }: { params: Promise<{ n: string }> }) {
  const userId = await getUserId(req);
  if (!(await hasBarnabasVoice(userId))) return sorry("Not found", 404);
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return sorry("Not found", 404);
  const set = await resolvedBarnabas();
  if (!voice.configured() || !set.voice || !set.fillers) return sorry("not-ready", 503);

  const lang = new URL(req.url).searchParams.get("lang") === "es" ? "es" : "en";
  const list = FILLERS[lang];
  const n = Number((await params).n);
  if (!Number.isInteger(n) || n < 0 || n >= list.length) return sorry("Not found", 404);
  const text = list[n];
  const sliders = { stability: set.voiceStability, style: set.voiceStyle };
  const hash = createHash("sha256")
    .update(JSON.stringify([voice.pick(set.voiceId), voice.model(), sliders, lang, text]))
    .digest("hex")
    .slice(0, 24);
  const key = keys.barnabasFiller(hash);

  let audio: Buffer | null = null;
  const kept = (await db().hgetall(key).catch(() => null))?.v;
  if (kept) audio = Buffer.from(kept, "base64");
  if (!audio) {
    const spoken = await say(text, lang, sliders, set.voiceId);
    if (!spoken.ok) return sorry(spoken.error, spoken.status);
    audio = Buffer.from(await new Response(spoken.body).arrayBuffer());
    if (!audio.length) return sorry("failed", 502);
    await db()
      .hset(key, { v: audio.toString("base64") })
      .catch(() => {});
  }
  return new Response(new Uint8Array(audio), {
    headers: {
      "content-type": "audio/mpeg",
      "cache-control": "private, max-age=604800",
      etag: `"${hash}"`,
    },
  });
}
