import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { cardOf, hasBarnabas, listDevotionals } from "@/lib/barnabas";

export const dynamic = "force-dynamic";

/** The reader's devotionals, newest first. */
export async function GET(req: Request) {
  const userId = await getUserId(req);
  if (!(await hasBarnabas(userId))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ devotionals: (await listDevotionals(userId!)).map(cardOf) });
}
