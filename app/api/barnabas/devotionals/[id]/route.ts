import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { sameOrigin } from "@/lib/admin";
import {
  deleteDevotional,
  hasBarnabas,
  hasLibrary,
  readDevotional,
  saveDevotional,
} from "@/lib/barnabas";
import { editDevotional } from "@/lib/barnabasEdit";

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

/**
 * Changed by hand: the reader's own words over what was written with
 * Barnabas. Anyone may do this to a piece in their own library, with or
 * without Barnabas AI; nothing here asks the model for anything.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId(req);
  if (!hasLibrary(userId) || !sameOrigin(req)) return gone();
  const devotional = await readDevotional(userId, (await params).id);
  if (!devotional) return gone();
  const edited = editDevotional(devotional, await req.json().catch(() => null));
  if (!edited.ok) {
    return NextResponse.json({ error: edited.why }, { status: edited.why === "stale" ? 409 : 400 });
  }
  const saved = await saveDevotional(userId, edited.piece);
  return saved ? NextResponse.json({ devotional: saved }) : gone();
}

/** Removed by the reader; Barnabas has no way to. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId(req);
  if (!hasLibrary(userId) || !sameOrigin(req)) return gone();
  if (!(await deleteDevotional(userId, (await params).id))) return gone();
  return NextResponse.json({ ok: true });
}
