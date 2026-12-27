// What the owner can choose for Barnabas, and what he is set to when nothing
// has been chosen. The same choices and the same defaults as in the Barnabas
// app, but for the model: here he starts on the newest Opus. No server code,
// so the Settings screen can import it.

export const MODEL_CHOICES = [
  {
    id: "claude-opus-5-6",
    label: "Claude Opus 5.6",
    note: "The newest Opus, and his default here. Deepest and warmest; the most expensive.",
  },
  {
    id: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    note: "The Opus he runs on in the Barnabas app. A little slower to start.",
  },
  {
    id: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    note: "Fast and very capable, at about half the cost of Opus.",
  },
  {
    id: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    note: "Fastest and cheapest by far; lighter on nuance.",
  },
] as const;
export type ModelId = (typeof MODEL_CHOICES)[number]["id"];

export const EFFORT_CHOICES = [
  { id: "low", label: "Quick", note: "Fastest replies; fine for most conversations." },
  { id: "medium", label: "Balanced", note: "Thinks a little more before answering." },
  {
    id: "high",
    label: "Thorough",
    note: "Thinks hardest; slowest and costs more. For deep sermon work.",
  },
] as const;
export type Effort = (typeof EFFORT_CHOICES)[number]["id"];

/**
 * The voices he can be given besides his own, from the owner's ElevenLabs
 * voices. His own ("Barnabas Prime", or whichever the deployment names) is
 * the default and is not listed: choosing none of these is choosing it.
 */
export const VOICE_CHOICES = [
  {
    id: "XbmZFeVTM7a3KdhpUyBi",
    label: "Jack Goodman",
    note: "A mature American voice: warm, steady and unhurried.",
  },
  {
    id: "IKne3meq5aSn9XLyUdCD",
    label: "Charlie",
    note: "A young Australian voice: deep, confident and energetic.",
  },
] as const;
export type VoiceChoice = (typeof VOICE_CHOICES)[number]["id"];
export const OWN_VOICE_NOTE = "His own voice: the one he has in the Barnabas app.";

export const DEFAULT_MODEL: ModelId = "claude-opus-5-6";
export const DEFAULT_EFFORT: Effort = "low";
/** Spoken turns go to a quicker model, so his first words come fast. */
export const DEFAULT_VOICE_MODEL: ModelId = "claude-sonnet-5-5";
export const DEFAULT_VOICE_EFFORT: Effort = "low";
/** How long a pause ends a spoken turn, in milliseconds. */
export const DEFAULT_PAUSE_MS = 600;
export const MIN_PAUSE_MS = 200;
export const MAX_PAUSE_MS = 2000;
export const clampPause = (ms: number) =>
  Math.round(
    Math.min(MAX_PAUSE_MS, Math.max(MIN_PAUSE_MS, Number.isFinite(ms) ? ms : DEFAULT_PAUSE_MS))
  );
export const DEFAULT_TONE = 0.5;
export const DEFAULT_STABILITY = 0.6;
export const DEFAULT_STYLE = 0.6;
export const DEFAULT_TURNS = 40;

/** The five steps of the tone slider, from plain to very warm. */
export function toneLabel(tone: number): string {
  if (tone < 0.2) return "Plain and steady";
  if (tone < 0.4) return "Calm";
  if (tone <= 0.6) return "Warm (his usual)";
  if (tone <= 0.8) return "Warmer";
  return "Very warm";
}

/** A bare host name like "biblegateway.com" (no scheme, path or port). */
export const HOST_RE = /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export const MAX_WEB_DOMAINS = 20;

/** What is in effect, what was chosen rather than left alone, and the defaults. */
export interface BarnabasSettingsView {
  model: string;
  effort: string;
  tone: number;
  webSearch: boolean;
  webDomains: string[];
  /** whether readers may hear his replies */
  voice: boolean;
  /** which of VOICE_CHOICES he speaks in; empty for his own */
  voiceId: string;
  voiceStability: number;
  voiceStyle: number;
  /** whether readers may speak to him */
  talk: boolean;
  /** the model and thinking for a turn that was spoken */
  voiceModel: string;
  voiceEffort: string;
  /** how long a pause ends a spoken turn */
  pauseMs: number;
  /** a short word ("Sure.") while a spoken reply is being written */
  fillers: boolean;
  chosen: {
    model: boolean;
    effort: boolean;
    tone: boolean;
    voiceStability: boolean;
    voiceStyle: boolean;
    voiceModel: boolean;
    voiceEffort: boolean;
    pauseMs: boolean;
  };
  defaults: {
    model: string;
    effort: string;
    tone: number;
    voiceStability: number;
    voiceStyle: number;
    voiceModel: string;
    voiceEffort: string;
    pauseMs: number;
  };
  /** what the deployment has to work with */
  ready: { anthropic: boolean; elevenLabs: boolean; deepgram: boolean; voiceId: string };
  updatedAt?: number;
}

/** null for a field means "use the default". */
export interface BarnabasSettingsChange {
  model?: string | null;
  effort?: string | null;
  tone?: number | null;
  webSearch?: boolean;
  webDomains?: string[];
  voice?: boolean;
  /** one of VOICE_CHOICES; null or empty for his own */
  voiceId?: string | null;
  voiceStability?: number | null;
  voiceStyle?: number | null;
  talk?: boolean;
  voiceModel?: string | null;
  voiceEffort?: string | null;
  pauseMs?: number | null;
  fillers?: boolean;
}
