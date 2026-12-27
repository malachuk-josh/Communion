"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { api, guestId } from "@/lib/client";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { getBook } from "@/lib/bible";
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

const REASONS: Record<string, MessageKey> = {
  busy: "barnabas.busy",
  "not-ready": "barnabas.notReady",
  declined: "barnabas.declined",
  "too-long": "barnabas.full",
};

/**
 * Barnabas: a conversation that builds devotionals, and the devotionals it
 * has built.
 */
export default function Barnabas() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const about = useSearchParams().get("d") ?? "";
  const [status, setStatus] = useState<BarnabasStatus | null>(null);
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
        setTurns(s.turns ?? []);
        setTalk(s.talk ?? "");
        if (s.on) loadDevotionals();
      })
      .catch(() => live && setStatus({ on: false }));
    return () => {
      live = false;
    };
  }, [loadDevotionals]);

  // keep the newest words in view while he is speaking
  useEffect(() => {
    if (turns.length > 0) endRef.current?.scrollIntoView({ block: "end" });
  }, [turns]);

  const say = async (text: string, fresh = false) => {
    const said = text.trim();
    if (!said || busy || !status?.on) return;
    hush();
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
      // put their words back so nothing typed is lost
      setTurns(before);
      setDraft(said);
      setStatus((s) => (s ? { ...s } : s));
      window.alert(t(note));
    };
    try {
      const res = await fetch("/api/barnabas", {
        method: "POST",
        headers: { "content-type": "application/json", "x-guest-id": guestId() },
        body: JSON.stringify({
          text: said,
          lang,
          fresh,
          // only the first thing said after opening him from a devotional
          devotional: about && !aboutSent.current ? about : undefined,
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
            tool?: string;
            label?: string;
            link?: { id: string; title: string };
            end?: boolean;
            talk?: string;
            left?: number;
            error?: string;
          };
          if (msg.t) {
            const piece = msg.t;
            update((x) => ({ text: x.text + piece, state: undefined, doing: undefined }));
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
                        : undefined;
            if (doing) update({ doing });
          } else if (msg.link) {
            const link = msg.link;
            saved = true;
            update((x) => ({
              links: [...(x.links ?? []).filter((l) => l.id !== link.id), link],
            }));
          } else if (msg.end) {
            ended = true;
            update({ doing: undefined, state: undefined });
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
      setBusy(false);
    }
  };

  const startOver = async () => {
    if (busy) return;
    if (turns.length > 0 && !window.confirm(t("barnabas.freshConfirm"))) return;
    hush();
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
      <div>
        {back}
        <p className="cal-hint">{t("common.loading")}</p>
      </div>
    );
  }
  if (!status.on) {
    return (
      <div>
        {back}
        <h1 className="page-title">{t("barnabas.name")}</h1>
        <div className="glass card jr-empty">
          <p>{t("barnabas.notYours")}</p>
        </div>
      </div>
    );
  }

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
      {back}
      <h1 className="page-title">{t("barnabas.name")}</h1>
      <p className="subtitle">{t("barnabas.subtitle")}</p>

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

      {view === "talk" && (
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
              {turns.map((turn, i) =>
                turn.role === "user" ? (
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
                    {status.voice &&
                      talk &&
                      turn.text &&
                      !turn.state &&
                      !turn.doing &&
                      kept[i] >= 0 &&
                      !(busy && i === turns.length - 1) && (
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
                {t("barnabas.dayLimit", { n: String(status.perDay ?? ""), time: resetTime })}
              </p>
            ) : full ? (
              <div className="ask-full">
                <p className="cal-hint">{t("barnabas.full")}</p>
                <button type="button" className="btn btn-sm" onClick={() => void startOver()}>
                  {t("barnabas.fresh")}
                </button>
              </div>
            ) : (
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
            )}
            <p className="ask-hint">
              {t("barnabas.credit")}
              {typeof status.left === "number" && status.left > 0 && (
                <> · {t("barnabas.left", { n: String(status.left) })}</>
              )}
            </p>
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
              <p>{t("barnabas.none")}</p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setView("talk")}
              >
                {t("barnabas.talkTo")}
              </button>
            </div>
          ) : (
            <div className="jr-list">
              {devotionals.map((d) => (
                <Link
                  key={d.id}
                  href={`/menu/journal/barnabas/${d.id}`}
                  className="glass card bn-dev"
                >
                  <strong>{d.title}</strong>
                  {d.summary && <span className="bn-dev-sum">{d.summary}</span>}
                  <small>
                    {t(d.days === 1 ? "barnabas.dayCount" : "barnabas.daysCount", {
                      n: String(d.days),
                    })}
                  </small>
                </Link>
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
            <p>{t("barnabas.noSermons")}</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setView("talk")}
            >
              {t("barnabas.talkTo")}
            </button>
          </div>
        ) : (
          <div className="jr-list">
            {sermons.map((s) => (
              <Link key={s.id} href={`/menu/journal/barnabas/${s.id}`} className="glass card bn-dev">
                <strong>{s.title}</strong>
                {s.bigIdea && <span className="bn-dev-sum">{s.bigIdea}</span>}
                <small>
                  <span className={`bn-status bn-status-${s.status}`}>
                    {t(`barnabas.status.${s.status}`)}
                  </span>
                  {s.passages.length > 0 && (
                    <> · {s.passages.map((p) => refLabel(p, lang)).join("; ")}</>
                  )}
                </small>
              </Link>
            ))}
          </div>
        ))}

      {view !== "talk" && (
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
