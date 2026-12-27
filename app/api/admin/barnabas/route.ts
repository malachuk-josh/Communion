import { NextResponse } from "next/server";
import { getRealUserId } from "@/lib/auth";
import { isOwner, sameOrigin } from "@/lib/admin";
import { accountsOnly, hasBarnabasVoice, setBarnabas } from "@/lib/barnabas";
import { db, keys } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Give an account Barnabas in full, or take that back: his voice, speaking
 * to him, and a day of turns of its own. Every signed-in account talks with
 * him in writing without this, out of its ordinary day of questions.
 *
 * The owner alone, by the real session, like the Illumination tiers: it is
 * the owner's API credit, and on a far dearer model. Only a signed-in account
 * can have him — a guest is a browser, and what is handed to a browser goes
 * to whoever holds it next.
 */
export async function POST(req: Request) {
  const me = await getRealUserId(req);
  if (!isOwner(me) || !sameOrigin(req)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const body = (await req.json().catch(() => null)) as {
    userId?: string;
    on?: boolean;
  } | null;
  const userId = body?.userId?.trim();
  if (!userId || !/^[\w-]{3,80}$/.test(userId) || typeof body?.on !== "boolean") {
    return NextResponse.json({ error: "Which account?" }, { status: 400 });
  }
  if (isOwner(userId)) {
    return NextResponse.json({ error: "Owners always have Barnabas in full." }, { status: 400 });
  }
  if (!userId.startsWith("user_") && accountsOnly()) {
    return NextResponse.json(
      { error: "Only a signed-in account can have Barnabas." },
      { status: 400 }
    );
  }
  if (body.on && !(await db().hgetall(keys.user(userId)))) {
    return NextResponse.json({ error: "No such account." }, { status: 404 });
  }
  await setBarnabas(userId, body.on);
  return NextResponse.json({ ok: true, on: await hasBarnabasVoice(userId) });
}
