"use client";

// Speaking with Barnabas, in the browser: his voice played sentence by
// sentence as a reply is written, and the microphone turned into words.
// Brought over from the Barnabas app, where both were tuned on real phones;
// the reasons for the odd parts are kept beside them.

import { guestId } from "@/lib/client";
import { DEFAULT_PAUSE_MS, clampPause } from "@/lib/barnabasChoices";

/** Which set of thinking lines this is (lib/barnabasVoice FILLERS). */
const FILLER_VERSION = 3;

/* ======================= Speaking ======================= */

/** A sentence of his reply, with the signature that lets it be spoken. */
export interface Sentence {
  text: string;
  sig?: string;
}

export interface SpeakerOptions {
  lang: "en" | "es";
  /** the voice in use, as the status names it: one voice's kept clips are not another's */
  voiceTag?: string;
  /** the first sound of a reply has begun */
  onStart: () => void;
  /** nothing is playing and nothing is waiting */
  onIdle: () => void;
  /** a sentence could not be spoken; the words are still on the screen */
  onError: () => void;
}

export interface Speaker {
  speak(sentence: Sentence): void;
  stop(): void;
  busy(): boolean;
  /** The last sentence they actually began to hear, for when they interrupt. */
  lastHeard: string;
  /** Call from a tap, before anything else, so a phone allows the sound. */
  unlock(): void;
  /** A short word while the reply is being written ("Sure.", "Ok, got it."). */
  filler?(index: number): void;
  warmFillers?(count: number): void;
}

type AudioCtor = typeof AudioContext;
const audioContextCtor = (): AudioCtor | undefined =>
  typeof window === "undefined"
    ? undefined
    : (window.AudioContext ??
      (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext);

/** A tenth of a second of silence, played on the first tap to unlock sound on phones. */
function silentWav(): string {
  const samples = 4410;
  const buf = new ArrayBuffer(44 + samples * 2);
  const v = new DataView(buf);
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + samples * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 44100, true);
  v.setUint32(28, 88200, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, samples * 2, true);
  let bin = "";
  new Uint8Array(buf).forEach((b) => (bin += String.fromCharCode(b)));
  return `data:audio/wav;base64,${btoa(bin)}`;
}

interface Queued {
  text: string;
  sig?: string;
  data: Promise<ArrayBuffer | null> | null;
  abort: AbortController;
  filler?: boolean;
}

/**
 * His own voice, fetched a sentence at a time and played in order.
 *
 * Sentences play through one AudioContext that stays open for the whole
 * reply, each with a short fade in and out. Swapping an <audio> element's
 * source between sentences clicked at every edge, and on phones with the
 * microphone open the audio route re-engaged between clips, which sounded
 * like a burst of static.
 */
export class CloudSpeaker implements Speaker {
  private audio: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private current: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private queue: Queued[] = [];
  private playing = false;
  private generation = 0;
  private fillerCache = new Map<string, Promise<ArrayBuffer | null>>();
  lastHeard = "";

  constructor(private readonly opts: SpeakerOptions) {}

  private useWebAudio() {
    return !!audioContextCtor();
  }

  private context(): AudioContext {
    if (!this.ctx || this.ctx.state === "closed") {
      const Ctor = audioContextCtor()!;
      this.ctx = new Ctor({ latencyHint: "playback" });
    }
    return this.ctx;
  }

  private el() {
    if (!this.audio) this.audio = new Audio();
    return this.audio;
  }

  unlock() {
    if (this.useWebAudio()) {
      // phones only let sound start from a tap: resume and play one silent sample
      const ctx = this.context();
      void ctx.resume().catch(() => {});
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
      src.connect(ctx.destination);
      src.start();
      return;
    }
    const a = this.el();
    a.src = silentWav();
    a.play().catch(() => {});
  }

  private fillerClip(index: number): Promise<ArrayBuffer | null> {
    const key = `${this.opts.lang}:${index}`;
    let clip = this.fillerCache.get(key);
    if (!clip) {
      // v: the set of lines; a new set must not be answered from the browser's
      // copy of the old one, which is kept for a week
      clip = fetch(
        `/api/barnabas/filler/${index}?lang=${this.opts.lang}&v=${FILLER_VERSION}&k=${this.opts.voiceTag ?? ""}`,
        { headers: { "x-guest-id": guestId() } }
      ).then(
        (r) => (r.ok ? r.arrayBuffer() : null),
        () => null
      );
      this.fillerCache.set(key, clip);
    }
    return clip;
  }

  filler(index: number) {
    // a copy for each play: decoding empties the buffer it is given
    const data = this.fillerClip(index).then((b) => (b ? b.slice(0) : null));
    this.queue.unshift({ text: "", data, abort: new AbortController(), filler: true });
    if (!this.playing) void this.next(this.generation);
  }

  /** Fetch the sounds ahead of time, one after another (the voice service takes few at once). */
  warmFillers(count: number) {
    let chain: Promise<unknown> = Promise.resolve();
    for (let i = 0; i < count; i++) {
      if (this.fillerCache.has(`${this.opts.lang}:${i}`)) continue;
      const index = i;
      chain = chain.then(() => this.fillerClip(index));
    }
  }

  speak(sentence: Sentence) {
    if (!sentence.text.trim() || !sentence.sig) return;
    this.queue.push({ text: sentence.text, sig: sentence.sig, data: null, abort: new AbortController() });
    this.prefetch();
    if (!this.playing) void this.next(this.generation);
  }

  /** Only the next couple of sentences are fetched ahead. */
  private prefetch() {
    for (const item of this.queue.slice(0, 2)) {
      if (item.data) continue;
      item.data = this.fetchAudio(item, 0);
    }
  }

  private async fetchAudio(item: Queued, attempt: number): Promise<ArrayBuffer | null> {
    try {
      const r = await fetch("/api/barnabas/say", {
        method: "POST",
        headers: { "content-type": "application/json", "x-guest-id": guestId() },
        body: JSON.stringify({ text: item.text, sig: item.sig, lang: this.opts.lang }),
        signal: item.abort.signal,
      });
      if (r.status === 429 && attempt < 2) {
        const detail = (await r.json().catch(() => ({}))) as { error?: string };
        if (detail.error === "day-limit") return null;
        await new Promise((res) => setTimeout(res, 400 * (attempt + 1)));
        return this.fetchAudio(item, attempt + 1);
      }
      // 204: a sentence with nothing in it to say
      if (r.status === 204) return new ArrayBuffer(0);
      return r.ok ? await r.arrayBuffer() : null;
    } catch {
      return null;
    }
  }

  private async next(gen: number) {
    const item = this.queue.shift();
    if (!item) {
      this.playing = false;
      this.current = null;
      this.opts.onIdle();
      return;
    }
    this.playing = true;
    this.prefetch();
    const data = await (item.data ?? (item.data = this.fetchAudio(item, 0)));
    if (gen !== this.generation) return;
    if (!data || data.byteLength === 0) {
      if (!data && !item.filler) this.opts.onError();
      void this.next(gen);
      return;
    }
    const done = () => {
      if (gen === this.generation) void this.next(gen);
    };
    const heard = item.filler ? null : item.text;
    if (this.useWebAudio()) {
      try {
        await this.playBuffer(data, gen, heard, done);
        return;
      } catch {
        // this browser could not decode it: the <audio> element for this one
      }
      if (gen !== this.generation) return;
    }
    this.playElement(data, heard, done, gen);
  }

  private async playBuffer(data: ArrayBuffer, gen: number, text: string | null, done: () => void) {
    const ctx = this.context();
    if (ctx.state === "suspended") await ctx.resume().catch(() => {});
    const buffer = await ctx.decodeAudioData(data.slice(0));
    if (gen !== this.generation) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    src.connect(gain).connect(ctx.destination);
    // a few milliseconds of fade at each edge: no click between clips
    const t = ctx.currentTime + 0.01;
    const end = t + buffer.duration;
    const fadeIn = Math.min(0.012, buffer.duration / 4);
    const fadeOut = Math.min(0.025, buffer.duration / 4);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + fadeIn);
    gain.gain.setValueAtTime(1, Math.max(t + fadeIn, end - fadeOut));
    gain.gain.linearRampToValueAtTime(0, end);
    src.onended = () => {
      if (this.current?.src === src) this.current = null;
      done();
    };
    this.current = { src, gain };
    // a filler ("Sure.") is not something they heard of the reply
    if (text !== null) this.lastHeard = text;
    this.opts.onStart();
    src.start(t);
  }

  private playElement(data: ArrayBuffer, text: string | null, done: () => void, gen: number) {
    const url = URL.createObjectURL(new Blob([data], { type: "audio/mpeg" }));
    const a = this.el();
    a.src = url;
    a.onended = a.onerror = () => {
      URL.revokeObjectURL(url);
      done();
    };
    if (text !== null) this.lastHeard = text;
    this.opts.onStart();
    a.play().catch(() => {
      if (gen === this.generation) done();
    });
  }

  stop() {
    this.generation++;
    for (const q of this.queue) q.abort.abort();
    this.queue = [];
    const was = this.playing;
    this.playing = false;
    if (this.current && this.ctx) {
      // fade out over a few milliseconds rather than cut mid-wave, which clicks
      const { src, gain } = this.current;
      const now = this.ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.03);
      src.onended = null;
      try {
        src.stop(now + 0.035);
      } catch {
        // already stopped
      }
      this.current = null;
    }
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute("src");
    }
    if (was) this.opts.onIdle();
  }

  busy() {
    return this.playing || this.queue.length > 0;
  }
}

/** The device's built-in voice: free and everywhere, and less like him. */
export class DeviceSpeaker implements Speaker {
  private pending = 0;
  lastHeard = "";

  constructor(private readonly opts: SpeakerOptions) {}

  unlock() {
    if (typeof speechSynthesis !== "undefined") speechSynthesis.getVoices();
  }

  speak(sentence: Sentence) {
    if (typeof speechSynthesis === "undefined") return;
    const text = sentence.text.replace(/\*\*|__|`/g, "").trim();
    if (!text) return;
    const u = new SpeechSynthesisUtterance(text);
    const tag = this.opts.lang === "es" ? "es-US" : "en-US";
    u.lang = tag;
    const voices = speechSynthesis
      .getVoices()
      .filter((v) => v.lang.toLowerCase().startsWith(this.opts.lang));
    const v =
      voices.find((x) => /natural|neural|premium|enhanced|samantha|google/i.test(x.name)) ??
      voices[0];
    if (v) u.voice = v;
    this.pending++;
    u.onstart = () => {
      this.lastHeard = sentence.text;
      this.opts.onStart();
    };
    u.onend = u.onerror = () => {
      this.pending = Math.max(0, this.pending - 1);
      if (this.pending === 0) this.opts.onIdle();
    };
    speechSynthesis.speak(u);
  }

  stop() {
    const was = this.pending > 0;
    this.pending = 0;
    if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    if (was) this.opts.onIdle();
  }

  busy() {
    return this.pending > 0;
  }
}

export function deviceVoiceAvailable() {
  return typeof window !== "undefined" && typeof window.speechSynthesis !== "undefined";
}

/* ======================= Chimes ======================= */

// Two soft notes that say the microphone just came on (rising) or went off
// (falling). Made with Web Audio, on one context that a tap unlocks.

let chimeCtx: AudioContext | null = null;

function chimeContext(): AudioContext | null {
  const Ctor = audioContextCtor();
  if (!Ctor) return null;
  if (!chimeCtx || chimeCtx.state === "closed") chimeCtx = new Ctor();
  return chimeCtx;
}

/** Call from a tap, before anything that waits, so phones allow the chimes. */
export function unlockChimes() {
  const c = chimeContext();
  if (c && c.state === "suspended") void c.resume().catch(() => {});
}

function note(c: AudioContext, freq: number, start: number, length: number, peak: number) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(peak, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain).connect(c.destination);
  osc.start(start);
  osc.stop(start + length + 0.02);
}

export function chime(kind: "on" | "off") {
  const c = chimeContext();
  if (!c) return;
  const play = () => {
    const t = c.currentTime + 0.01;
    const [first, second] = kind === "on" ? [659.25, 987.77] : [987.77, 659.25];
    note(c, first, t, 0.16, 0.16);
    note(c, second, t + 0.09, 0.22, 0.16);
  };
  if (c.state === "suspended") void c.resume().then(play, () => {});
  else play();
}

/* ======================= Listening ======================= */

export interface ListenerEvents {
  /** the words heard so far in what they are saying (updates as they speak) */
  onInterim: (text: string) => void;
  /** they finished a thought */
  onUtterance: (text: string) => void;
  /** why listening failed, as a key the page has words for */
  onError: (reason: ListenError) => void;
  onClose: () => void;
}

export type ListenError = "blocked" | "unheard" | "lost" | "limit" | "unavailable";

export interface Listener {
  start(): Promise<void>;
  /** One tap a turn: stop and hand over what was heard. */
  finish(): void;
  close(): void;
}

/*
 * Keeping the microphone between turns. An iPhone asks for the microphone
 * again when a page lets go of it and then wants it back, so between turns
 * the stream is held, its tracks disabled and nothing captured, and the next
 * turn reuses it. It is let go after a few quiet minutes, when they leave
 * Barnabas, or when they leave the app.
 */
const MIC_HOLD_MS = 5 * 60 * 1000;
let heldMic: MediaStream | null = null;
let micTimer: ReturnType<typeof setTimeout> | null = null;
let watchingMic = false;

const micLive = (s: MediaStream) => s.getAudioTracks().some((t) => t.readyState === "live");

async function takeMic(constraints: MediaStreamConstraints): Promise<MediaStream> {
  if (micTimer) clearTimeout(micTimer);
  micTimer = null;
  const held = heldMic;
  heldMic = null;
  if (held && micLive(held)) {
    held.getAudioTracks().forEach((t) => (t.enabled = true));
    return held;
  }
  return navigator.mediaDevices.getUserMedia(constraints);
}

function holdMic(stream: MediaStream) {
  if (!micLive(stream) || (typeof document !== "undefined" && document.hidden)) {
    stream.getTracks().forEach((t) => t.stop());
    return;
  }
  stream.getAudioTracks().forEach((t) => (t.enabled = false));
  if (heldMic && heldMic !== stream) heldMic.getTracks().forEach((t) => t.stop());
  heldMic = stream;
  if (micTimer) clearTimeout(micTimer);
  micTimer = setTimeout(releaseMic, MIC_HOLD_MS);
  if (!watchingMic && typeof window !== "undefined") {
    watchingMic = true;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) releaseMic();
    });
    window.addEventListener("pagehide", releaseMic);
  }
}

/** Let the held microphone go. */
export function releaseMic() {
  if (micTimer) clearTimeout(micTimer);
  micTimer = null;
  heldMic?.getTracks().forEach((t) => t.stop());
  heldMic = null;
}

export class ListenFailure extends Error {
  constructor(readonly reason: ListenError) {
    super(reason);
  }
}

interface DGResult {
  type: string;
  is_final?: boolean;
  speech_final?: boolean;
  channel?: { alternatives?: { transcript?: string }[] };
}

/** Live speech-to-text: words as they are spoken, and the end of each thought. */
export class CloudListener implements Listener {
  private ws: WebSocket | null = null;
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private finals: string[] = [];
  private interim = "";
  private closed = false;

  constructor(
    private readonly lang: "en" | "es",
    private readonly events: ListenerEvents
  ) {}

  private flush() {
    const text = [...this.finals, this.interim].join(" ").replace(/\s+/g, " ").trim();
    this.finals = [];
    this.interim = "";
    this.events.onInterim("");
    if (text) this.events.onUtterance(text);
  }

  async start() {
    // made and resumed first, while still inside the tap: iPhones require it
    const Ctor = audioContextCtor();
    if (!Ctor || !navigator.mediaDevices?.getUserMedia) throw new ListenFailure("unavailable");
    this.ctx = new Ctor();
    void this.ctx.resume();
    const pass = await fetch("/api/barnabas/listen", { headers: { "x-guest-id": guestId() } });
    if (!pass.ok) throw new ListenFailure(pass.status === 429 ? "limit" : "unavailable");
    const { token, keyterms, pauseMs } = (await pass.json()) as {
      token: string;
      keyterms: string[];
      pauseMs?: number;
    };
    const pause = clampPause(pauseMs ?? DEFAULT_PAUSE_MS);

    try {
      this.stream = await takeMic({
        // echo cancellation keeps him from hearing himself, which is what
        // makes interrupting work
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch {
      throw new ListenFailure("blocked");
    }
    // closed while the phone was asking for the microphone
    if (this.closed || !this.ctx) {
      holdMic(this.stream);
      this.stream = null;
      return;
    }

    const q = new URLSearchParams({
      model: "nova-3",
      language: this.lang === "en" ? "en" : "multi",
      smart_format: "true",
      interim_results: "true",
      // how long a pause ends a turn: quick, but not cutting off a breath
      endpointing: String(pause),
      // the backstop when no clear pause is found; the service's least is 1000
      utterance_end_ms: String(Math.min(5000, Math.max(1000, pause + 700))),
      vad_events: "true",
      // raw 16-bit sound is the same in every browser, home-screen apps included
      encoding: "linear16",
      sample_rate: String(this.ctx.sampleRate),
      channels: "1",
    });
    for (const k of keyterms ?? []) q.append("keyterm", k);
    const ws = new WebSocket(`wss://api.deepgram.com/v1/listen?${q}`, ["bearer", token]);
    this.ws = ws;

    ws.onmessage = (msg) => {
      let data: DGResult;
      try {
        data = JSON.parse(String(msg.data)) as DGResult;
      } catch {
        return;
      }
      if (data.type === "Results") {
        const text = data.channel?.alternatives?.[0]?.transcript ?? "";
        if (data.is_final) {
          if (text) this.finals.push(text);
          this.interim = "";
        } else {
          this.interim = text;
        }
        this.events.onInterim([...this.finals, this.interim].join(" ").trim());
        if (data.speech_final) this.flush();
      } else if (data.type === "UtteranceEnd") {
        this.flush();
      }
    };
    ws.onerror = () => {
      if (!this.closed) this.events.onError("lost");
    };
    ws.onclose = () => {
      const told = this.closed;
      this.release();
      if (!told) this.events.onClose();
    };

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new ListenFailure("unavailable")), 8000);
      ws.onopen = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    if (this.closed || !this.ctx || !this.stream) return;

    if (this.ctx.state !== "running") await this.ctx.resume().catch(() => {});
    this.source = this.ctx.createMediaStreamSource(this.stream);
    this.processor = this.ctx.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (e) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const input = e.inputBuffer.getChannelData(0);
      const pcm = new Int16Array(input.length);
      for (let i = 0; i < input.length; i++) {
        const v = Math.max(-1, Math.min(1, input[i]));
        pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
      ws.send(pcm.buffer);
    };
    this.source.connect(this.processor);
    // a silent output keeps the processor running without playing them back
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.processor.connect(mute);
    mute.connect(this.ctx.destination);
  }

  finish() {
    // a moment for the last words to arrive, then everything heard
    try {
      this.ws?.send(JSON.stringify({ type: "Finalize" }));
    } catch {
      // closed
    }
    setTimeout(() => {
      if (this.closed) return;
      this.flush();
      this.close();
      this.events.onClose();
    }, 700);
  }

  private release() {
    this.processor?.disconnect();
    this.source?.disconnect();
    if (this.processor) this.processor.onaudioprocess = null;
    if (this.stream) holdMic(this.stream);
    void this.ctx?.close().catch(() => {});
    this.processor = null;
    this.source = null;
    this.ctx = null;
    this.stream = null;
  }

  close() {
    this.closed = true;
    this.release();
    try {
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: "CloseStream" }));
      this.ws?.close();
    } catch {
      // already closed
    }
    this.ws = null;
  }
}

interface WebRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
      }) => void)
    | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognitionCtor = new () => WebRecognition;

function recognitionCtor(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function deviceListeningAvailable() {
  return !!recognitionCtor();
}

/** The browser's own speech recognition: one tap for each thing said. */
export class DeviceListener implements Listener {
  private rec: WebRecognition | null = null;
  private finalText = "";
  private dropped = false;

  constructor(
    private readonly lang: "en" | "es",
    private readonly events: ListenerEvents
  ) {}

  async start() {
    const Ctor = recognitionCtor();
    if (!Ctor) throw new ListenFailure("unavailable");
    const rec = new Ctor();
    rec.lang = this.lang === "es" ? "es-US" : "en-US";
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) this.finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      this.events.onInterim(this.finalText + interim);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        this.events.onError("blocked");
      } else if (e.error !== "no-speech" && e.error !== "aborted") {
        this.events.onError("unheard");
      }
    };
    rec.onend = () => {
      this.events.onInterim("");
      const text = this.finalText.trim();
      this.finalText = "";
      this.rec = null;
      if (this.dropped) return;
      if (text) this.events.onUtterance(text);
      this.events.onClose();
    };
    this.rec = rec;
    rec.start();
  }

  finish() {
    this.rec?.stop();
  }

  close() {
    this.dropped = true;
    this.rec?.abort();
    this.rec = null;
  }
}
