// Admin data, and who is allowed to see it.
//
// There are two standings, not one:
//
//   the owner    the account ids in ADMIN_USER_IDS (comma-separated), with
//                the app owner's id as the default so the dashboard works
//                without extra configuration. This cannot be granted from
//                inside the app — it is decided by the deployment, which is
//                what keeps it from being handed round by mistake.
//
//   trusted      people the owner has switched on from the dashboard. They
//                see everything the dashboard shows. They cannot grant
//                trust, and they cannot stand in another person's account:
//                both of those stay with the owner, because they are the two
//                powers that could be used to take the app away from the
//                person who owns it.
//
// Every admin route must ask isTrusted() (or isOwner(), where the stricter
// answer is the right one) before returning anything.

import { nanoid } from "nanoid";
import { db, keys } from "@/lib/db";
import { impersonationEnabled } from "@/lib/impersonate";
import { askSummary, askTiers, type AskSummary, type AskTier } from "@/lib/ask";
import { barnabasIds, barnabasSummary, type BarnabasSummary } from "@/lib/barnabas";

const DEFAULT_OWNERS = ["user_3GNx7nrvGoTT4MowltjVNjsttb2"];

function owners(): string[] {
  const configured = process.env.ADMIN_USER_IDS?.trim();
  if (!configured) return DEFAULT_OWNERS;
  return configured
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

export function isOwner(userId: string | null): boolean {
  return !!userId && owners().includes(userId);
}

/** Just the granted ones — the owner is not in here and cannot be removed. */
export async function trustedIds(): Promise<string[]> {
  return db().smembers(keys.trustedAdmins);
}

/** Whether this account may open the dashboard at all. */
export async function isTrusted(userId: string | null): Promise<boolean> {
  if (!userId) return false;
  if (isOwner(userId)) return true;
  return (await trustedIds()).includes(userId);
}

/** Grant or withdraw. Owners are refused: their standing is not ours to edit. */
export async function setTrusted(
  userId: string,
  trusted: boolean
): Promise<void> {
  if (isOwner(userId)) return;
  const kv = db();
  if (trusted) await kv.sadd(keys.trustedAdmins, userId);
  else await kv.srem(keys.trustedAdmins, userId);
}

/*
 * Switching an account off.
 *
 * Deactivating is not deleting and is not meant to be. Everything the person
 * wrote stays exactly where it is — their journal, their plans, the verses on
 * their wall — because a decision about somebody should be one that can be
 * taken back, and a deletion cannot. What changes is that they can no longer
 * act: lib/auth stops answering to their identity, so every route in the app
 * refuses them from the next request onward. Switching it back on restores
 * them whole, which is the point of doing it this way.
 *
 * Owners cannot be switched off, here and again at the route. A power that can
 * turn off the person holding it is a power that can take the app away.
 */

/** Read at most this often. See activeDeactivated(). */
const DEACTIVATED_TTL_MS = 15_000;
let deactivatedCache: { at: number; ids: Set<string> } | null = null;

/**
 * The switched-off accounts, cached for a few seconds.
 *
 * This is asked on every authenticated request in the app — it is the check
 * that makes deactivation mean anything — so an uncached read would put a
 * round trip in front of every single call. The cost of the cache is that
 * switching an account off takes up to fifteen seconds to bite, which for a
 * moderation decision is nothing, and the benefit is that the feature is free
 * for the other 99.99% of requests, which belong to people who are fine.
 */
export async function deactivatedIds(): Promise<Set<string>> {
  const now = Date.now();
  if (deactivatedCache && now - deactivatedCache.at < DEACTIVATED_TTL_MS) {
    return deactivatedCache.ids;
  }
  const ids = new Set(await db().smembers(keys.deactivatedUsers));
  deactivatedCache = { at: now, ids };
  return ids;
}

export async function isDeactivated(userId: string | null): Promise<boolean> {
  if (!userId) return false;
  if (isOwner(userId)) return false; // never, however the set got written
  return (await deactivatedIds()).has(userId);
}

/** Switch an account off, or back on. Records who did it, and when. */
export async function setDeactivated(
  userId: string,
  off: boolean,
  by: string
): Promise<void> {
  if (isOwner(userId)) return;
  const kv = db();
  if (off) await kv.sadd(keys.deactivatedUsers, userId);
  else await kv.srem(keys.deactivatedUsers, userId);
  // the reader of this cache may be this very process, and the admin who just
  // pressed the button should see the result rather than the last fifteen
  // seconds' answer
  deactivatedCache = null;
  const at = Date.now();
  await kv.zadd(
    keys.adminDeactivations,
    at,
    JSON.stringify({ user: userId, by, off, at, n: nanoid(6) })
  );
}

export interface Deactivation {
  user: string;
  by: string;
  off: boolean;
  at: number;
}

export interface Takeover {
  as: string;
  by: string;
  at: number;
}

/** A power with no record of its use is one nobody can be held to. */
export async function recordTakeover(by: string, as: string): Promise<void> {
  const at = Date.now();
  await db().zadd(
    keys.adminTakeovers,
    at,
    // the nonce is not decoration: zset members are unique by value, so two
    // entries written in the same millisecond would collapse into one
    JSON.stringify({ as, by, at, n: nanoid(6) })
  );
}

/**
 * Requests that carry someone else's authority, from somewhere else.
 *
 * Nothing else in the app has needed this, because nothing else in it has
 * been driven by a cookie — every other route is authorised by a header the
 * client had to set deliberately, which a form on another site cannot do. The
 * two routes below are the exception, so they check where they were called
 * from rather than trusting that Clerk's own cookie is same-site.
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // not a browser form post; no ambient authority
  const allowed = new Set<string>();
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) {
    try {
      allowed.add(new URL(configured).origin);
    } catch {
      // a mangled value is not a permission
    }
  }
  try {
    allowed.add(new URL(req.url).origin);
  } catch {
    // unreachable for a real request
  }
  const host = req.headers.get("host");
  if (host) {
    allowed.add(`https://${host}`);
    allowed.add(`http://${host}`);
  }
  return allowed.has(origin);
}

async function recentDeactivations(limit: number): Promise<Deactivation[]> {
  const raw = await db().zrangebyscore(
    keys.adminDeactivations,
    0,
    Number.MAX_SAFE_INTEGER
  );
  const out: Deactivation[] = [];
  for (const row of raw) {
    try {
      const entry = JSON.parse(row) as Deactivation;
      if (entry?.user && entry?.by) out.push(entry);
    } catch {
      // a row we can't read is a row we don't show
    }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, limit);
}

async function recentTakeovers(limit: number): Promise<Takeover[]> {
  const raw = await db().zrangebyscore(
    keys.adminTakeovers,
    0,
    Number.MAX_SAFE_INTEGER
  );
  const out: Takeover[] = [];
  for (const row of raw) {
    try {
      const entry = JSON.parse(row) as Takeover;
      if (entry?.as && entry?.by) out.push(entry);
    } catch {
      // a row we can't read is a row we don't show
    }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, limit);
}

export interface AdminUser {
  userId: string;
  displayName: string;
  email?: string;
  createdAt?: number;
  lastSignInAt?: number;
  bookmarks: number;
  pushDevices: number;
  guest: boolean;
  /** switched on by the owner; the owner's own row reads true and is fixed */
  trusted: boolean;
  /** switched off by the owner — signed in or not, they can do nothing */
  deactivated: boolean;
  /**
   * Illumination: the tier, for an account — standard, plus or unlimited,
   * the owner always unlimited — and null for a guest, who has none.
   */
  tier: AskTier | null;
  /** Barnabas: given by the owner; the owner's own row reads true and is fixed */
  barnabas: boolean;
}

export interface AdminSummary {
  /** who is looking, so the view can withhold what only the owner may do */
  viewerId: string;
  viewerIsOwner: boolean;
  /** whether standing in an account is possible at all in this deployment */
  takeoverAvailable: boolean;
  /** owners only: the record of who stood in whom */
  takeovers: (Takeover & { asName: string; byName: string })[];
  /** owners only: the record of who was switched off, and by whom */
  deactivations: (Deactivation & { userName: string; byName: string })[];
  totals: {
    users: number;
    clerkUsers: number;
    guests: number;
    /** walking at least one reading plan */
    onPlan: number;
    bookmarks: number;
    pushDevices: number;
  };
  users: AdminUser[];
  /** questions asked in study mode, and what they are costing */
  ask: AskSummary;
  barnabas: BarnabasSummary;
}

async function countFor(userId: string) {
  const kv = db();
  const [bookmarks, push] = await Promise.all([
    kv.hgetall(keys.userBookmarks(userId)),
    kv.hgetall(keys.userPushSubs(userId)),
  ]);
  return {
    bookmarks: Object.keys(bookmarks ?? {}).length,
    pushDevices: Object.keys(push ?? {}).length,
  };
}

/**
 * The guests with no name of their own: every id the dashboard lists that is
 * not a signed-in account, not an owner, not trusted, and whose profile
 * either has no display name or has the stand-in one, "Believer".
 *
 * The same sets buildSummary lists people from, so what this counts is what
 * the owner sees in the table.
 */
export async function unnamedGuests(): Promise<string[]> {
  const kv = db();
  const trusted = new Set(await trustedIds());
  const listed = new Set<string>([
    ...(await kv.smembers(keys.planUsers)),
    ...(await kv.smembers(keys.deactivatedUsers)),
    ...Object.keys(await askTiers()),
  ]);
  const guests = [...listed].filter(
    (id) => !id.startsWith("user_") && !isOwner(id) && !trusted.has(id)
  );
  const unnamed: string[] = [];
  for (let i = 0; i < guests.length; i += 20) {
    const slice = guests.slice(i, i + 20);
    const profiles = await Promise.all(slice.map((id) => kv.hgetall(keys.user(id))));
    slice.forEach((id, n) => {
      const name = (profiles[n]?.displayName ?? "").trim();
      if (!name || name === "Believer") unnamed.push(id);
    });
  }
  return unnamed;
}

/** The accounts the owner has switched off, owners and trusted admins aside. */
export async function switchedOff(): Promise<string[]> {
  const trusted = new Set(await trustedIds());
  return (await db().smembers(keys.deactivatedUsers)).filter(
    (id) => !isOwner(id) && !trusted.has(id)
  );
}

export async function buildSummary(viewerId: string): Promise<AdminSummary> {
  const kv = db();
  const viewerIsOwner = isOwner(viewerId);
  const trusted = new Set(await trustedIds());
  // read straight through: the dashboard is the one screen that must never
  // show a stale answer about who is switched off
  const deactivated = new Set(await kv.smembers(keys.deactivatedUsers));
  const tiers = await askTiers();
  const asking = Object.keys(tiers);
  const ask = await askSummary();
  const barnabas = await barnabasSummary();
  const withBarnabas = new Set(await barnabasIds());

  /*
   * Who there is to list. Accounts come from Clerk, below; a guest has no
   * account and is known only by what they have kept on the server. This used
   * to be the members of every Gathering, which was most of the guests there
   * were. Now it is the readers walking a plan — the one set the server keeps
   * of people by what they do — and whoever the owner has trusted or switched
   * off, who must be listed for those switches to be found again.
   */
  const onPlan = await kv.smembers(keys.planUsers);
  const seenUsers = new Set<string>([
    ...onPlan,
    ...trusted,
    ...deactivated,
    ...asking,
    ...withBarnabas,
  ]);

  // Clerk accounts, when configured — these carry email and sign-in data
  const clerkProfiles = new Map<
    string,
    { email?: string; createdAt?: number; lastSignInAt?: number; name?: string }
  >();
  let clerkCount = 0;
  if (process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    try {
      const { clerkClient } = await import("@clerk/nextjs/server");
      const client = await clerkClient();
      const list = await client.users.getUserList({ limit: 200 });
      clerkCount = list.totalCount ?? list.data.length;
      for (const user of list.data) {
        clerkProfiles.set(user.id, {
          email: user.primaryEmailAddress?.emailAddress,
          createdAt: user.createdAt,
          lastSignInAt: user.lastSignInAt ?? undefined,
          name: user.fullName || user.firstName || undefined,
        });
        seenUsers.add(user.id);
      }
    } catch {
      // Clerk unavailable — fall back to app-side data only
    }
  }

  const users: AdminUser[] = await Promise.all(
    [...seenUsers].map(async (userId) => {
      const profile = (await kv.hgetall(keys.user(userId))) ?? {};
      const counts = await countFor(userId);
      const clerk = clerkProfiles.get(userId);
      return {
        userId,
        displayName: profile.displayName || clerk?.name || "Believer",
        // Somebody's email address is theirs, not the app's, and a trusted
        // admin was given the dashboard to keep an eye on the app rather than
        // to collect its readers' contact details. The counts, the names and
        // the activity are all still here; the one field nobody needs in
        // order to moderate is not.
        email: viewerIsOwner ? clerk?.email : undefined,
        createdAt: clerk?.createdAt,
        lastSignInAt: clerk?.lastSignInAt,
        guest: !userId.startsWith("user_"),
        trusted: isOwner(userId) || trusted.has(userId),
        deactivated: !isOwner(userId) && deactivated.has(userId),
        tier: isOwner(userId)
          ? "unlimited"
          : userId.startsWith("user_")
            ? (tiers[userId] ?? "standard")
            : null,
        barnabas: isOwner(userId) || withBarnabas.has(userId),
        ...counts,
      };
    })
  );
  users.sort((a, b) => (b.lastSignInAt ?? 0) - (a.lastSignInAt ?? 0));

  // Names for the log, so it reads as people rather than as identifiers.
  const nameOf = new Map(users.map((u) => [u.userId, u.displayName]));
  const takeovers = viewerIsOwner
    ? (await recentTakeovers(20)).map((entry) => ({
        ...entry,
        asName: nameOf.get(entry.as) ?? entry.as,
        byName: nameOf.get(entry.by) ?? entry.by,
      }))
    : [];

  const deactivations = viewerIsOwner
    ? (await recentDeactivations(20)).map((entry) => ({
        ...entry,
        userName: nameOf.get(entry.user) ?? entry.user,
        byName: nameOf.get(entry.by) ?? entry.by,
      }))
    : [];

  return {
    viewerId,
    viewerIsOwner,
    takeoverAvailable: impersonationEnabled(),
    takeovers,
    deactivations,
    totals: {
      users: users.length,
      clerkUsers: clerkCount || users.filter((u) => !u.guest).length,
      guests: users.filter((u) => u.guest).length,
      onPlan: onPlan.length,
      bookmarks: users.reduce((sum, u) => sum + u.bookmarks, 0),
      pushDevices: users.reduce((sum, u) => sum + u.pushDevices, 0),
    },
    users,
    ask,
    barnabas,
  };
}
