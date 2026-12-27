import { NextResponse } from "next/server";
import { getRealUserId } from "@/lib/auth";
import { isOwner, sameOrigin, unnamedGuests } from "@/lib/admin";
import { deleteAccount } from "@/lib/deleteAccount";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** How many are erased in one request; the dashboard asks again for the rest. */
const BATCH = 12;
const AT_ONCE = 4;

/**
 * The guests nobody named — the "Believer" rows left from before accounts,
 * when anybody who opened the app was given a guest id.
 *
 * The owner alone, by the real session, like the other things here that
 * cannot be undone. GET counts them; POST erases a batch of them, each by the
 * same sweep a person deleting their own account gets (lib/deleteAccount).
 */
export async function GET(req: Request) {
  if (!isOwner(await getRealUserId(req))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ count: (await unnamedGuests()).length });
}

export async function POST(req: Request) {
  if (!isOwner(await getRealUserId(req)) || !sameOrigin(req)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const body = (await req.json().catch(() => null)) as { confirm?: string } | null;
  if (body?.confirm !== "erase-unnamed-guests") {
    return NextResponse.json({ error: "Not confirmed." }, { status: 400 });
  }

  const all = await unnamedGuests();
  const batch = all.slice(0, BATCH);
  let removed = 0;
  for (let i = 0; i < batch.length; i += AT_ONCE) {
    const done = await Promise.allSettled(
      batch.slice(i, i + AT_ONCE).map((id) => deleteAccount(id))
    );
    removed += done.filter((d) => d.status === "fulfilled").length;
  }
  return NextResponse.json({ removed, remaining: all.length - removed });
}
