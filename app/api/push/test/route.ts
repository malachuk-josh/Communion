import { NextResponse } from "next/server";
import { isOwner, sameOrigin } from "@/lib/admin";
import { getRealUserId } from "@/lib/auth";
import { db, keys } from "@/lib/db";
import { pushEnabled, sendPushToUser } from "@/lib/push";
import { todaysVerse } from "@/lib/votd";

// A test notification, for the owner only: today's verse, sent now to the
// owner's own devices, so the whole path can be seen working without waiting
// for the morning. It is the real notification, by the real route; nobody
// else receives anything.

export async function POST(req: Request) {
  // the owner themself, not an account they are standing in
  const me = await getRealUserId(req);
  if (!isOwner(me) || !me || !sameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!pushEnabled()) {
    return NextResponse.json({ error: "push_unavailable" }, { status: 501 });
  }
  const profile = (await db().hgetall(keys.user(me))) ?? {};
  const verse = await todaysVerse(profile.votdLang === "es" ? "es" : "en");
  if (!verse) {
    return NextResponse.json({ error: "verse_unavailable" }, { status: 500 });
  }
  const devices = Object.keys((await db().hgetall(keys.userPushSubs(me))) ?? {}).length;
  const sent = await sendPushToUser(me, {
    ...verse,
    url: "/discover",
    // its own tag, so it neither replaces nor is replaced by the morning's
    tag: `votd-test-${Date.now()}`,
  });
  return NextResponse.json({ sent, devices });
}
