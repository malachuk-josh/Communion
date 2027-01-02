import { seedExamples } from "@/lib/barnabasExamples";
import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { sameOrigin } from "@/lib/admin";
import {
  MAX_MESSAGE,
  barnabasConfigured,
  clearConversation,
  clearMemory,
  barnabasAccess,
  hasBarnabas,
  hasLibrary,
  listDevotionals,
  listSermons,
  newConversation,
  nextReset,
  readConversation,
  readDevotional,
  readMemory,
  readSermon,
  recordBarnabasUsage,
  roomLeft,
  takeTurn,
  turnsLeft,
  writeConversation,
  type BarnabasUsage,
} from "@/lib/barnabas";
import { BARNABAS_SYSTEM, CRISIS_NOTE, detectCrisis, readerContext } from "@/lib/barnabasPrompt";
import { getBook, getTranslation } from "@/lib/bible";
import { TOOLS, runTool, toolLabel } from "@/lib/barnabasTools";
import type { BarnabasStatus, ShownTurn } from "@/lib/barnabasTypes";
import { resolvedBarnabas, toneNote, webTools, type ResolvedBarnabas } from "@/lib/barnabasSettings";
import { MAX_SENTENCE, SentenceChunker, listening, signSay, voice } from "@/lib/barnabasVoice";
import { db, keys } from "@/lib/db";
import { ReplyClock } from "@/lib/replyClock";
import { dayIn, isZone } from "@/lib/zoneTime";

export const dynamic = "force-dynamic";
// a turn may read several passages and write a whole devotional, and a long
// one is a few minutes of writing
export const maxDuration = 300;

import Beta = Anthropic.Beta;
type Param = Beta.BetaMessageParam;

/** Lookups and saves in one turn, after which he has to answer. */
const MAX_STEPS = 10;
const MAX_TOKENS = 32000;

/*
 * A thinking block belongs to the exact instructions and tools it was made
 * with. A conversation here outlives deployments, and a deployment can change
 * either, so each request says to let go of a block that no longer fits
 * rather than refuse the turn. If the API ever turns that option down, this
 * server stops sending it and the turn is sent again the plain way.
 */
const BINDING_BETA = "thinking-binding-controls-2026-08-01";
const BINDING_ERROR = /block_binding|thinking-binding|prefix_mismatch/i;
const QUICK_ERROR = /between_tools|thinking\.type/i;
let binding = true;
/*
 * A spoken turn goes to the voice model with the least thinking it allows,
 * so his first words come fast: on Claude Sonnet 5.5 that is `between_tools`
 * (no extended thinking), as in the Barnabas app. Typed turns keep the main
 * model with adaptive thinking. Changing models inside one conversation is
 * fine: thinking blocks go back unchanged and the API drops any a model
 * cannot read. Turned off, like the option above, if the API ever refuses it.
 */
let quick = true;

function params(
  ai: ResolvedBarnabas,
  context: string,
  messages: Param[],
  spoken: boolean
): Beta.MessageCreateParamsStreaming {
  const tone = toneNote(ai.tone);
  const model = spoken ? ai.voiceModel : ai.model;
  const light = spoken && quick && model.startsWith("claude-sonnet-5-5");
  return {
    model,
    max_tokens: MAX_TOKENS,
    stream: true,
    thinking: light
      ? ({ type: "between_tools" } as unknown as Beta.BetaThinkingConfigParam)
      : binding
        ? { type: "adaptive", block_binding: { prefix_mismatch_behavior: "drop_block" } }
        : { type: "adaptive" },
    output_config: { effort: spoken ? ai.voiceEffort : ai.effort },
    // the growing conversation, after the two breakpoints in the system blocks
    cache_control: { type: "ephemeral" },
    tools: [...TOOLS, ...webTools(model, ai)] as unknown as Beta.BetaToolUnion[],
    system: [
      // the same for everyone: cached across every reader
      { type: "text", text: BARNABAS_SYSTEM, cache_control: { type: "ephemeral" } },
      // the owner's tone setting, when it is not his usual
      ...(tone ? [{ type: "text" as const, text: tone }] : []),
      // this reader's, as it was when the conversation began
      { type: "text", text: context, cache_control: { type: "ephemeral" } },
    ],
    messages,
    ...(binding && !light ? { betas: [BINDING_BETA] } : {}),
  };
}

/** Their name, and the time zone the app last knew them to be in. */
async function readerOf(userId: string): Promise<{ name: string; tz?: string }> {
  const profile = await db().hgetall(keys.user(userId));
  return { name: (profile?.displayName ?? "").trim(), tz: profile?.planReminderTz };
}

/** Whether this reader has Barnabas, and what is waiting for them. */
export async function GET(req: Request) {
  const userId = await getUserId(req);
  if (!hasLibrary(userId)) return NextResponse.json({ on: false } satisfies BarnabasStatus);
  // the reference devotional and sermons, the first time a reader looks
  await seedExamples(userId).catch((err) => console.error("barnabas examples:", err));
  const access = await barnabasAccess(userId);
  if (!access) {
    // not signed in: no conversation and no voice, but the same shelves
    const [devotionals, sermons] = await Promise.all([
      listDevotionals(userId),
      listSermons(userId),
    ]);
    return NextResponse.json({
      on: false,
      library: true,
      devotionals: devotionals.length,
      sermons: sermons.length,
    } satisfies BarnabasStatus);
  }
  const [set, day, conv, memory, devotionals, sermons] = await Promise.all([
    resolvedBarnabas(),
    turnsLeft(userId!, access),
    readConversation(userId!),
    readMemory(userId!),
    listDevotionals(userId!),
    listSermons(userId!),
  ]);
  const heard = access.full && voice.configured() && set.voice;
  return NextResponse.json({
    on: true,
    library: true,
    ready: barnabasConfigured(),
    ...(day.left === null ? {} : { left: day.left, perDay: day.perDay ?? undefined }),
    ...(day.shared ? { shared: true } : {}),
    resetsAt: nextReset(),
    devotionals: devotionals.length,
    sermons: sermons.length,
    memory,
    // his voice and speaking to him: for the accounts the owner has chosen
    voice: heard,
    ...(access.full && set.talk
      ? { listen: listening.configured() ? ("cloud" as const) : ("device" as const) }
      : {}),
    fillers: heard && set.fillers,
    ...(heard ? { voiceTag: voice.tag(set.voiceId) } : {}),
    talk: conv?.id,
    turns: conv?.shown ?? [],
  } satisfies BarnabasStatus);
}

/** Begin again, or have him forget what he was keeping. */
export async function DELETE(req: Request) {
  const userId = await getUserId(req);
  if (!(await hasBarnabas(userId)) || !sameOrigin(req)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const what = new URL(req.url).searchParams.get("what");
  if (what === "memory") await clearMemory(userId!);
  else if (what === "talk") await clearConversation(userId!);
  else return NextResponse.json({ error: "Which?" }, { status: 400 });
  return NextResponse.json({ ok: true });
}

interface TurnBody {
  text?: string;
  lang?: string;
  /** begin a new conversation rather than carry the last one on */
  fresh?: boolean;
  /** the devotional or sermon they opened him from, if any */
  devotional?: string;
  /** they said this aloud, and will hear the reply */
  spoken?: boolean;
  /** they cut his last reply short: the last sentence of it they heard */
  heard?: string;
  /** the time zone their device is in, so that his today is theirs */
  tz?: unknown;
  /** the screen they are on, and where they are in The Word if they have been there */
  at?: { path?: unknown; b?: unknown; c?: unknown; t?: unknown };
}

/** The screens a reader can be on, as he should hear them named. */
const SCREENS: [RegExp, string][] = [
  [/^\/$/, "The Word"],
  [/^\/menu\/journal\/barnabas\/dev-/, "one of their devotionals"],
  [/^\/menu\/journal\/barnabas\/ser-/, "one of their sermons"],
  [/^\/menu\/journal\/barnabas/, "your own screen, with this conversation"],
  [/^\/menu\/journal/, "the Journal"],
  [/^\/discover/, "the Home screen"],
  [/^\/maps/, "Maps"],
  [/^\/bookshelf/, "the Bookshelf"],
  [/^\/(menu\/)?settings/, "Settings"],
];

/**
 * Where the reader is, in a line for him: what "next chapter" and "go back"
 * are measured from. Built from a known list and the app's own book names,
 * so nothing the browser sends reaches him as words of its own.
 */
function placeNote(at: TurnBody["at"]): string | null {
  const path = typeof at?.path === "string" ? at.path : "";
  const screen = SCREENS.find(([shape]) => shape.test(path))?.[1];
  const book = getBook(Number(at?.b));
  const chapter = Number(at?.c);
  const place =
    book && Number.isInteger(chapter) && chapter >= 1 && chapter <= book.chapters
      ? `${book.en} ${chapter}`
      : "";
  if (!screen && !place) return null;
  // the translation on their screen, so "in the ESV" is a change he can see
  const tr = typeof at?.t === "string" ? getTranslation(at.t) : undefined;
  const reading = tr ? `, reading the ${tr.name} (${tr.abbrev})` : "";
  if (screen === "The Word") {
    return `[From the app: they are in The Word now${place ? `, at ${place}` : ""}${reading}.]`;
  }
  return `[From the app: they are on ${screen ?? "another screen of the app"} now.${
    place ? ` In The Word they were last at ${place}${reading}.` : ""
  }]`;
}

/**
 * One turn. The reply is lines of JSON: {"t"} for each piece of what he
 * says, {"tool", "label"} while he looks something up or saves, {"link"} for
 * a devotional he saved or changed, then one {"end"} with what is left today.
 * Anything that goes wrong after the first line is an {"error"} line.
 */
export async function POST(req: Request) {
  // from the first moment: the host is counting too
  const clock = new ReplyClock();
  let replying = false;
  try {
    const res = await turn(req, clock);
    // a reply stops its own clock when it ends; a refusal is over already
    replying = res.status === 200;
    return res;
  } finally {
    if (!replying) clock.done();
  }
}

async function turn(req: Request, clock: ReplyClock): Promise<Response> {
  const userId = await getUserId(req);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await barnabasAccess(userId);
  if (!access) return NextResponse.json({ error: "not-allowed" }, { status: 403 });
  if (!sameOrigin(req)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!barnabasConfigured()) {
    return NextResponse.json({ error: "not-ready" }, { status: 503 });
  }

  const body = (await req.json().catch(() => null)) as TurnBody | null;
  const said = String(body?.text ?? "").trim();
  if (!said || said.length > MAX_MESSAGE) {
    return NextResponse.json({ error: "bad-message" }, { status: 400 });
  }
  const lang = body?.lang === "es" ? "es" : "en";
  const ai = await resolvedBarnabas();
  // speaking to him and hearing him are the owner's to give, per account
  const spokenTurn = body?.spoken === true && ai.talk && access.full;
  // said aloud as it is written, when the owner lets him be heard
  const aloud = spokenTurn && ai.voice;

  const [reader, had] = await Promise.all([
    readerOf(userId),
    body?.fresh ? null : readConversation(userId),
  ]);
  // where their device is now, or where the app last knew them to be
  const tz = isZone(body?.tz) ? body.tz : reader.tz;
  const today = dayIn(tz);

  let conv = had;
  if (conv && !roomLeft(conv)) {
    return NextResponse.json({ error: "too-long" }, { status: 409 });
  }
  if (!conv) {
    const [memory, devotionals, sermons] = await Promise.all([
      readMemory(userId),
      listDevotionals(userId),
      listSermons(userId),
    ]);
    conv = newConversation(
      readerContext({
        name: reader.name,
        lang,
        today,
        memory,
        devotionals: devotionals.map((d) => ({ id: d.id, title: d.title, days: d.days.length })),
        sermons: sermons.map((s) => ({ id: s.id, title: s.title, status: s.status })),
      }),
      lang
    );
    conv.day = today;
  }

  const taken = await takeTurn(userId, access);
  if (!taken.ok) {
    return NextResponse.json({ error: "day-limit", resetsAt: nextReset() }, { status: 429 });
  }

  // what he is handed: the app's notes first, then what they said
  const blocks: Beta.BetaTextBlockParam[] = [];
  if (detectCrisis(said)) blocks.push({ type: "text", text: CRISIS_NOTE });
  const opened = body?.devotional ? await readDevotional(userId, body.devotional) : null;
  if (opened) {
    blocks.push({
      type: "text",
      text: `[From the app: they opened you from their devotional "${opened.title}" (id ${opened.id}, ${opened.days.length} days). What they say next is probably about it; read it with read_devotional before changing it.]`,
    });
  }
  const sermon = body?.devotional && !opened ? await readSermon(userId, body.devotional) : null;
  if (sermon) {
    blocks.push({
      type: "text",
      text: `[From the app: they opened you from their sermon "${sermon.title}" (id ${sermon.id}, ${sermon.status}). What they say next is probably about it; read it with read_sermon before changing it.]`,
    });
  }
  if (spokenTurn) {
    blocks.push({
      type: "text",
      text: `[From the app: they said this aloud${aloud ? " and will hear your reply read to them" : ""}. Answer as under "When you are heard".]`,
    });
  }
  if (typeof body?.heard === "string" && ai.talk && access.full) {
    const heard = body.heard.replace(/\s+/g, " ").trim().slice(0, 300);
    blocks.push({
      type: "text",
      text: heard
        ? `[From the app: they interrupted your last reply while it was being read to them. The last of it they heard was: "${heard.replace(/"/g, "'")}" They did not hear what came after.]`
        : "[From the app: they interrupted your last reply before hearing any of it.]",
    });
  }
  // a conversation is carried on for days, and what he was told when it
  // began still says the day it began
  if (conv.day !== today) {
    blocks.push({ type: "text", text: `[From the app: today is now ${today}.]` });
    conv.day = today;
  }
  if (conv.cut) {
    blocks.push({
      type: "text",
      text: "[From the app: your last reply was cut short before you finished it, and they were told so. Anything you had not finished saving was not saved. If they ask you to go on, pick it up from there.]",
    });
    delete conv.cut;
  }
  const place = placeNote(body?.at);
  if (place) blocks.push({ type: "text", text: place });
  blocks.push({ type: "text", text: said });

  const working: Param[] = [...(conv.messages as Param[]), { role: "user", content: blocks }];
  const client = new Anthropic({ maxRetries: 2, timeout: 280_000, fetch: clock.fetch });
  const encoder = new TextEncoder();
  const used: BarnabasUsage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const talk = conv;

  const reply = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (line: unknown) => {
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
        } catch {
          // the reader has gone
        }
      };
      let spoken = "";
      // his sentences as they finish, each signed for this reader so the
      // page can ask for it in his voice
      const chunker = aloud ? new SentenceChunker() : null;
      const sayAloud = (sentences: string[]) => {
        for (const sentence of sentences) {
          const text = sentence.slice(0, MAX_SENTENCE);
          send({
            say: text,
            ...(voice.configured() ? { sig: signSay(userId, talk.lang, text) } : {}),
          });
        }
      };
      const links: NonNullable<ShownTurn["links"]> = [];
      let reached = false;
      // what he has said since the last finished step of this turn
      let piece = "";
      /** Keep the turn in the conversation, as both of them will see it. */
      const keep = async (cut?: "stopped" | "slow") => {
        talk.messages = working;
        talk.shown.push(
          { role: "user", text: said },
          {
            role: "assistant",
            text: spoken,
            ...(links.length ? { links } : {}),
            ...(cut ? { cut } : {}),
          }
        );
        if (cut) talk.cut = true;
        talk.updatedAt = Date.now();
        await writeConversation(userId, talk);
      };
      try {
        let done = false;
        for (let step = 0; step < MAX_STEPS && !done; step++) {
          let message: Beta.BetaMessage;
          piece = "";
          const ask = async () => {
            clock.heard("starting");
            let searching = false;
            const stream = client.beta.messages.stream(params(ai, talk.context, working, spokenTurn), {
              signal: AbortSignal.any([req.signal, clock.signal]),
            });
            stream.on("text", (delta) => {
              // a gap between what he said before a lookup and after it
              if (!piece && spoken) send({ t: "\n\n" });
              piece += delta;
              send({ t: delta });
              if (chunker) sayAloud(chunker.push(delta));
            });
            stream.on("streamEvent", (event) => {
              if (event.type === "content_block_start") {
                const kind = event.content_block.type;
                searching = kind === "server_tool_use";
                clock.heard(
                  kind === "text" ? "speaking" : kind === "tool_use" ? "writing" : "thinking"
                );
              } else if (event.type === "content_block_stop") {
                // whatever comes next says so as it begins, and at once; only
                // a search is worth waiting on between the two
                clock.heard(searching ? "thinking" : "starting");
              }
              // as soon as he reaches for a tool, before its input is written
              if (
                event.type === "content_block_start" &&
                (event.content_block.type === "tool_use" ||
                  event.content_block.type === "server_tool_use")
              ) {
                send({ tool: event.content_block.name, label: "" });
              }
            });
            stream.on("contentBlock", (block) => {
              if (block.type === "tool_use") {
                send({
                  tool: block.name,
                  label: toolLabel(block.name, (block.input ?? {}) as Record<string, unknown>),
                });
              }
            });
            return stream.finalMessage();
          };
          try {
            message = await ask();
          } catch (err) {
            // Refused before a word was sent, with the newer option on: send
            // it once more the plain way. When the refusal names the option,
            // this server stops sending it; otherwise it is only this once.
            const refused =
              err instanceof Anthropic.APIError &&
              err.status === 400 &&
              (binding || (spokenTurn && quick)) &&
              !piece;
            if (!refused) throw err;
            const said400 = (err as Error)?.message ?? "";
            const named = BINDING_ERROR.test(said400);
            const namedQuick = QUICK_ERROR.test(said400);
            console.error(
              "barnabas: refused with a newer thinking option; sending without it",
              named,
              namedQuick
            );
            const was = { binding, quick };
            binding = false;
            quick = false;
            try {
              message = await ask();
            } finally {
              binding = was.binding && !named;
              quick = was.quick && !namedQuick;
            }
          }
          clock.rest();
          // the end of what he said before a lookup is the end of a sentence
          if (chunker) sayAloud(chunker.flush());
          reached = true;
          const u = message.usage;
          used.input += u.input_tokens ?? 0;
          used.output += u.output_tokens ?? 0;
          used.cacheRead += u.cache_read_input_tokens ?? 0;
          used.cacheWrite += u.cache_creation_input_tokens ?? 0;
          const words = piece;
          if (words) spoken += (spoken ? "\n\n" : "") + words;
          piece = "";
          if (message.stop_reason === "max_tokens") {
            // cut off mid-thought: a tool call in it may be half written, so
            // none is run, and only what he said is kept
            if (!words) throw new Error("cut off");
            working.push({ role: "assistant", content: [{ type: "text", text: words }] });
            break;
          }
          working.push({ role: "assistant", content: message.content as Beta.BetaContentBlockParam[] });

          // a long web search can pause the turn; sending it back resumes it
          if (message.stop_reason === "pause_turn") continue;
          if (message.stop_reason === "tool_use") {
            const results: Beta.BetaToolResultBlockParam[] = [];
            for (const block of message.content) {
              if (block.type !== "tool_use") continue;
              const result = await runTool(block.name, block.input, {
                userId,
                lang: talk.lang,
                today,
              });
              if (result.link && !links.some((l) => l.id === result.link!.id)) {
                links.push(result.link);
                send({ link: result.link });
              } else if (result.link) {
                // the same devotional, changed again: its title may have too
                links.find((l) => l.id === result.link!.id)!.title = result.link.title;
              }
              // a screen he was asked to open: the browser goes there now
              if (result.navigate && !result.isError) send({ navigate: result.navigate });
              // something of their Journal he changed: a page showing it reads it again
              if (result.changed && !result.isError) send({ changed: result.changed });
              results.push({
                type: "tool_result",
                tool_use_id: block.id,
                content: result.content,
                ...(result.isError ? { is_error: true } : {}),
              });
            }
            working.push({ role: "user", content: results });
          } else {
            done = true;
            if (message.stop_reason === "refusal" && !spoken) throw new Error("declined");
          }
        }
        if (!spoken.trim()) throw new Error("nothing said");

        await keep();
        send({
          end: true,
          talk: talk.id,
          ...(taken.left === null ? {} : { left: Math.max(0, taken.left) }),
        });
      } catch (err) {
        // a reply cut short is not charged to them
        if (!reached || clock.cut) await taken.giveBack().catch(() => {});
        if (!req.signal.aborted) {
          const status = err instanceof Anthropic.APIError ? err.status : undefined;
          console.error("barnabas: turn failed", clock.cut ?? "", status, (err as Error)?.message);
          if (clock.cut && (piece || spoken || links.length)) {
            // what he had said and saved stands, and the talk goes on from it
            const before = working[working.length - 1];
            let words = piece;
            if (before.role === "assistant") {
              // stopped while resuming a long search: keep only its words,
              // for a search without its answer cannot be handed back
              working.pop();
              const text = (Array.isArray(before.content) ? before.content : [])
                .flatMap((b) => (b.type === "text" ? [b.text] : []))
                .join("");
              words = [text, piece].filter(Boolean).join("\n\n");
            }
            working.push({
              role: "assistant",
              content: [{ type: "text", text: words.trim() ? words : "(Cut short.)" }],
            });
            if (piece) spoken += (spoken ? "\n\n" : "") + piece;
            const kept = await keep(clock.cut).then(
              () => true,
              () => false
            );
            if (kept) {
              send({
                end: true,
                cut: clock.cut,
                talk: talk.id,
                ...(taken.left === null ? {} : { left: Math.max(0, taken.left) + 1 }),
              });
              return;
            }
          }
          send({
            error: clock.cut
              ? clock.cut
              : status === 429 || status === 529
                ? "busy"
                : status === 401 || status === 403
                  ? "not-ready"
                  : (err as Error)?.message === "declined"
                    ? "declined"
                    : "failed",
          });
        }
      } finally {
        clock.done();
        await recordBarnabasUsage(taken.day, used).catch(() => {});
        try {
          controller.close();
        } catch {
          // already closed by the reader leaving
        }
      }
    },
  });

  return new Response(reply, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}
