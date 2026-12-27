"use client";

// A devotional as one of the reader's reading plans: adding it, the day it
// has reached, marking a day read, and the reminder. The plan itself lives
// where every other plan does (the Journal's Plans tab draws the same row);
// this is the same plan seen from inside the devotional.

import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import PlanReminderSheet, { reminderSummary } from "@/components/PlanReminderSheet";
import { api } from "@/lib/client";
import { useI18n } from "@/lib/i18n";
import { DEFAULT_PLAN_HOUR, EVERY_DAY, type PlanDays, type PlanHour } from "@/lib/planSchedule";
import { pushSupported, turnOnPush } from "@/lib/pushClient";
import {
  adoptIdentity,
  enqueue,
  readLocalState,
  startSync,
  writeLocalState,
} from "@/lib/sync";
import { readOutbox } from "@/lib/localStore";
import type { Devotional } from "@/lib/barnabasTypes";

/** Today where this device is standing: the honest date for a day read offline. */
function localDate(): string {
  try {
    return new Intl.DateTimeFormat("en-CA").format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function zone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export default function DevotionalPlan({
  dev,
  day,
  onGo,
}: {
  dev: Devotional;
  /** the day in view, counting from nought */
  day: number;
  onGo: (day: number) => void;
}) {
  const { lang, t } = useI18n();
  const [planId, setPlanId] = useState(dev.plan ?? "");
  /** where the reader stands in each of their plans; null until it is known */
  const [progress, setProgress] = useState<Record<string, number> | null>(null);
  const [hour, setHour] = useState<PlanHour | undefined>(undefined);
  const [days, setDays] = useState<PlanDays>(EVERY_DAY);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<"" | "blocked" | "unsupported" | "failed">("");

  // Progress is kept on the device first, the same as in the Journal: what
  // this device holds, then the server's word unless a day marked here is
  // still waiting to be sent.
  useEffect(() => {
    let live = true;
    const stop = startSync();
    (async () => {
      const local = await readLocalState().catch(() => null);
      if (live && local?.plans) setProgress(local.plans);
      try {
        const queued = await readOutbox();
        if (queued.some((op) => op.kind === "plan.set" || op.kind === "plan.del")) return;
        const res = await api<{ who?: string; progress: Record<string, number> }>(
          "/api/plans/progress"
        );
        if (!live) return;
        await adoptIdentity(res.who);
        setProgress(res.progress);
        void writeLocalState({ plans: res.progress });
      } catch {
        // offline: what the device holds is what there is
        if (live) setProgress((had) => had ?? {});
      }
    })();
    return () => {
      live = false;
      stop();
    };
  }, []);

  const on = !!planId && !!progress && planId in progress;

  // when it asks, once it is known to be one of their plans
  useEffect(() => {
    if (!on) return;
    let live = true;
    api<{ hours: Record<string, PlanHour>; days?: Record<string, PlanDays> }>("/api/plans/reminders")
      .then((res) => {
        if (!live) return;
        setHour(res.hours[planId] ?? DEFAULT_PLAN_HOUR);
        setDays(res.days?.[planId] ?? EVERY_DAY);
      })
      .catch(() => live && setHour((had) => had ?? DEFAULT_PLAN_HOUR));
    return () => {
      live = false;
    };
  }, [on, planId]);

  /**
   * A reminder arrives as a notification, so the device has to allow those.
   * Asked for first, inside the tap itself, which is the only moment a phone
   * will show the question.
   */
  const allow = async (wanted: PlanHour) => {
    if (wanted === "off") return setNote("");
    if (!pushSupported()) return setNote("unsupported");
    const device = await turnOnPush();
    setNote(device === "on" ? "" : device === "blocked" ? "blocked" : "unsupported");
  };

  const save = async (nextHour: PlanHour, nextDays: PlanDays) => {
    setSheet(false);
    if (busy) return;
    setBusy(true);
    const asked = allow(nextHour);
    try {
      if (on) {
        await api("/api/plans/reminders", {
          method: "POST",
          body: { planId, hour: nextHour, days: nextDays, tz: zone() },
        });
      } else {
        const made = await api<{ planId: string }>(`/api/barnabas/devotionals/${dev.id}/plan`, {
          method: "POST",
          body: { hour: nextHour, days: nextDays, tz: zone() },
        });
        const next = { ...(progress ?? {}), [made.planId]: progress?.[made.planId] ?? 0 };
        setPlanId(made.planId);
        setProgress(next);
        void writeLocalState({ plans: next });
      }
      setHour(nextHour);
      setDays(nextDays);
      await asked;
    } catch {
      setNote("failed");
    } finally {
      setBusy(false);
    }
  };

  const total = dev.days.length;
  const done = Math.min(progress?.[planId] ?? 0, total);

  /** States where the plan now stands, never "one more", like every plan. */
  const mark = () => {
    const stands = Math.min(done + 1, total);
    const next = { ...(progress ?? {}), [planId]: stands };
    setProgress(next);
    void writeLocalState({ plans: next });
    void enqueue({ kind: "plan.set", id: planId, done: stands, on: localDate(), ts: Date.now() });
  };

  if (progress === null) return null;

  const hint = note && (
    <p className="cal-hint bn-plan-note">
      {t(
        note === "blocked"
          ? "settings.pushBlocked"
          : note === "unsupported"
            ? "barnabas.plan.noPush"
            : "barnabas.plan.failed"
      )}
    </p>
  );
  const picker = sheet && (
    <PlanReminderSheet
      name={dev.title}
      hour={on ? (hour ?? DEFAULT_PLAN_HOUR) : DEFAULT_PLAN_HOUR}
      days={on ? days : EVERY_DAY}
      onClose={() => setSheet(false)}
      onSave={(h, d) => void save(h, d)}
    />
  );

  if (!on) {
    return (
      <div className="glass card bn-plan">
        <strong>
          <Icon name="plan" /> {t("barnabas.plan.title")}
        </strong>
        <p className="cal-hint">{t("barnabas.plan.lead", { n: String(total) })}</p>
        <div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={() => setSheet(true)}
          >
            <Icon name="bell" /> {t("barnabas.plan.add")}
          </button>
        </div>
        {hint}
        {picker}
      </div>
    );
  }

  return (
    <div className="glass card bn-plan">
      <div className="jr-plan-head">
        <strong>
          <Icon name="plan" /> {t("barnabas.plan.on")}
        </strong>
        <span className="plan-count">
          {done}/{total}
        </span>
      </div>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${Math.round((done / total) * 100)}%` }} />
      </div>
      {done >= total ? (
        <p className="cal-hint">{t("discover.planDone")}</p>
      ) : (
        <>
          <div>
            {day === done ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={mark}>
                ✓ {t("barnabas.plan.mark", { n: String(done + 1) })}
              </button>
            ) : (
              <button type="button" className="btn btn-sm" onClick={() => onGo(done)}>
                {t("barnabas.plan.goTo", { n: String(done + 1) })} →
              </button>
            )}
          </div>
          <div className="jr-plan-remind">
            <Icon name="bell" />
            <span className="jr-remind-when">
              {hour === undefined ? "…" : reminderSummary(hour, days, lang, t)}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              disabled={hour === undefined || busy}
              onClick={() => setSheet(true)}
            >
              {t("journal.remindAdjust")}
            </button>
          </div>
        </>
      )}
      {hint}
      {picker}
    </div>
  );
}
