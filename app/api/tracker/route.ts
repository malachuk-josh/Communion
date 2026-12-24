import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { db, keys } from "@/lib/db";

// The reading and prayer trackers on My wall (lib/tracker.ts): a hash of
// day → the letters of what was done that day, "r" for reading and "p" for
// prayer. The day is the reader's own calendar day, which the server cannot
// know, so it is taken from them and only checked for shape and for not being
// far from now.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** a little over a year of days; the oldest go first */
const MAX_DAYS = 400;

export async function GET(req: Request) {
  const userId = await getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const days = (await db().hgetall(keys.userDays(userId))) ?? {};
  return NextResponse.json({ days });
}

export async function POST(req: Request) {
  const userId = await getUserId(req);
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as {
    day?: string;
    kind?: string;
    on?: boolean;
  } | null;
  const day = String(body?.day ?? "");
  const kind = body?.kind;
  const at = Date.parse(`${day}T12:00:00Z`);
  if (
    !DAY.test(day) ||
    Number.isNaN(at) ||
    (kind !== "r" && kind !== "p") ||
    // no day more than two ahead of the server's (time zones), and none from
    // before the tracker could have been kept
    at > Date.now() + 2 * 86_400_000 ||
    at < Date.now() - MAX_DAYS * 86_400_000
  ) {
    return NextResponse.json({ error: "Invalid day" }, { status: 400 });
  }
  const kv = db();
  const key = keys.userDays(userId);
  const days = (await kv.hgetall(key)) ?? {};
  const marks =
    String(days[day] ?? "").replace(kind, "") + (body?.on === false ? "" : kind);
  if (marks) await kv.hset(key, { [day]: marks });
  else await kv.hdel(key, day);
  // keep the hash from growing without end
  const all = Object.keys(days).sort();
  for (const old of all.slice(0, Math.max(0, all.length - MAX_DAYS))) {
    await kv.hdel(key, old);
  }
  return NextResponse.json({ ok: true });
}
