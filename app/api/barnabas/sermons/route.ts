import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { hasBarnabas, listSermons, sermonCardOf } from "@/lib/barnabas";

export const dynamic = "force-dynamic";

/** The reader's sermons, newest first. */
export async function GET(req: Request) {
  const userId = await getUserId(req);
  if (!(await hasBarnabas(userId))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ sermons: (await listSermons(userId!)).map(sermonCardOf) });
}
