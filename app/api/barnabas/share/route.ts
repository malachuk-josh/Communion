import { NextResponse } from "next/server";
import { getDisplayName, getUserId, nameNotAddress } from "@/lib/auth";
import { sameOrigin } from "@/lib/admin";
import { hasBarnabas, sharePiece } from "@/lib/barnabas";

export const dynamic = "force-dynamic";

/**
 * Share one of the reader's devotionals or sermons by a link, or refresh the
 * link it already has with the piece as it now stands. Only a reader who has
 * Barnabas shares; anyone can read what the link shows, and any account can
 * add it to its own library.
 */
export async function POST(req: Request) {
  const userId = await getUserId(req);
  if (!(await hasBarnabas(userId)) || !sameOrigin(req)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  // the link is read by people with no account at all, so never an address
  const sharedBy = nameNotAddress(await getDisplayName(req));
  const token = await sharePiece(userId!, id, sharedBy);
  if (!token) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? new URL(req.url).origin;
  return NextResponse.json({ url: `${origin}/shared/barnabas/${token}` });
}
