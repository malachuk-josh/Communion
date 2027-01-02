"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import { api, guestId } from "@/lib/client";
import { readLocal, writeLocal } from "@/lib/storage";
import {
  CloudListener,
  CloudSpeaker,
  DeviceListener,
  DeviceSpeaker,
  ListenFailure,
  chime,
  deviceListeningAvailable,
  listMics,
  savedMic,
  deviceVoiceAvailable,
  releaseMic,
  unlockChimes,
  type ListenError,
  type Listener,
  type ListenerEvents,
  type Speaker,
} from "@/lib/barnabasTalk";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { getBook } from "@/lib/bible";
import { JOURNAL_CHANGED, OPEN_PASSAGE, WANTED_TRANSLATION, useReading } from "@/lib/reading";
import { useShare } from "@/components/BarnabasShare";
import type {
  BarnabasStatus,
  DevotionalCard,
  PassageRef,
  SermonCard,
  ShownTurn,
} from "@/lib/barnabasTypes";

type View = "talk" | "devotionals" | "sermons";

function refLabel(ref: PassageRef, lang: "en" | "es"): string {
  const book = getBook(ref.b);
  const name = book ? (lang === "es" ? book.es : book.en) : "";
  return `${name} ${ref.c}:${ref.v}${ref.end > ref.v ? `-${ref.end}` : ""}`;
}

/**
 * A devotional or a sermon in the library: the card that opens it and, for a
 * reader who has Barnabas, a Share button on the card itself, so a piece can
 * be sent on without being opened first. The button sits beside the link
 * rather than inside it, and the link it makes is shown under the card.
 */
function PieceCard({
  id,
  title,
  canShare,
  children,
}: {
  id: string;
  title: string;
  canShare: boolean;
  children: ReactNode;
}) {
  const share = useShare(id, title, "rsvp-btn bn-piece-share");
  return (
    <div className="bn-piece">
      <div className={`bn-piece-card${canShare ? " can-share" : ""}`}>
        <Link href={`/menu/journal/barnabas/${id}`} className="glass card bn-dev">
          {children}
        </Link>
        {canShare && share.button}
      </div>
      {canShare && share.panel}
    </div>
  );
}

interface Turn extends ShownTurn {
  /** what he is doing while nothing is being said yet */
  doing?: string;
  state?: "waiting" | "failed";
  note?: MessageKey;
}

const STARTERS: MessageKey[] = [
  "barnabas.start1",
  "barnabas.start2",
  "barnabas.start3",
  "barnabas.start4",
];

const HEARING: Record<ListenError, MessageKey> = {
  blocked: "barnabas.voice.blocked",
  missing: "barnabas.voice.missing",
  busy: "barnabas.voice.busy",
  silent: "barnabas.voice.silent",
  unheard: "barnabas.voice.unheard",
  lost: "barnabas.voice.lost",
  limit: "barnabas.voice.limit",
  unavailable: "barnabas.voice.unavailable",
};

/** How many thinking sounds he has in each language (lib/barnabasVoice FILLERS). */
const FILLER_COUNT = { en: 5, es: 5 };
/** Wait this long before a thinking sound; if his words come sooner, skip it. */
const FILLER_DELAY_MS = 250;
/** Hands-free: let the microphone go after this long with nothing said. */
const QUIET_MS = 3 * 60 * 1000;
const HANDS_FREE = "communion.barnabas.handsFree";
const FOLDED = "communion.barnabas.folded";

interface SayOptions {
  fresh?: boolean;
  /** said aloud, and to be answered aloud */
  spoken?: boolean;
  /** they cut his last reply short: the last of it they heard */
  heard?: string;
}

const REASONS: Record<string, MessageKey> = {
  busy: "barnabas.busy",
  "not-ready": "barnabas.notReady",
  declined: "barnabas.declined",
  "too-long": "barnabas.full",
  stopped: "barnabas.stopped",
  slow: "barnabas.slow",
};

/** What is said under a reply that ended before he had finished. */
const CUT: Record<NonNullable<ShownTurn["cut"]>, MessageKey> = {
  stopped: "barnabas.cutStopped",
  slow: "barnabas.cutSlow",
};

/** The time zone this device is in, so that his today is theirs. */
function zone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Barnabas: a conversation that builds devotionals, and the devotionals it
 * has built.
 *
 * Drawn once, above the pages (components/BarnabasHost), and shown in his own
 * page when it is on the screen. `away` is every other time: the conversation
 * carries on, the microphone with it, and a small dock stands in for him.
 */
export default function Barnabas({ away = false }: { away?: boolean }) {
  const { t, lang } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const { position } = useReading();
  /** the piece they opened him from, as his own page's address gives it */
  const asked = useSearchParams().get("d") ?? "";
  const [about, setAbout] = useState("");
  /** he moved the screen, or was left talking: the dock stays until dismissed */
  const [docked, setDocked] = useState(false);
  /** a long conversation shown as its last exchange only, the rest folded away */
  const [folded, setFolded] = useState(false);
  useEffect(() => setFolded(readLocal(FOLDED) === "1"), []);
  const fold = (on: boolean) => {
    setFolded(on);
    writeLocal(FOLDED, on ? "1" : "0");
  };
  const [status, setStatus] = useState<BarnabasStatus | null>(null);
  /** the server could not be asked, and how many times it has been */
  const [unreached, setUnreached] = useState(false);
  const [asks, setAsks] = useState(0);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [devotionals, setDevotionals] = useState<DevotionalCard[] | null>(null);
  const [sermons, setSermons] = useState<SermonCard[] | null>(null);
  const [talk, setTalk] = useState("");
  const [speaking, setSpeaking] = useState<number | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [view, setView] = useState<View>("talk");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [full, setFull] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const aboutSent = useRef(false);
  // ---- speaking with him ----
  const speaker = useRef<Speaker | null>(null);
  const listener = useRef<Listener | null>(null);
  const [canTalk, setCanTalk] = useState(false);
  const [micOn, setMicOn] = useState(false);
  /** his voice is sounding now */
  const [aloud, setAloud] = useState(false);
  const [interim, setInterim] = useState("");
  const [handsFree, setHandsFree] = useState(false);
  // a computer's microphones, and the one in use ("" is the computer's own)
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [micId, setMicId] = useState("");
  const levelRef = useRef<HTMLMeterElement | null>(null);
  const [voiceNote, setVoiceNote] = useState<MessageKey | null>(null);
  const busyRef = useRef(false);
  /** the reply now being written is one that is being read aloud */
  const aloudTurn = useRef(false);
  /** they interrupted: say no more of the reply now being written */
  const cutOff = useRef(false);
  const pendingHeard = useRef<string | null>(null);
  /** said while he was still answering: sent as soon as he is done */
  const queued = useRef<string | null>(null);
  const pushBuffer = useRef<string[]>([]);
  const lastFiller = useRef(-1);
  const quiet = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadDevotionals = useCallback(() => {
    api<{ devotionals: DevotionalCard[] }>("/api/barnabas/devotionals")
      .then((r) => setDevotionals(r.devotionals))
      .catch(() => setDevotionals([]));
    api<{ sermons: SermonCard[] }>("/api/barnabas/sermons")
      .then((r) => setSermons(r.sermons))
      .catch(() => setSermons([]));
  }, []);

  const hush = useCallback(() => {
    audio.current?.pause();
    audio.current = null;
    setSpeaking(null);
  }, []);
  useEffect(() => hush, [hush]);

  /**
   * Hear a reply in his voice, or stop hearing it. `nth` is the reply's place
   * in the conversation as the server keeps it. The audio element is made and
   * started inside the tap itself, which is the only way a phone will play it.
   */
  const speak = (i: number, nth: number) => {
    if (speaking === i) return hush();
    hush();
    const el = new Audio(`/api/barnabas/voice?c=${encodeURIComponent(talk)}&turn=${nth}`);
    audio.current = el;
    setSpeaking(i);
    const done = () => audio.current === el && hush();
    el.addEventListener("ended", done);
    el.addEventListener("error", () => {
      if (audio.current !== el) return;
      hush();
      window.alert(t("barnabas.voiceFailed"));
    });
    void el.play().catch(done);
  };

  useEffect(() => {
    let live = true;
    api<BarnabasStatus>("/api/barnabas")
      .then((s) => {
        if (!live) return;
        setStatus(s);
        // without him there is nobody to talk to: open on what there is to read
        if (!s.on && s.library) setView("devotionals");
        setTurns(s.turns ?? []);
        setTalk(s.talk ?? "");
        if (s.on || s.library) loadDevotionals();
      })
      .catch(() => {
        if (!live) return;
        // not being able to ask is not being told no
        setUnreached(true);
      });
    return () => {
      live = false;
    };
  }, [loadDevotionals, asks]);

  // out of reach when the page opened: ask again when the signal is back
  useEffect(() => {
    if (!unreached) return;
    const again = () => {
      setUnreached(false);
      setAsks((n) => n + 1);
    };
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [unreached]);

  // keep the newest words in view while he is speaking
  useEffect(() => {
    if (!away && turns.length > 0) endRef.current?.scrollIntoView({ block: "end" });
  }, [turns, away]);

  // Back on his own page: what it was opened about, and anything that was
  // built, shared or removed while they were elsewhere.
  useEffect(() => {
    if (away) return;
    setDocked(false);
    setAbout((had) => {
      if (asked && asked !== had) aboutSent.current = false;
      return asked;
    });
    if (asked) setView("talk");
  }, [away, asked]);
  const seen = useRef(false);
  useEffect(() => {
    if (away || !status) return;
    // the first showing has just loaded them
    if (seen.current && (status.on || status.library)) {
      loadDevotionals();
      // He lives above the pages now, so coming back from Settings is not a
      // fresh start: take what may have been changed there (his voice, the
      // thinking lines, whether he can be spoken to) and leave the
      // conversation on the screen as it is.
      if (status.on) {
        api<BarnabasStatus>("/api/barnabas")
          .then((s) =>
            setStatus((prev) =>
              prev && s.on
                ? { ...prev, voice: s.voice, listen: s.listen, fillers: s.fillers, voiceTag: s.voiceTag }
                : prev
            )
          )
          .catch(() => {});
      }
    }
    seen.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [away, !!status, loadDevotionals]);

  /**
   * Go where he was asked to take them. The Word, when it is already on the
   * screen, is told the passage; anything else is a change of page. Either
   * way he stays, in the dock, and goes on listening.
   */
  const goTo = (href: string) => {
    if (!href.startsWith("/") || href.startsWith("//")) return;
    setDocked(true);
    // The Word, at a passage, in a translation, or both
    const word = /^\/\?(?:b=(\d+)&c=(\d+)(?:&v=(\d+))?)?(?:&?t=([a-z0-9]+))?$/.exec(href);
    if (word && (word[1] || word[4])) {
      const t = word[4];
      if (window.location.pathname === "/") {
        window.dispatchEvent(
          new CustomEvent(OPEN_PASSAGE, {
            detail: {
              b: word[1] ? Number(word[1]) : undefined,
              c: word[2] ? Number(word[2]) : undefined,
              v: word[3] ? Number(word[3]) : undefined,
              t,
            },
          })
        );
        return;
      }
      // The Word is not on the screen: it takes the translation as it opens
      if (t) {
        try {
          window.sessionStorage.setItem(WANTED_TRANSLATION, t);
        } catch {
          // it opens in the translation they had
        }
      }
      router.push(word[1] ? `/?b=${word[1]}&c=${word[2]}${word[3] ? `&v=${word[3]}` : ""}` : "/");
      return;
    }
    router.push(href);
  };

  const cloud = status?.listen === "cloud";

  // What they can speak with: the listening service, or this device's own.
  useEffect(() => {
    setCanTalk(
      status?.listen === "cloud" || (status?.listen === "device" && deviceListeningAvailable())
    );
    setHandsFree(status?.listen === "cloud" && readLocal(HANDS_FREE) === "1");
  }, [status?.listen]);

  // One voice for his spoken replies: his own when it is set up, the
  // device's otherwise.
  useEffect(() => {
    if (!status?.listen) return;
    const opts = {
      lang,
      voiceTag: status.voiceTag,
      onStart: () => setAloud(true),
      onIdle: () => setAloud(false),
      onError: () => setVoiceNote("barnabas.voice.sentence"),
    };
    const made: Speaker | null = status.voice
      ? new CloudSpeaker(opts)
      : deviceVoiceAvailable()
        ? new DeviceSpeaker(opts)
        : null;
    speaker.current = made;
    // have the thinking sounds ready, so the first one plays at once
    if (status.fillers) made?.warmFillers?.(FILLER_COUNT[lang]);
    return () => {
      made?.stop();
      if (speaker.current === made) speaker.current = null;
    };
  }, [status?.listen, status?.voice, status?.fillers, status?.voiceTag, lang]);

  // Leaving Barnabas lets the microphone go.
  useEffect(
    () => () => {
      if (quiet.current) clearTimeout(quiet.current);
      listener.current?.close();
      listener.current = null;
      releaseMic();
    },
    []
  );

  /** Stop him mid-reply, and remember how far they heard. */
  const interrupt = () => {
    const sp = speaker.current;
    if ((busyRef.current && aloudTurn.current) || sp?.busy()) {
      cutOff.current = true;
      pendingHeard.current = sp?.lastHeard ?? "";
    }
    sp?.stop();
  };

  const stopListening = () => {
    if (quiet.current) clearTimeout(quiet.current);
    if (!listener.current) return;
    listener.current.close();
    listener.current = null;
    setMicOn(false);
    setInterim("");
    chime("off");
  };

  /** Hands-free: an open microphone nobody is speaking into is closed. */
  const stayAwake = () => {
    if (quiet.current) clearTimeout(quiet.current);
    quiet.current = setTimeout(() => {
      if (busyRef.current || speaker.current?.busy()) return stayAwake();
      stopListening();
    }, QUIET_MS);
  };

  const say = async (text: string, opts: SayOptions = {}) => {
    const { fresh = false, spoken = false } = opts;
    const said = text.trim();
    if (!said || busyRef.current || !status?.on) return;
    hush();
    // a typed turn is answered on the screen: whatever he was saying stops
    if (!spoken) interrupt();
    const heard = opts.heard ?? pendingHeard.current ?? undefined;
    pendingHeard.current = null;
    cutOff.current = false;
    aloudTurn.current = spoken;
    if (speaker.current) speaker.current.lastHeard = "";
    setVoiceNote(null);
    busyRef.current = true;
    setBusy(true);
    setDraft("");
    const before = fresh ? [] : turns;
    const at = before.length + 1;
    setTurns([
      ...before,
      { role: "user", text: said },
      { role: "assistant", text: "", state: "waiting" },
    ]);
    const update = (patch: Partial<Turn> | ((x: Turn) => Partial<Turn>)) =>
      setTurns((prev) =>
        prev.map((x, i) =>
          i === at ? { ...x, ...(typeof patch === "function" ? patch(x) : patch) } : x
        )
      );
    const failed = (note: MessageKey) => {
      // put their words back so nothing said is lost
      setTurns(before);
      setDraft(said);
      setStatus((s) => (s ? { ...s } : s));
      // a spoken turn is not answered with a dialog to tap away
      if (spoken) setVoiceNote(note);
      else window.alert(t(note));
    };
    // a short "Sure." in his voice if his first words are not back almost at once
    let gotText = false;
    const fillerTimer =
      spoken && status.fillers && speaker.current?.filler
        ? setTimeout(() => {
            if (gotText || cutOff.current) return;
            const count = FILLER_COUNT[lang];
            let i = Math.floor(Math.random() * count);
            if (i === lastFiller.current) i = (i + 1) % count;
            lastFiller.current = i;
            speaker.current?.filler?.(i);
          }, FILLER_DELAY_MS)
        : null;
    try {
      const res = await fetch("/api/barnabas", {
        method: "POST",
        headers: { "content-type": "application/json", "x-guest-id": guestId() },
        body: JSON.stringify({
          text: said,
          lang,
          fresh,
          tz: zone(),
          // only the first thing said after opening him from a devotional
          devotional: about && !aboutSent.current ? about : undefined,
          ...(spoken ? { spoken: true } : {}),
          ...(heard !== undefined ? { heard } : {}),
          // where they are, so "next chapter" has something to be next to
          at: { path: pathname, b: position?.bookNr, c: position?.chapter, t: position?.translation },
        }),
      });
      if (!res.ok || !res.body) {
        const detail = (await res.json().catch(() => ({}))) as {
          error?: string;
          resetsAt?: number;
        };
        if (detail.error === "day-limit") {
          setTurns(before);
          setDraft(said);
          setStatus((s) => (s ? { ...s, left: 0, resetsAt: detail.resetsAt } : s));
          return;
        }
        if (detail.error === "too-long") {
          setTurns(before);
          setDraft(said);
          setFull(true);
          return;
        }
        if (detail.error === "not-allowed") {
          setStatus({ on: false });
          return;
        }
        failed(REASONS[detail.error ?? ""] ?? "barnabas.failed");
        return;
      }
      aboutSent.current = true;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let pending = "";
      let ended = false;
      let saved = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        let cut: number;
        while ((cut = pending.indexOf("\n")) >= 0) {
          const line = pending.slice(0, cut).trim();
          pending = pending.slice(cut + 1);
          if (!line) continue;
          const msg = JSON.parse(line) as {
            t?: string;
            say?: string;
            sig?: string;
            tool?: string;
            label?: string;
            link?: { id: string; title: string };
            navigate?: string;
            changed?: string;
            end?: boolean;
            cut?: ShownTurn["cut"];
            talk?: string;
            left?: number;
            error?: string;
          };
          if (msg.t) {
            const piece = msg.t;
            gotText = true;
            update((x) => ({ text: x.text + piece, state: undefined, doing: undefined }));
          } else if (msg.say) {
            // a whole sentence of his, ready to be heard
            if (spoken && !cutOff.current) speaker.current?.speak({ text: msg.say, sig: msg.sig });
          } else if (msg.tool) {
            const doing =
              msg.tool === "read_scripture"
                ? t("barnabas.reading", { ref: msg.label ?? "" })
                : msg.tool === "save_devotional" || msg.tool === "update_devotional"
                  ? t("barnabas.saving")
                  : msg.tool === "save_sermon" || msg.tool === "update_sermon"
                    ? t("barnabas.saving")
                    : msg.tool === "my_journal"
                      ? t("barnabas.looking")
                      : msg.tool === "web_search" || msg.tool === "web_fetch"
                        ? t("barnabas.searching")
                        : msg.tool === "open_page"
                          ? t("barnabas.opening", { ref: msg.label ?? "" }).replace(/\s+…/, "…")
                          : msg.tool === "my_collections" || msg.tool === "my_wall"
                            ? t("barnabas.lookingVerses")
                            : msg.tool === "my_notes"
                              ? t("barnabas.lookingNotes")
                              : msg.tool === "my_reading"
                                ? t("barnabas.lookingReading")
                                : msg.tool === "create_collection" ||
                                    msg.tool === "add_to_collection" ||
                                    msg.tool === "remove_from_collection"
                                  ? t("barnabas.filing")
                                  : msg.tool === "write_note"
                                    ? t("barnabas.noting")
                                    : undefined;
            if (doing) update({ doing });
          } else if (msg.navigate) {
            goTo(msg.navigate);
          } else if (msg.changed) {
            window.dispatchEvent(new CustomEvent(JOURNAL_CHANGED, { detail: msg.changed }));
          } else if (msg.link) {
            const link = msg.link;
            saved = true;
            update((x) => ({
              links: [...(x.links ?? []).filter((l) => l.id !== link.id), link],
            }));
          } else if (msg.end) {
            ended = true;
            const cut = msg.cut;
            update({ doing: undefined, state: undefined, ...(cut ? { cut } : {}) });
            // they may be listening rather than looking
            if (cut && spoken) setVoiceNote(CUT[cut]);
            if (msg.talk) setTalk(msg.talk);
            if (typeof msg.left === "number") {
              const left = msg.left;
              setStatus((s) => (s ? { ...s, left } : s));
            }
          } else if (msg.error) {
            ended = true;
            update((x) => ({
              doing: undefined,
              state: "failed",
              note: REASONS[msg.error ?? ""] ?? "barnabas.failed",
              text: x.text,
            }));
          }
        }
      }
      if (!ended) update({ doing: undefined, state: "failed", note: "barnabas.failed" });
      if (saved) loadDevotionals();
    } catch {
      update({ doing: undefined, state: "failed", note: "barnabas.failed" });
    } finally {
      if (fillerTimer) clearTimeout(fillerTimer);
      busyRef.current = false;
      setBusy(false);
    }
  };
  const sayRef = useRef(say);
  sayRef.current = say;

  /** Something they said aloud: sent now, or as soon as he has finished. */
  const sendSpoken = (text: string) => {
    if (busyRef.current) {
      queued.current = queued.current ? `${queued.current} ${text}` : text;
      return;
    }
    void sayRef.current(text, { spoken: true });
  };

  // what they said while he was still answering
  useEffect(() => {
    if (busy || !queued.current) return;
    const text = queued.current;
    queued.current = null;
    void sayRef.current(text, { spoken: true });
  }, [busy]);

  const showMics = async () => {
    setMics(await listMics());
    setMicId(savedMic().replace("~", ""));
  };

  const pickMic = (id: string) => {
    savedMic(id);
    setMicId(id);
    setVoiceNote(null);
    const live = !!listener.current;
    stopListening();
    releaseMic();
    if (live) void startListening(handsFree && cloud);
  };

  const startListening = async (continuous: boolean) => {
    setVoiceNote(null);
    hush();
    // both from inside the tap, which is the only time a phone allows sound
    speaker.current?.unlock();
    unlockChimes();
    pushBuffer.current = [];
    let fellBack = false;
    let mine: Listener | null = null;
    const live = () => continuous && !fellBack;
    const events: ListenerEvents = {
      onInterim: (words) => {
        setInterim(words);
        if (words) setVoiceNote((n) => (n === HEARING.silent ? null : n));
        if (!live()) return;
        stayAwake();
        // speaking over him interrupts him (two words, so a cough does not)
        if (
          words.split(/\s+/).filter(Boolean).length >= 2 &&
          (speaker.current?.busy() || (busyRef.current && aloudTurn.current)) &&
          !cutOff.current
        ) {
          interrupt();
        }
      },
      onUtterance: (words) => {
        if (!live()) {
          pushBuffer.current.push(words);
          return;
        }
        stayAwake();
        if (speaker.current?.busy() || busyRef.current) interrupt();
        sendSpoken(words);
      },
      onError: (reason) => setVoiceNote(HEARING[reason]),
      onLevel: (level) => {
        if (levelRef.current) levelRef.current.value = level;
      },
      onMic: () => {
        setVoiceNote((n) => (n === HEARING.silent ? null : n));
        void showMics();
      },
      onClose: () => {
        if (listener.current !== mine) return;
        listener.current = null;
        setMicOn(false);
        setInterim("");
        chime("off");
        const words = pushBuffer.current.join(" ").trim();
        pushBuffer.current = [];
        if (words) sendSpoken(words);
      },
    };
    mine = cloud ? new CloudListener(lang, events) : new DeviceListener(lang, events);
    listener.current = mine;
    setMicOn(true);
    try {
      await mine.start();
      if (listener.current !== mine) return;
      chime("on");
      if (live()) stayAwake();
    } catch (err) {
      const stillMine = listener.current === mine;
      mine.close();
      if (!stillMine) return;
      const reason = err instanceof ListenFailure ? err.reason : "unavailable";
      // the listening service is out of reach: this device's own, a tap a turn
      const noMic = reason === "blocked" || reason === "missing" || reason === "busy";
      if (cloud && !noMic && deviceListeningAvailable()) {
        fellBack = true;
        mine = new DeviceListener(lang, events);
        listener.current = mine;
        try {
          await mine.start();
          chime("on");
          if (continuous) setVoiceNote("barnabas.voice.fellBack");
          return;
        } catch {
          // fall through
        }
      }
      listener.current = null;
      setMicOn(false);
      setVoiceNote(HEARING[reason]);
    }
  };

  const onMic = () => {
    if (handsFree && cloud) {
      if (listener.current) {
        interrupt();
        stopListening();
      } else {
        void startListening(true);
      }
      return;
    }
    // one tap to speak, one when done
    if (listener.current) {
      listener.current.finish();
      return;
    }
    if (speaker.current?.busy() || busyRef.current) interrupt();
    void startListening(false);
  };

  const setFree = (on: boolean) => {
    stopListening();
    setHandsFree(on);
    writeLocal(HANDS_FREE, on ? "1" : "0");
  };

  const startOver = async () => {
    if (busy) return;
    if (turns.length > 0 && !window.confirm(t("barnabas.freshConfirm"))) return;
    hush();
    speaker.current?.stop();
    stopListening();
    pendingHeard.current = null;
    queued.current = null;
    await api("/api/barnabas?what=talk", { method: "DELETE" }).catch(() => {});
    setTurns([]);
    setTalk("");
    setFull(false);
    aboutSent.current = false;
    if (about) router.replace("/menu/journal/barnabas");
  };

  const forget = async () => {
    if (!window.confirm(t("barnabas.forgetConfirm"))) return;
    await api("/api/barnabas?what=memory", { method: "DELETE" }).catch(() => {});
    setStatus((s) => (s ? { ...s, memory: "" } : s));
  };

  const back = (
    <Link href="/menu/journal" className="passage-link back-link">
      ← {t("journal.title")}
    </Link>
  );

  if (!status) {
    return (
      <div className="bn">
        {back}
        {unreached ? (
          <>
            <h1 className="page-title">{t("barnabas.name")}</h1>
            <div className="glass card jr-empty">
              <p>{t("barnabas.unreached")}</p>
            </div>
          </>
        ) : (
          <p className="cal-hint">{t("common.loading")}</p>
        )}
      </div>
    );
  }
  if (!status.on && !status.library) {
    return (
      <div className="bn">
        {back}
        <h1 className="page-title">{t("barnabas.name")}</h1>
        <div className="glass card jr-empty">
          <p>{t("barnabas.notYours")}</p>
        </div>
      </div>
    );
  }

  // ---- the dock: him, on every other screen ----
  const showDock = away && !!status.on && (micOn || busy || aloud || docked);
  const lastTurn = turns[turns.length - 1];
  const tail = (words: string) => (words.length > 90 ? `…${words.slice(-90)}` : words);
  const dockLine = voiceNote
    ? t(voiceNote)
    : interim
      ? interim
      : (busy || aloud) && lastTurn?.role === "assistant" && (lastTurn.doing || lastTurn.text)
        ? tail(lastTurn.doing || lastTurn.text.replace(/\s+/g, " "))
        : busy
          ? t("barnabas.dockThinking")
          : micOn
            ? t("barnabas.dockListening")
            : t(canTalk ? "barnabas.dockIdle" : "barnabas.name");
  const closeDock = () => {
    interrupt();
    hush();
    stopListening();
    setDocked(false);
  };
  const dock = showDock
    ? createPortal(
        <div className="glass bn-dock" role="region" aria-label={t("barnabas.name")}>
          <button
            type="button"
            className="bn-dock-open"
            title={t("barnabas.dockOpen")}
            onClick={() => router.push("/menu/journal/barnabas")}
          >
            <Icon name="dove" />
            <span className="bn-dock-line" aria-live="polite">
              {dockLine}
            </span>
          </button>
          {canTalk && (
            <button
              type="button"
              className={`bn-mic${micOn ? " on" : ""}`}
              aria-pressed={micOn}
              aria-label={t(
                micOn
                  ? handsFree && cloud
                    ? "barnabas.micStop"
                    : "barnabas.micDone"
                  : "barnabas.mic"
              )}
              onClick={onMic}
            >
              <Icon name="mic" />
            </button>
          )}
          <button
            type="button"
            className="bn-dock-close"
            aria-label={t("barnabas.dockClose")}
            title={t("barnabas.dockClose")}
            onClick={closeDock}
          >
            <Icon name="close" />
          </button>
        </div>,
        document.body
      )
    : null;

  // Folded, a conversation is its last exchange: what they last said and his
  // answer to it. Everything before stays where it is, a tap away.
  const lastAsked = turns.map((x) => x.role).lastIndexOf("user");
  const canFold = lastAsked > 0;
  const hideBefore = folded && canFold ? lastAsked : 0;

  const out = typeof status.left === "number" && status.left <= 0;
  const resetTime = status.resetsAt
    ? new Date(status.resetsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    : "";
  const memory = (status.memory ?? "").split("\n").filter(Boolean);
  // where each reply sits in the conversation the server keeps: a turn that
  // failed is on this screen but was never kept
  const kept: number[] = [];
  let n = 0;
  turns.forEach((turn, i) => {
    const lost =
      turn.state === "failed" || (turn.role === "user" && turns[i + 1]?.state === "failed");
    kept.push(lost ? -1 : n++);
  });

  return (
    <div className="bn">
      {dock}
      {back}
      <h1 className="page-title">{t("barnabas.name")}</h1>
      <p className="subtitle">{t(status.on ? "barnabas.subtitle" : "barnabas.subtitleLibrary")}</p>

      <div className="lang-toggle discover-tabs jr-tabs" role="group">
        <button
          type="button"
          className={view === "talk" ? "active" : ""}
          aria-pressed={view === "talk"}
          onClick={() => setView("talk")}
        >
          <Icon name="dove" />
          <span className="jr-tab-label">{t("barnabas.talk")}</span>
        </button>
        <button
          type="button"
          className={view === "devotionals" ? "active" : ""}
          aria-pressed={view === "devotionals"}
          onClick={() => setView("devotionals")}
        >
          <Icon name="candle" />
          <span className="jr-tab-label">
            {t("barnabas.devotionals")}
            <span className="jr-count">{devotionals?.length ?? status.devotionals ?? 0}</span>
          </span>
        </button>
        <button
          type="button"
          className={view === "sermons" ? "active" : ""}
          aria-pressed={view === "sermons"}
          onClick={() => setView("sermons")}
        >
          <Icon name="scroll" />
          <span className="jr-tab-label">
            {t("barnabas.sermons")}
            <span className="jr-count">{sermons?.length ?? status.sermons ?? 0}</span>
          </span>
        </button>
      </div>

      {view === "talk" && !status.on && (
        <div className="glass card jr-empty">
          <p>{t("barnabas.aiOff")}</p>
        </div>
      )}

      {view === "talk" && status.on && (
        <div className="glass card bn-talk">
          {turns.length === 0 ? (
            <div className="bn-hello">
              <p>{t(about ? "barnabas.helloAbout" : "barnabas.hello")}</p>
              {!about && status.ready !== false && !out && (
                <div className="ask-starters">
                  {STARTERS.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className="chip"
                      disabled={busy}
                      onClick={() => void say(t(k))}
                    >
                      {t(k)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="bn-thread">
              {hideBefore > 0 && (
                <button type="button" className="passage-link bn-fold" onClick={() => fold(false)}>
                  ↑ {t("barnabas.unfold", { n: String(hideBefore) })}
                </button>
              )}
              {turns.map((turn, i) =>
                i < hideBefore ? null : turn.role === "user" ? (
                  <div key={i} className="ask-q">
                    {turn.text}
                  </div>
                ) : (
                  <div key={i} className="bn-a">
                    {turn.text && <div className="ask-a">{turn.text}</div>}
                    {(turn.state === "waiting" || turn.doing) && (
                      <div className="ask-a ask-wait">
                        {turn.doing ?? t("barnabas.thinking")}
                      </div>
                    )}
                    {turn.state === "failed" && (
                      <p className="cal-hint">{t(turn.note ?? "barnabas.failed")}</p>
                    )}
                    {turn.cut && !turn.state && <p className="cal-hint">{t(CUT[turn.cut])}</p>}
                    {status.voice &&
                      talk &&
                      turn.text &&
                      !turn.state &&
                      !turn.doing &&
                      kept[i] >= 0 &&
                      !(busy && i === turns.length - 1) &&
                      !(aloud && i === turns.length - 1) && (
                        <button
                          type="button"
                          className={`bn-speak${speaking === i ? " on" : ""}`}
                          aria-pressed={speaking === i}
                          onClick={() => speak(i, kept[i])}
                        >
                          <Icon name={speaking === i ? "pause" : "play"} />{" "}
                          {t(speaking === i ? "barnabas.stop" : "barnabas.listen")}
                        </button>
                      )}
                    {turn.links?.map((link) => (
                      <Link
                        key={link.id}
                        href={`/menu/journal/barnabas/${link.id}`}
                        className="btn btn-primary btn-sm bn-open"
                      >
                        <Icon name={link.id.startsWith("ser-") ? "scroll" : "candle"} />{" "}
                        {t("barnabas.open", { title: link.title })}
                      </Link>
                    ))}
                  </div>
                )
              )}
            </div>
          )}

          <div className="ask-box">
            {status.ready === false ? (
              <p className="cal-hint">{t("barnabas.notReady")}</p>
            ) : out ? (
              <p className="cal-hint">
                {t(status.shared ? "barnabas.dayLimitShared" : "barnabas.dayLimit", {
                  n: String(status.perDay ?? ""),
                  time: resetTime,
                })}
              </p>
            ) : full ? (
              <div className="ask-full">
                <p className="cal-hint">{t("barnabas.full")}</p>
                <button type="button" className="btn btn-sm" onClick={() => void startOver()}>
                  {t("barnabas.fresh")}
                </button>
              </div>
            ) : (
              <>
              {(micOn || aloud || interim || voiceNote) && (
                <div className="bn-live" aria-live="polite">
                  {aloud ? (
                    <p className="bn-live-line">
                      <span className="bn-live-dot speaking" aria-hidden />
                      {t(micOn && handsFree ? "barnabas.speakingFree" : "barnabas.speakingNow")}
                      <button type="button" className="passage-link bn-hush" onClick={interrupt}>
                        {t("barnabas.stop")}
                      </button>
                    </p>
                  ) : micOn ? (
                    <p className="bn-live-line">
                      <span className="bn-live-dot" aria-hidden />
                      {t(handsFree && cloud ? "barnabas.listeningFree" : "barnabas.listening")}
                    </p>
                  ) : null}
                  {interim && <p className="bn-heard">{interim}</p>}
                  {voiceNote && <p className="cal-hint bn-voice-note">{t(voiceNote)}</p>}
                </div>
              )}
              <form
                className="ask-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  void say(draft);
                }}
              >
                <textarea
                  className="ask-input"
                  value={draft}
                  rows={1}
                  maxLength={4000}
                  enterKeyHint="send"
                  placeholder={t("barnabas.placeholder")}
                  aria-label={t("barnabas.placeholder")}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void say(draft);
                    }
                  }}
                />
                {canTalk && (
                  <button
                    type="button"
                    className={`bn-mic${micOn ? " on" : ""}`}
                    aria-pressed={micOn}
                    aria-label={t(
                      micOn
                        ? handsFree && cloud
                          ? "barnabas.micStop"
                          : "barnabas.micDone"
                        : "barnabas.mic"
                    )}
                    title={t(micOn ? "barnabas.micStop" : "barnabas.mic")}
                    onClick={onMic}
                  >
                    <Icon name="mic" />
                  </button>
                )}
                <button
                  type="submit"
                  className="ask-send"
                  disabled={busy || !draft.trim()}
                  aria-label={t("ask.send")}
                  title={t("ask.send")}
                >
                  <Icon name="send" />
                </button>
              </form>
              {canTalk && cloud && (
                <label className="set-switch bn-hands">
                  <span>
                    {t("barnabas.handsFree")}
                    <small>{t("barnabas.handsFreeHint")}</small>
                  </span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={handsFree}
                    onChange={(e) => setFree(e.target.checked)}
                  />
                </label>
              )}
              {canTalk && cloud && mics.length > 1 && (
                <label className="bn-mics">
                  {t("barnabas.microphone")}
                  <select value={mics.some((m) => m.deviceId === micId) ? micId : ""} onChange={(e) => pickMic(e.target.value)}>
                    <option value="">{t("barnabas.micAuto")}</option>
                    {mics.map((m) => (
                      <option key={m.deviceId} value={m.deviceId}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  {micOn && <meter ref={levelRef} max={0.2} aria-label={t("barnabas.micLevel")} />}
                </label>
              )}
              </>
            )}
            <p className="ask-hint">
              {t("barnabas.credit")}
              {typeof status.left === "number" && status.left > 0 && (
                <> · {t("barnabas.left", { n: String(status.left) })}</>
              )}
            </p>
            {canFold && (
              <button
                type="button"
                className="passage-link bn-fresh bn-fold-foot"
                aria-pressed={folded}
                onClick={() => fold(!folded)}
              >
                {t(folded ? "barnabas.unfoldAll" : "barnabas.fold")}
              </button>
            )}
            {turns.length > 0 && !full && (
              <button
                type="button"
                className="passage-link bn-fresh"
                disabled={busy}
                onClick={() => void startOver()}
              >
                {t("barnabas.fresh")}
              </button>
            )}
          </div>
          {/* the end of the conversation, box and all, kept clear of the bar
              at the foot of the screen */}
          <div ref={endRef} className="bn-end" />
        </div>
      )}

      {view === "devotionals" && (
        <>
          {devotionals === null ? (
            <p className="cal-hint">{t("common.loading")}</p>
          ) : devotionals.length === 0 ? (
            <div className="glass card jr-empty">
              <p>{t(status.on ? "barnabas.none" : "barnabas.noneLibrary")}</p>
              {status.on && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setView("talk")}
                >
                  {t("barnabas.talkTo")}
                </button>
              )}
            </div>
          ) : (
            <div className="jr-list">
              {devotionals.map((d) => (
                <PieceCard key={d.id} id={d.id} title={d.title} canShare={status.on}>
                  <strong>{d.title}</strong>
                  {d.summary && <span className="bn-dev-sum">{d.summary}</span>}
                  <small>
                    {d.example && <span className="bn-example">{t("barnabas.example")}</span>}
                    {d.sharedBy && (
                      <span className="bn-example">
                        {t("barnabas.sharedBy", { name: d.sharedBy })}
                      </span>
                    )}
                    {t(d.days === 1 ? "barnabas.dayCount" : "barnabas.daysCount", {
                      n: String(d.days),
                    })}
                  </small>
                </PieceCard>
              ))}
            </div>
          )}

        </>
      )}

      {view === "sermons" &&
        (sermons === null ? (
          <p className="cal-hint">{t("common.loading")}</p>
        ) : sermons.length === 0 ? (
          <div className="glass card jr-empty">
            <p>{t(status.on ? "barnabas.noSermons" : "barnabas.noSermonsLibrary")}</p>
            {status.on && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setView("talk")}
              >
                {t("barnabas.talkTo")}
              </button>
            )}
          </div>
        ) : (
          <div className="jr-list">
            {sermons.map((s) => (
              <PieceCard key={s.id} id={s.id} title={s.title} canShare={status.on}>
                <strong>{s.title}</strong>
                {s.bigIdea && <span className="bn-dev-sum">{s.bigIdea}</span>}
                <small>
                  {s.example && <span className="bn-example">{t("barnabas.example")}</span>}
                  {s.sharedBy && (
                    <span className="bn-example">
                      {t("barnabas.sharedBy", { name: s.sharedBy })}
                    </span>
                  )}
                  <span className={`bn-status bn-status-${s.status}`}>
                    {t(`barnabas.status.${s.status}`)}
                  </span>
                  {s.passages.length > 0 && (
                    <>
                      {" · "}
                      {s.passages.map((p, i) => (
                        <Fragment key={i}>
                          {i > 0 && "; "}
                          <span className="bn-ref">{refLabel(p, lang)}</span>
                        </Fragment>
                      ))}
                    </>
                  )}
                </small>
              </PieceCard>
            ))}
          </div>
        ))}

      {view !== "talk" && status.on && (
        <>
          <details className="glass card bn-memory">
            <summary>{t("barnabas.memoryTitle")}</summary>
            {memory.length === 0 ? (
              <p className="cal-hint">{t("barnabas.memoryNone")}</p>
            ) : (
              <>
                <ul>
                  {memory.map((line, i) => (
                    <li key={i}>{line.replace(/^-\s*/, "")}</li>
                  ))}
                </ul>
                <button type="button" className="rsvp-btn danger" onClick={() => void forget()}>
                  <Icon name="trash" /> {t("barnabas.forget")}
                </button>
              </>
            )}
            <p className="cal-hint">{t("barnabas.memoryHint")}</p>
          </details>
        </>
      )}
    </div>
  );
}
