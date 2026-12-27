import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { sameOrigin } from "@/lib/admin";
import { deleteDevotional, hasBarnabas, hasLibrary, readDevotional } from "@/lib/barnabas";

export const dynamic = "force-dynamic";

const gone = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/** One devotional, the reader's own; and whether they have Barnabas to work on it with. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId(req);
  if (!hasLibrary(userId)) return gone();
  const devotional = await readDevotional(userId, (await params).id);
  if (!devotional) return gone();
  return NextResponse.json({ devotional, ai: await hasBarnabas(userId) });
}

/** Removed by the reader; Barnabas has no way to. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId(req);
  if (!hasLibrary(userId) || !sameOrigin(req)) return gone();
  if (!(await deleteDevotional(userId, (await params).id))) return gone();
  return NextResponse.json({ ok: true });
}
