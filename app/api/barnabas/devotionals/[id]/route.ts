import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { sameOrigin } from "@/lib/admin";
import { deleteDevotional, hasBarnabas, readDevotional } from "@/lib/barnabas";

export const dynamic = "force-dynamic";

/** One devotional, the reader's own. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId(req);
  if (!(await hasBarnabas(userId))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const devotional = await readDevotional(userId!, (await params).id);
  if (!devotional) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ devotional });
}

/** Removed by the reader; Barnabas has no way to. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId(req);
  if (!(await hasBarnabas(userId)) || !sameOrigin(req)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!(await deleteDevotional(userId!, (await params).id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
