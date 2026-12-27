import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { sameOrigin } from "@/lib/admin";
import { hasLibrary, planFromDevotional } from "@/lib/barnabas";
import { cleanDays, readPlanHours, writePlanHour, type PlanHour } from "@/lib/planReminders";

export const dynamic = "force-dynamic";

const gone = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/**
 * Put one of the reader's devotionals among their reading plans, a day of it
 * a day, with the hour and the days it should ask on. Any account can: the
 * plan and its reminder need nothing of Barnabas himself.
 *
 * Asking again for one already there changes nothing but the reminder, and
 * picks the plan up again for a reader who had left it.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId(req);
  if (!hasLibrary(userId) || !sameOrigin(req)) return gone();
  const body = (await req.json().catch(() => null)) as {
    hour?: number | "off";
    days?: unknown;
    tz?: string;
  } | null;

  let hour: PlanHour | undefined;
  if (body?.hour === "off") hour = "off";
  else if (body?.hour !== undefined) {
    const n = Number(body.hour);
    if (!Number.isInteger(n) || n < 0 || n > 23) {
      return NextResponse.json({ error: "Not an hour." }, { status: 400 });
    }
    hour = n;
  }
  const days = body?.days === undefined ? undefined : cleanDays(body.days);
  if (days === null) return NextResponse.json({ error: "Which days?" }, { status: 400 });

  const made = await planFromDevotional(userId, (await params).id);
  if (!made) return gone();
  if (hour !== undefined) await writePlanHour(userId, made.planId, hour, body?.tz, days);
  const kept = await readPlanHours(userId);
  return NextResponse.json({
    ...made,
    hour: kept.hours[made.planId],
    days: kept.days[made.planId],
  });
}
