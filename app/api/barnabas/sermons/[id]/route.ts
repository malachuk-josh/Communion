import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { sameOrigin } from "@/lib/admin";
import { deleteSermon, hasBarnabas, hasLibrary, readSermon, saveSermon } from "@/lib/barnabas";
import { editSermon } from "@/lib/barnabasEdit";
import { SERMON_STATUSES } from "@/lib/barnabasTypes";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const gone = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/** One sermon, the reader's own; and whether they have Barnabas to work on it with. */
export async function GET(req: Request, { params }: Ctx) {
  const userId = await getUserId(req);
  if (!hasLibrary(userId)) return gone();
  const sermon = await readSermon(userId, (await params).id);
  return sermon ? NextResponse.json({ sermon, ai: await hasBarnabas(userId) }) : gone();
}

/** Where it has got to: an idea, a draft, ready, preached. */
export async function PATCH(req: Request, { params }: Ctx) {
  const userId = await getUserId(req);
  if (!hasLibrary(userId) || !sameOrigin(req)) return gone();
  const sermon = await readSermon(userId, (await params).id);
  if (!sermon) return gone();
  const body = (await req.json().catch(() => null)) as { status?: string } | null;
  const status = SERMON_STATUSES.find((s) => s === body?.status);
  if (!status) return NextResponse.json({ error: "Which status?" }, { status: 400 });
  const saved = await saveSermon(userId, { ...sermon, status });
  return NextResponse.json({ sermon: saved });
}

/**
 * Changed by hand: the reader's own words over what was prepared with
 * Barnabas. Anyone may do this to a piece in their own library, with or
 * without Barnabas AI; nothing here asks the model for anything.
 */
export async function PUT(req: Request, { params }: Ctx) {
  const userId = await getUserId(req);
  if (!hasLibrary(userId) || !sameOrigin(req)) return gone();
  const sermon = await readSermon(userId, (await params).id);
  if (!sermon) return gone();
  const edited = editSermon(sermon, await req.json().catch(() => null));
  if (!edited.ok) {
    return NextResponse.json({ error: edited.why }, { status: edited.why === "stale" ? 409 : 400 });
  }
  const saved = await saveSermon(userId, edited.piece);
  return saved ? NextResponse.json({ sermon: saved }) : gone();
}

/** Removed by the reader; Barnabas has no way to. */
export async function DELETE(req: Request, { params }: Ctx) {
  const userId = await getUserId(req);
  if (!hasLibrary(userId) || !sameOrigin(req)) return gone();
  return (await deleteSermon(userId, (await params).id))
    ? NextResponse.json({ ok: true })
    : gone();
}
