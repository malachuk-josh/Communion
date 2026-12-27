import { Redis } from "@upstash/redis";

// Minimal key-value contract used by the app. Backed by Upstash Redis when
// configured; otherwise an in-process store so the app runs anywhere.
// The in-memory fallback does NOT persist across serverless invocations —
// it exists for local dev and preview demos.
export interface KV {
  hgetall(key: string): Promise<Record<string, string> | null>;
  hset(key: string, value: Record<string, string | number>): Promise<void>;
  hdel(key: string, field: string): Promise<void>;
  /** add to a numeric field, starting from 0, and return the new value */
  hincrby(key: string, field: string, by: number): Promise<number>;
  sadd(key: string, member: string): Promise<void>;
  srem(key: string, member: string): Promise<void>;
  smembers(key: string): Promise<string[]>;
  zadd(key: string, score: number, member: string): Promise<void>;
  zrangebyscore(key: string, min: number, max: number): Promise<string[]>;
  zrem(key: string, member: string): Promise<void>;
  expire(key: string, seconds: number): Promise<void>;
  del(key: string): Promise<void>;
}

/**
 * Dashboard-pasted env values often arrive with surrounding quotes, stray
 * whitespace, or accidental duplicate lines. Reduce to the first clean line
 * so a slightly mangled paste doesn't take down every request.
 */
function cleanEnv(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const firstLine = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine) return undefined;
  const unquoted = firstLine.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "").trim();
  return unquoted || undefined;
}

function upstashKV(redis: Redis): KV {
  return {
    async hgetall(key) {
      const value = await redis.hgetall(key);
      if (!value) return null;
      const out: Record<string, string> = {};
      if (Array.isArray(value)) {
        // with automaticDeserialization off the client returns the raw
        // flat [field, value, field, value, …] reply
        for (let i = 0; i < value.length; i += 2) {
          out[String(value[i])] = String(value[i + 1]);
        }
      } else {
        for (const [k, v] of Object.entries(value)) out[k] = String(v);
      }
      return Object.keys(out).length === 0 ? null : out;
    },
    async hset(key, value) {
      await redis.hset(key, value);
    },
    async hdel(key, field) {
      await redis.hdel(key, field);
    },
    async hincrby(key, field, by) {
      return Number(await redis.hincrby(key, field, by));
    },
    async sadd(key, member) {
      await redis.sadd(key, member);
    },
    async srem(key, member) {
      await redis.srem(key, member);
    },
    async smembers(key) {
      return redis.smembers(key);
    },
    async zadd(key, score, member) {
      await redis.zadd(key, { score, member });
    },
    async zrangebyscore(key, min, max) {
      return (await redis.zrange(key, min, max, { byScore: true })) as string[];
    },
    async zrem(key, member) {
      await redis.zrem(key, member);
    },
    async expire(key, seconds) {
      await redis.expire(key, seconds);
    },
    async del(key) {
      await redis.del(key);
    },
  };
}

interface MemoryStore {
  hashes: Map<string, Record<string, string>>;
  sets: Map<string, Set<string>>;
  zsets: Map<string, Map<string, number>>;
  expiries: Map<string, number>;
}

function memoryKV(): KV {
  const g = globalThis as unknown as { __communionStore?: MemoryStore };
  const store: MemoryStore = (g.__communionStore ??= {
    hashes: new Map(),
    sets: new Map(),
    zsets: new Map(),
    expiries: new Map(),
  });

  const expired = (key: string) => {
    const deadline = store.expiries.get(key);
    if (deadline !== undefined && Date.now() > deadline) {
      store.hashes.delete(key);
      store.sets.delete(key);
      store.zsets.delete(key);
      store.expiries.delete(key);
      return true;
    }
    return false;
  };

  return {
    async hgetall(key) {
      if (expired(key)) return null;
      const value = store.hashes.get(key);
      return value && Object.keys(value).length > 0 ? { ...value } : null;
    },
    async hset(key, value) {
      if (expired(key)) {
        // fall through — a fresh write recreates the key
      }
      const existing = store.hashes.get(key) ?? {};
      for (const [k, v] of Object.entries(value)) existing[k] = String(v);
      store.hashes.set(key, existing);
    },
    async hdel(key, field) {
      delete store.hashes.get(key)?.[field];
    },
    async hincrby(key, field, by) {
      expired(key);
      const existing = store.hashes.get(key) ?? {};
      const next = (Number(existing[field]) || 0) + by;
      existing[field] = String(next);
      store.hashes.set(key, existing);
      return next;
    },
    async sadd(key, member) {
      const set = store.sets.get(key) ?? new Set<string>();
      set.add(member);
      store.sets.set(key, set);
    },
    async srem(key, member) {
      store.sets.get(key)?.delete(member);
    },
    async smembers(key) {
      return [...(store.sets.get(key) ?? [])];
    },
    async zadd(key, score, member) {
      const zset = store.zsets.get(key) ?? new Map<string, number>();
      zset.set(member, score);
      store.zsets.set(key, zset);
    },
    async zrangebyscore(key, min, max) {
      const zset = store.zsets.get(key);
      if (!zset) return [];
      return [...zset.entries()]
        .filter(([, score]) => score >= min && score <= max)
        .sort((a, b) => a[1] - b[1])
        .map(([member]) => member);
    },
    async zrem(key, member) {
      store.zsets.get(key)?.delete(member);
    },
    async expire(key, seconds) {
      store.expiries.set(key, Date.now() + seconds * 1000);
    },
    async del(key) {
      store.hashes.delete(key);
      store.sets.delete(key);
      store.zsets.delete(key);
      store.expiries.delete(key);
    },
  };
}

let cached: KV | null = null;

export function db(): KV {
  if (cached) return cached;
  const url = cleanEnv(process.env.UPSTASH_REDIS_REST_URL);
  const token = cleanEnv(process.env.UPSTASH_REDIS_REST_TOKEN);
  // automaticDeserialization off: this KV stores JSON strings and parses
  // them itself; the client's auto-parse would hand back objects that
  // stringify to "[object Object]" and silently break every JSON value
  cached =
    url && token
      ? upstashKV(new Redis({ url, token, automaticDeserialization: false }))
      : memoryKV();
  return cached;
}

export const keys = {
  user: (userId: string) => `user:${userId}`,
  userPlans: (userId: string) => `user:${userId}:plans`,
  userNotes: (userId: string, bookNr: number) =>
    `user:${userId}:notes:${bookNr}`,
  userPushSubs: (userId: string) => `user:${userId}:push`,
  userBookmarks: (userId: string) => `user:${userId}:bookmarks`,
  userCollections: (userId: string) => `user:${userId}:collections`,
  /** where the reader is in each Bookshelf book (app/api/bookshelf/place) */
  userBookPlaces: (userId: string) => `user:${userId}:bookplaces`,
  userSeeds: (userId: string) => `user:${userId}:seeds`,
  /** reading plans a reader wrote for themselves (lib/customPlans.ts) */
  userCustomPlans: (userId: string) => `user:${userId}:custom`,
  /** custom plans their authors have listed for anyone to find */
  publicPlans: "plans:public",
  /** a published copy of one, readable by anyone holding the token */
  sharedPlan: (token: string) => `shared:plan:${token}`,
  sharedCollection: (token: string) => `shared:${token}`,
  /** a devotional or sermon as it was when its owner last shared it: { data } */
  sharedBarnabas: (token: string) => `shared:barnabas:${token}`,
  planUsers: "plans:users",
  /** everyone who asked for the verse of the day as a notification */
  votdUsers: "votd:users",
  /**
   * The verses hung on a reader's own wall.
   *
   * A hash keyed by the bookmark key rather than a list, so a verse hangs
   * once however often it is reached for — a wall with the same reference on
   * it three times is a noticeboard, not a wall — and so taking one down is a
   * single delete by the reference itself.
   */
  userWall: (userId: string) => `user:${userId}:wall`,
  /** the days the reader read and prayed (lib/tracker.ts) */
  userDays: (userId: string) => `user:${userId}:days`,
  // Barnabas (lib/barnabas): who has him, what he and a reader have said and
  // what he remembers, the devotionals they have built, and a day's tally
  barnabasUsers: "barnabas:users",
  barnabasDay: (day: string) => `barnabas:day:${day}`,
  // one of his short thinking sounds, already spoken: { v: base64 mp3 }
  barnabasFiller: (hash: string) => `barnabas:filler:${hash}`,
  userBarnabas: (userId: string) => `user:${userId}:barnabas`,
  userDevotionals: (userId: string) => `user:${userId}:devotionals`,
  userSermons: (userId: string) => `user:${userId}:sermons`,
  /** the reader's own prayer list, beside the wall (lib/prayers.ts) */
  userPrayers: (userId: string) => `user:${userId}:prayers`,
  /** Whom the owner has handed the dashboard to, beyond the owner. */
  trustedAdmins: "admin:trusted",
  /**
   * Whom the owner switched on for questions, at 25 a day, before there were
   * tiers. Read as the 25 tier, and emptied as tiers are set (lib/ask.ts).
   */
  askUsers: "ask:users",
  /** Illumination tiers above the standard day: userId → "plus" | "unlimited". */
  askTiers: "ask:tiers",
  /** One UTC day of questions: counts and tokens, per person and in all. */
  askDay: (day: string) => `ask:day:${day}`,
  /** Every time one account was stood in by another, and by whom. */
  adminTakeovers: "admin:takeovers",
  /** Accounts the owner has switched off. Nothing of theirs is deleted. */
  deactivatedUsers: "admin:deactivated",
  /** Every switching off and back on again, with who did it. */
  adminDeactivations: "admin:deactivations",

  /*
   * What the Gatherings, the Table and the calendar left behind.
   *
   * Those features are gone from the app; what people put in them is still in
   * the store. Nothing reads these keys now except account deletion, which
   * erases a person's share of them as it always did — and they are listed
   * whole, the unused ones too, so the data can be found and cleared out.
   */
  allEvents: "events:all",
  allChurches: "churches:all",
  churchRequests: (churchId: string) => `church:${churchId}:requests`,
  userChurches: (userId: string) => `user:${userId}:churches`,
  convMessages: (convId: string) => `conv:${convId}`,
  /**
   * Reactions to the messages in one conversation.
   *
   * One hash for the whole conversation, field "<messageId>:<userId>", rather
   * than a key per message: a thread is read whole and re-read every few
   * seconds, and a key per message would be one round trip per bubble on
   * every poll. Neither a message id nor a user id contains a colon, so the
   * field splits on the first one.
   */
  convReactions: (convId: string) => `conv:${convId}:reactions`,
  userConvs: (userId: string) => `user:${userId}:convs`,
  userNotifs: (userId: string) => `user:${userId}:notifs`,
  /** userId → display name, for the people search that went with the Table */
  directory: "users:directory",
  churchThreads: (churchId: string) => `church:${churchId}:threads`,
  churchWall: (churchId: string) => `church:${churchId}:wall`,
  churchPrayers: (churchId: string) => `church:${churchId}:prayers`,
  /** the open prayer wall, which belonged to no Gathering */
  publicPrayers: "prayers:public",
  /** how many prayer requests a person had posted lately */
  prayerRate: (userId: string) => `user:${userId}:prayerRate`,
  /** how many messages a person had sent lately */
  messageRate: (userId: string) => `user:${userId}:messageRate`,
  /** how many invite emails a person had had sent lately */
  inviteRate: (userId: string) => `user:${userId}:inviteRate`,
  /** how many Gatherings a person had started lately */
  churchRate: (userId: string) => `user:${userId}:churchRate`,
  prayer: (prayerId: string) => `prayer:${prayerId}`,
  prayerPrayed: (prayerId: string) => `prayer:${prayerId}:prayed`,
  thread: (threadId: string) => `thread:${threadId}`,
  threadPosts: (threadId: string) => `thread:${threadId}:posts`,
  church: (churchId: string) => `church:${churchId}`,
  churchMembers: (churchId: string) => `church:${churchId}:members`,
  churchEvents: (churchId: string) => `church:${churchId}:events`,
  invite: (token: string) => `invite:${token}`,
  event: (eventId: string) => `event:${eventId}`,
  eventRsvps: (eventId: string) => `event:${eventId}:rsvps`,
};
