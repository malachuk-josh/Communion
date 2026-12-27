"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import {
  EFFORT_CHOICES,
  MAX_WEB_DOMAINS,
  MODEL_CHOICES,
  toneLabel,
  type BarnabasSettingsChange,
  type BarnabasSettingsView,
} from "@/lib/barnabasChoices";

const modelLabel = (id: string) => MODEL_CHOICES.find((m) => m.id === id)?.label ?? id;
const effortLabel = (id: string) => EFFORT_CHOICES.find((e) => e.id === id)?.label ?? id;

/**
 * Settings → Barnabas AI: how he thinks, how warm he is, whether he may use
 * the web, and how his voice sounds. The owner's alone for now, and in
 * English like the rest of the owner's tools; it sets him for everyone who
 * has him. Every control has a default — the one he has in the Barnabas app —
 * and a way back to it.
 */
export default function BarnabasSettings({
  onBack,
  backLabel,
}: {
  onBack: () => void;
  backLabel: string;
}) {
  const { lang } = useI18n();
  const [view, setView] = useState<BarnabasSettingsView | null | undefined>(undefined);
  // what is on the screen; null for a field means "his default"
  const [model, setModel] = useState<string | null>(null);
  const [effort, setEffort] = useState<string | null>(null);
  const [tone, setTone] = useState<number | null>(null);
  const [web, setWeb] = useState(false);
  const [sites, setSites] = useState("");
  const [voiceOn, setVoiceOn] = useState(true);
  const [stability, setStability] = useState<number | null>(null);
  const [style, setStyle] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const [testing, setTesting] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);

  const show = (v: BarnabasSettingsView) => {
    setView(v);
    setModel(v.chosen.model ? v.model : null);
    setEffort(v.chosen.effort ? v.effort : null);
    setTone(v.chosen.tone ? v.tone : null);
    setWeb(v.webSearch);
    setSites(v.webDomains.join("\n"));
    setVoiceOn(v.voice);
    setStability(v.chosen.voiceStability ? v.voiceStability : null);
    setStyle(v.chosen.voiceStyle ? v.voiceStyle : null);
    setDirty(false);
  };

  useEffect(() => {
    let live = true;
    api<BarnabasSettingsView>("/api/admin/barnabas/settings")
      .then((v) => live && show(v))
      .catch(() => live && setView(null));
    return () => {
      live = false;
      audio.current?.pause();
    };
  }, []);

  const back = (
    <button type="button" className="passage-link back-link" onClick={onBack}>
      ← {backLabel}
    </button>
  );

  if (view === undefined) {
    return (
      <div className="settings-page set-screen">
        {back}
        <p className="cal-hint">Loading…</p>
      </div>
    );
  }
  if (view === null) {
    return (
      <div className="settings-page set-screen">
        {back}
        <h1 className="page-title">Barnabas AI</h1>
        <div className="glass card">
          <p className="cal-hint">These settings are the owner&rsquo;s.</p>
        </div>
      </div>
    );
  }

  const d = view.defaults;
  const touch = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
    setNote("");
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setNote("");
    const change: BarnabasSettingsChange = {
      model,
      effort,
      tone,
      webSearch: web,
      webDomains: sites
        .split(/[\s,]+/)
        .map((s) => s.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
        .filter(Boolean),
      voice: voiceOn,
      voiceStability: stability,
      voiceStyle: style,
    };
    try {
      show(await api<BarnabasSettingsView>("/api/admin/barnabas/settings", { method: "POST", body: change }));
      setNote("Saved. It takes effect from his next reply.");
    } catch (e) {
      setNote((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  /** Hear the sliders as they stand, saved or not. */
  const test = () => {
    audio.current?.pause();
    if (testing) {
      audio.current = null;
      setTesting(false);
      return;
    }
    const el = new Audio(
      `/api/admin/barnabas/voice-test?lang=${lang}&stability=${stability ?? d.voiceStability}&style=${style ?? d.voiceStyle}&t=${Date.now()}`
    );
    audio.current = el;
    setTesting(true);
    const done = () => {
      if (audio.current !== el) return;
      audio.current = null;
      setTesting(false);
    };
    el.addEventListener("ended", done);
    el.addEventListener("error", () => {
      if (audio.current !== el) return;
      done();
      setNote("His voice isn't available just now.");
    });
    void el.play().catch(done);
  };

  const slider = (
    id: string,
    label: string,
    value: number | null,
    fallback: number,
    set: (v: number | null) => void,
    hint: string,
    ends: [string, string]
  ) => (
    <div className="set-field">
      <label htmlFor={id} className="bn-set-label">
        {label}: {(value ?? fallback).toFixed(2)}
        {value === null && <small> (default)</small>}
      </label>
      <input
        id={id}
        className="bn-set-range"
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={value ?? fallback}
        onChange={(e) => touch(set)(Number(e.target.value))}
      />
      <div className="bn-set-ends">
        <span>{ends[0]}</span>
        <span>{ends[1]}</span>
      </div>
      <small className="cal-hint">
        {hint}
        {value !== null && (
          <>
            {" "}
            <button type="button" className="passage-link bn-set-reset" onClick={() => touch(set)(null)}>
              Use the default ({fallback.toFixed(2)})
            </button>
          </>
        )}
      </small>
    </div>
  );

  return (
    <div className="settings-page set-screen bn-set">
      {back}
      <h1 className="page-title">Barnabas AI</h1>
      <p className="subtitle">
        How Barnabas thinks, speaks and sounds, for everyone who has him. Only you can see this.
      </p>

      {!view.ready.anthropic && (
        <div className="glass card">
          <p className="cal-hint">
            Barnabas can&rsquo;t answer on this deployment yet: it has no ANTHROPIC_API_KEY.
          </p>
        </div>
      )}

      <h2 className="bn-set-head">How he thinks</h2>
      <div className="glass card">
        <div className="set-field">
          <label htmlFor="bn-model" className="bn-set-label">
            Model
          </label>
          <select
            id="bn-model"
            className="bn-set-select"
            value={model ?? ""}
            onChange={(e) => touch(setModel)(e.target.value || null)}
          >
            <option value="">Default ({modelLabel(d.model)})</option>
            {MODEL_CHOICES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <small className="cal-hint">
            {MODEL_CHOICES.find((m) => m.id === (model ?? d.model))?.note ??
              "Set by this deployment."}
          </small>
        </div>
        <div className="set-field">
          <label htmlFor="bn-effort" className="bn-set-label">
            Thinking
          </label>
          <select
            id="bn-effort"
            className="bn-set-select"
            value={effort ?? ""}
            onChange={(e) => touch(setEffort)(e.target.value || null)}
          >
            <option value="">Default ({effortLabel(d.effort)})</option>
            {EFFORT_CHOICES.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
          <small className="cal-hint">
            {EFFORT_CHOICES.find((x) => x.id === (effort ?? d.effort))?.note}
          </small>
        </div>
      </div>

      <h2 className="bn-set-head">His tone</h2>
      <div className="glass card">
        <div className="set-field">
          <label htmlFor="bn-tone" className="bn-set-label">
            Tone: {toneLabel(tone ?? d.tone)}
            {tone === null && <small> (default)</small>}
          </label>
          <input
            id="bn-tone"
            className="bn-set-range"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={tone ?? d.tone}
            onChange={(e) => touch(setTone)(Number(e.target.value))}
          />
          <div className="bn-set-ends">
            <span>Plain and steady</span>
            <span>Very warm</span>
          </div>
          <small className="cal-hint">
            How warm and encouraging his words are. He stays honest, never flatters, and is always
            gentle in hard moments.
            {tone !== null && (
              <>
                {" "}
                <button
                  type="button"
                  className="passage-link bn-set-reset"
                  onClick={() => touch(setTone)(null)}
                >
                  Use his usual tone
                </button>
              </>
            )}
          </small>
        </div>
      </div>

      <h2 className="bn-set-head">The web</h2>
      <div className="glass card">
        <label className="set-switch bn-set-switch">
          <span>
            Let Barnabas search the web and read pages
            <br />
            <small className="cal-hint">
              Off unless you turn it on. For outside facts only, such as a hymn&rsquo;s background
              or a quotation&rsquo;s source. Scripture always comes from the text in this app.
              Searches cost a little extra.
            </small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={web}
            onChange={(e) => touch(setWeb)(e.target.checked)}
          />
        </label>
        {web && (
          <div className="set-field">
            <label htmlFor="bn-sites" className="bn-set-label">
              Only these sites (optional)
            </label>
            <textarea
              id="bn-sites"
              className="bn-set-sites"
              rows={3}
              value={sites}
              placeholder={"biblegateway.com\nhymnary.org"}
              onChange={(e) => touch(setSites)(e.target.value)}
            />
            <small className="cal-hint">
              One site to a line, up to {MAX_WEB_DOMAINS}. Leave empty to let him search anywhere.
            </small>
          </div>
        )}
      </div>

      <h2 className="bn-set-head">His voice</h2>
      <div className="glass card">
        {view.ready.elevenLabs ? (
          <>
            <label className="set-switch bn-set-switch">
              <span>
                Let readers hear his replies
                <br />
                <small className="cal-hint">
                  A Listen button under each reply, in his own voice. Each listen spends
                  ElevenLabs credit.
                </small>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={voiceOn}
                onChange={(e) => touch(setVoiceOn)(e.target.checked)}
              />
            </label>
            {slider(
              "bn-stability",
              "Stability",
              stability,
              d.voiceStability,
              setStability,
              "Lower lets his voice vary its intonation and sound more expressive; higher is steadier.",
              ["Expressive", "Steady"]
            )}
            {slider(
              "bn-style",
              "Style",
              style,
              d.voiceStyle,
              setStyle,
              "How much of the speaker's natural warmth and character comes through.",
              ["Plain", "Full of character"]
            )}
            <div className="set-field">
              <button type="button" className="btn btn-sm" onClick={test}>
                <Icon name={testing ? "pause" : "play"} /> {testing ? "Stop" : "Hear his voice"}
              </button>
              <small className="cal-hint bn-set-voice-id">
                Plays a short line with the sliders as they stand, saved or not. Voice ID{" "}
                {view.ready.voiceId}.
              </small>
            </div>
          </>
        ) : (
          <p className="cal-hint">
            His voice is ready to use but this deployment has no ElevenLabs key. Add
            ELEVENLABS_API_KEY in Vercel (Production and Preview) and redeploy. It will speak as
            voice ID {view.ready.voiceId}.
          </p>
        )}
      </div>

      <div className="bn-set-save">
        <button
          type="button"
          className="btn btn-primary"
          disabled={saving || !dirty}
          onClick={() => void save()}
        >
          {saving ? "Saving…" : "Save"}
        </button>
        {note && <span className="cal-hint">{note}</span>}
      </div>

      <p className="cal-hint bn-set-foot">
        Who has Barnabas, and how much he is used, is in{" "}
        <Link href="/admin" className="passage-link">
          Admin
        </Link>
        .{view.updatedAt ? ` Last changed ${new Date(view.updatedAt).toLocaleString()}.` : ""}
      </p>
    </div>
  );
}
