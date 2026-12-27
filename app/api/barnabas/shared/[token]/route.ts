import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { sameOrigin } from "@/lib/admin";
import { addShared, copyOfShared, hasLibrary, readShared } from "@/lib/barnabas";
import type { SharedPiece } from "@/lib/barnabasTypes";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ token: string }> };
const gone = () => NextResponse.json({ error: "Not found" }, { status: 404 });

/** What a link shares. Open to whoever holds the link, signed in or not. */
export async function GET(req: Request, { params }: Ctx) {
  const { token } = await params;
  const shared = await readShared(token);
  if (!shared) return gone();
  const userId = await getUserId(req).catch(() => null);
  const mine = hasLibrary(userId) ? await copyOfShared(userId, token, shared.kind) : null;
  return NextResponse.json({ ...shared, ...(mine ? { mine } : {}) } satisfies SharedPiece, {
    headers: { "cache-control": "no-store" },
  });
}

/** Add it to the reader's own library, as a copy that is theirs. */
export async function POST(req: Request, { params }: Ctx) {
  const userId = await getUserId(req);
  if (!hasLibrary(userId)) {
    return NextResponse.json({ error: "sign-in" }, { status: 401 });
  }
  if (!sameOrigin(req)) return gone();
  const id = await addShared(userId, (await params).token);
  if (!id) return gone();
  if (id === "full") return NextResponse.json({ error: "full" }, { status: 409 });
  return NextResponse.json({ id });
}
