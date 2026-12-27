// How Barnabas is set: the owner's choices from Settings → Barnabas AI, kept
// for the whole app. Anything not chosen falls back to the deployment's own
// (BARNABAS_MODEL, ELEVENLABS_STABILITY, ELEVENLABS_STYLE) and then to the
// defaults he has in the Barnabas app.

import { db } from "@/lib/db";
import {
  DEFAULT_EFFORT,
  DEFAULT_MODEL,
  DEFAULT_PAUSE_MS,
  DEFAULT_STABILITY,
  DEFAULT_STYLE,
  DEFAULT_TONE,
  DEFAULT_VOICE_EFFORT,
  DEFAULT_VOICE_MODEL,
  MAX_PAUSE_MS,
  MIN_PAUSE_MS,
  EFFORT_CHOICES,
  HOST_RE,
  MAX_WEB_DOMAINS,
  MODEL_CHOICES,
  VOICE_CHOICES,
  type BarnabasSettingsChange,
  type BarnabasSettingsView,
  type Effort,
  type ModelId,
  type VoiceChoice,
} from "@/lib/barnabasChoices";

const KEY = "barnabas:settings";

interface Stored {
  model?: ModelId;
  effort?: Effort;
  tone?: number;
  webSearch?: boolean;
  webDomains?: string[];
  /** only ever stored as false: hearing him is on unless it is turned off */
  voice?: boolean;
  /** only ever one of VOICE_CHOICES: nothing stored is his own voice */
  voiceId?: VoiceChoice;
  voiceStability?: number;
  voiceStyle?: number;
  /** only ever stored as false: speaking to him is on unless it is turned off */
  talk?: boolean;
  voiceModel?: ModelId;
  voiceEffort?: Effort;
  pauseMs?: number;
  /** only ever stored as false */
  fillers?: boolean;
  updatedAt?: number;
}

let cache: { at: number; value: Stored } | null = null;
const TTL_MS = 5_000;

async function stored(): Promise<Stored> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  let value: Stored = {};
  try {
    const raw = (await db().hgetall(KEY))?.v;
    if (raw) value = JSON.parse(raw) as Stored;
  } catch {
    // unreadable settings are no settings: he runs on his defaults
  }
  cache = { at: Date.now(), value };
  return value;
}

const unit = (v: unknown): number | undefined => {
  const n = Number(v);
  return v !== undefined && v !== null && v !== "" && Number.isFinite(n) && n >= 0 && n <= 1
    ? n
    : undefined;
};

function deploymentDefaults() {
  return {
    model: process.env.BARNABAS_MODEL?.trim() || DEFAULT_MODEL,
    effort: DEFAULT_EFFORT as string,
    tone: DEFAULT_TONE,
    voiceStability: unit(process.env.ELEVENLABS_STABILITY) ?? DEFAULT_STABILITY,
    voiceStyle: unit(process.env.ELEVENLABS_STYLE) ?? DEFAULT_STYLE,
    voiceModel: process.env.BARNABAS_VOICE_MODEL?.trim() || DEFAULT_VOICE_MODEL,
    voiceEffort: DEFAULT_VOICE_EFFORT as string,
    pauseMs: DEFAULT_PAUSE_MS,
  };
}

export interface ResolvedBarnabas {
  model: string;
  effort: Effort;
  tone: number;
  webSearch: boolean;
  webDomains: string[];
  voice: boolean;
  /** one of VOICE_CHOICES, or empty for his own (lib/barnabasVoice voice.pick) */
  voiceId: string;
  voiceStability: number;
  voiceStyle: number;
  talk: boolean;
  voiceModel: string;
  voiceEffort: Effort;
  pauseMs: number;
  fillers: boolean;
}

/** What he runs on for the next reply. */
export async function resolvedBarnabas(): Promise<ResolvedBarnabas> {
  const s = await stored();
  const d = deploymentDefaults();
  return {
    model: s.model ?? d.model,
    effort: s.effort ?? DEFAULT_EFFORT,
    tone: s.tone ?? d.tone,
    webSearch: s.webSearch === true,
    webDomains: s.webDomains ?? [],
    voice: s.voice !== false,
    // checked again on the way out: a voice taken off the list is not spoken in
    voiceId: VOICE_CHOICES.find((v) => v.id === s.voiceId)?.id ?? "",
    voiceStability: s.voiceStability ?? d.voiceStability,
    voiceStyle: s.voiceStyle ?? d.voiceStyle,
    talk: s.talk !== false,
    voiceModel: s.voiceModel ?? d.voiceModel,
    voiceEffort: s.voiceEffort ?? DEFAULT_VOICE_EFFORT,
    pauseMs: s.pauseMs ?? d.pauseMs,
    fillers: s.fillers !== false,
  };
}

export async function barnabasSettingsView(
  ready: BarnabasSettingsView["ready"]
): Promise<BarnabasSettingsView> {
  const s = await stored();
  const r = await resolvedBarnabas();
  return {
    ...r,
    chosen: {
      model: !!s.model,
      effort: !!s.effort,
      tone: s.tone !== undefined,
      voiceStability: s.voiceStability !== undefined,
      voiceStyle: s.voiceStyle !== undefined,
      voiceModel: !!s.voiceModel,
      voiceEffort: !!s.voiceEffort,
      pauseMs: s.pauseMs !== undefined,
    },
    defaults: deploymentDefaults(),
    ready,
    updatedAt: s.updatedAt,
  };
}

/** Saves the fields given and keeps the rest. null puts a field back to its default. */
export async function saveBarnabasSettings(next: BarnabasSettingsChange): Promise<string | null> {
  const value: Stored = { ...(await stored()), updatedAt: Date.now() };
  const two = (n: number) => Math.round(n * 100) / 100;

  if (next.model !== undefined) {
    if (next.model === null || next.model === "") delete value.model;
    else {
      const model = MODEL_CHOICES.find((m) => m.id === next.model)?.id;
      if (!model) return "That is not one of his models.";
      value.model = model;
    }
  }
  if (next.effort !== undefined) {
    if (next.effort === null || next.effort === "") delete value.effort;
    else {
      const effort = EFFORT_CHOICES.find((e) => e.id === next.effort)?.id;
      if (!effort) return "That is not one of his thinking levels.";
      value.effort = effort;
    }
  }
  if (next.voiceModel !== undefined) {
    if (next.voiceModel === null || next.voiceModel === "") delete value.voiceModel;
    else {
      const model = MODEL_CHOICES.find((m) => m.id === next.voiceModel)?.id;
      if (!model) return "That is not one of his models.";
      value.voiceModel = model;
    }
  }
  if (next.voiceEffort !== undefined) {
    if (next.voiceEffort === null || next.voiceEffort === "") delete value.voiceEffort;
    else {
      const effort = EFFORT_CHOICES.find((e) => e.id === next.voiceEffort)?.id;
      if (!effort) return "That is not one of his thinking levels.";
      value.voiceEffort = effort;
    }
  }
  if (next.pauseMs !== undefined) {
    if (next.pauseMs === null) delete value.pauseMs;
    else {
      const ms = Number(next.pauseMs);
      if (!Number.isFinite(ms) || ms < MIN_PAUSE_MS || ms > MAX_PAUSE_MS) {
        return `The wait is between ${MIN_PAUSE_MS} and ${MAX_PAUSE_MS} milliseconds.`;
      }
      value.pauseMs = Math.round(ms);
    }
  }
  if (next.voiceId !== undefined) {
    if (next.voiceId === null || next.voiceId === "") delete value.voiceId;
    else {
      const chosen = VOICE_CHOICES.find((v) => v.id === next.voiceId)?.id;
      if (!chosen) return "That is not one of his voices.";
      value.voiceId = chosen;
    }
  }
  if (next.talk !== undefined) {
    if (next.talk) delete value.talk;
    else value.talk = false;
  }
  if (next.fillers !== undefined) {
    if (next.fillers) delete value.fillers;
    else value.fillers = false;
  }
  for (const field of ["tone", "voiceStability", "voiceStyle"] as const) {
    const given = next[field];
    if (given === undefined) continue;
    if (given === null) delete value[field];
    else {
      const n = unit(given);
      if (n === undefined) return "A slider is between 0 and 1.";
      value[field] = two(n);
    }
  }
  if (next.webSearch !== undefined) {
    if (next.webSearch) value.webSearch = true;
    else delete value.webSearch;
  }
  if (next.webDomains !== undefined) {
    const hosts = [...new Set(next.webDomains.map((d) => String(d).trim().toLowerCase()).filter(Boolean))];
    if (hosts.length > MAX_WEB_DOMAINS) return `At most ${MAX_WEB_DOMAINS} sites.`;
    const bad = hosts.find((h) => !HOST_RE.test(h));
    if (bad) return `"${bad}" is not a site name. Write it like biblegateway.com.`;
    if (hosts.length) value.webDomains = hosts;
    else delete value.webDomains;
  }
  if (next.voice !== undefined) {
    if (next.voice) delete value.voice;
    else value.voice = false;
  }

  await db().hset(KEY, { v: JSON.stringify(value) });
  cache = { at: Date.now(), value };
  return null;
}

/**
 * The tone setting, as a short note that adjusts the manner described under
 * "Who you are". Empty at his usual tone, so his instructions are unchanged.
 */
export function toneNote(tone: number): string {
  if (tone >= 0.4 && tone <= 0.6) return "";
  const head =
    'Tone setting from the app\'s administrator (this adjusts the manner described under "Who you are"; honesty, no flattery, and gentleness in grief or crisis always still apply):';
  if (tone < 0.2)
    return `${head}\n- Plain and steady. Be kind but spare: get to the point, keep warmth to a few words when it truly fits, skip the encouraging closing line in most replies, and don't use exclamation marks.`;
  if (tone < 0.4)
    return `${head}\n- Calm. A little more reserved than usual: one brief warm touch at most per reply, an encouraging close only when it comes naturally, and affirmation only when it's clearly earned.`;
  if (tone <= 0.8)
    return `${head}\n- Warmer. Lean further into warmth than usual: acknowledge how the reader is doing, affirm them specifically, and close nearly every reply with a sincere word of encouragement or confidence in them.`;
  return `${head}\n- Very warm. Be at your warmest: greet them gladly, notice and name what's good in nearly every reply, affirm them specifically and often, and end each reply with heartfelt encouragement. Still sincere and short: no gushing or hype.`;
}

/**
 * Claude's own web search and web fetch, when the owner has turned them on.
 * Newer models get the versions with dynamic filtering; Haiku gets the basic
 * ones.
 */
export function webTools(model: string, ai: ResolvedBarnabas): Record<string, unknown>[] {
  if (!ai.webSearch) return [];
  const domains = ai.webDomains.length ? { allowed_domains: ai.webDomains } : {};
  const modern = !model.startsWith("claude-haiku");
  return [
    {
      type: modern ? "web_search_20260209" : "web_search_20250305",
      name: "web_search",
      max_uses: 5,
      ...domains,
    },
    {
      type: modern ? "web_fetch_20260209" : "web_fetch_20250910",
      name: "web_fetch",
      max_uses: 3,
      max_content_tokens: 8000,
      citations: { enabled: true },
      ...domains,
    },
  ];
}
