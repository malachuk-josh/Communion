import { NextResponse } from "next/server";
import { getRealUserId } from "@/lib/auth";
import { isOwner, sameOrigin, switchedOff, unnamedGuests } from "@/lib/admin";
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
 *
 * The same for the accounts the owner has switched off, which lose their
 * sign-in as well, as a person deleting their own account does.
 */
export async function GET(req: Request) {
  if (!isOwner(await getRealUserId(req))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({
    count: (await unnamedGuests()).length,
    switchedOff: (await switchedOff()).length,
  });
}

/**
 * Take away the sign-in of a switched-off account. True when it is gone, or
 * was never there; false when Clerk could not be reached or refused.
 *
 * Done before the erasure and required by it: erasing takes the account off
 * the switched-off list, so an account erased here with its sign-in left
 * standing would simply be switched back on, empty.
 */
async function removeSignIn(userId: string): Promise<boolean> {
  if (!userId.startsWith("user_")) return true;
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) return true;
  try {
    const { clerkClient } = await import("@clerk/nextjs/server");
    await (await clerkClient()).users.deleteUser(userId);
    return true;
  } catch (e) {
    return (e as { status?: number })?.status === 404;
  }
}

export async function POST(req: Request) {
  if (!isOwner(await getRealUserId(req)) || !sameOrigin(req)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const body = (await req.json().catch(() => null)) as { confirm?: string } | null;
  const off = body?.confirm === "erase-switched-off";
  if (!off && body?.confirm !== "erase-unnamed-guests") {
    return NextResponse.json({ error: "Not confirmed." }, { status: 400 });
  }

  const all = off ? await switchedOff() : await unnamedGuests();
  const batch = all.slice(0, BATCH);
  let removed = 0;
  for (let i = 0; i < batch.length; i += AT_ONCE) {
    const done = await Promise.allSettled(
      batch.slice(i, i + AT_ONCE).map(async (id) => {
        if (off && !(await removeSignIn(id))) throw new Error("sign-in kept");
        return deleteAccount(id);
      })
    );
    removed += done.filter((d) => d.status === "fulfilled").length;
  }
  return NextResponse.json({ removed, remaining: all.length - removed });
}
