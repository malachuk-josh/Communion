import { NextResponse } from "next/server";
import { getRealUserId } from "@/lib/auth";
import { isOwner, sameOrigin } from "@/lib/admin";
import { barnabasConfigured } from "@/lib/barnabas";
import type { BarnabasSettingsChange } from "@/lib/barnabasChoices";
import { barnabasSettingsView, saveBarnabasSettings } from "@/lib/barnabasSettings";
import { listening, voice } from "@/lib/barnabasVoice";

export const dynamic = "force-dynamic";

const ready = () => ({
  anthropic: barnabasConfigured(),
  elevenLabs: voice.configured(),
  deepgram: listening.configured(),
  voiceId: voice.id(),
});
const gone = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/** How Barnabas is set. The owner alone, by the real session. */
export async function GET(req: Request) {
  if (!isOwner(await getRealUserId(req))) return gone();
  return NextResponse.json(await barnabasSettingsView(ready()));
}

/** Change some of it; what is not given is kept, and null puts a field back to its default. */
export async function POST(req: Request) {
  if (!isOwner(await getRealUserId(req)) || !sameOrigin(req)) return gone();
  const body = (await req.json().catch(() => null)) as BarnabasSettingsChange | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  }
  const problem = await saveBarnabasSettings(body);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  return NextResponse.json(await barnabasSettingsView(ready()));
}
