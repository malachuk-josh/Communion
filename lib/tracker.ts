"use client";

// The two daily trackers on My wall: reading and prayer.
//
// A day is the reader's own day, named as their clock names it ("2026-12-24"),
// and marked with a letter for each thing done in it: "r" for reading, "p" for
// prayer. Reading marks itself, the first time the reader scrolls The Word that
// day; prayer is ticked by hand. The marks are kept on this device, so the
// reader's own scroll never waits on the network, and on the account, so the
// streak is the same on every device.

import { api } from "@/lib/client";
import { readLocal, writeLocal } from "@/lib/storage";

export type TrackKind = "r" | "p";
/** date → the letters of what was done that day */
export type TrackDays = Record<string, string>;

const KEY = "communion.tracker";
export const TRACKER_EVENT = "communion:tracker";

/** A date as the reader's own calendar names it. */
export function dayName(d = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** The day `back` days before today. */
export function dayBefore(back: number): string {
  const d = new Date();
  d.setDate(d.getDate() - back);
  return dayName(d);
}

export function readDays(): TrackDays {
  try {
    const raw = JSON.parse(readLocal(KEY) ?? "{}") as Record<string, unknown>;
    const out: TrackDays = {};
    for (const [day, marks] of Object.entries(raw)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && typeof marks === "string") {
        out[day] = marks;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeDays(days: TrackDays): void {
  writeLocal(KEY, JSON.stringify(days));
  window.dispatchEvent(new Event(TRACKER_EVENT));
}

export const has = (days: TrackDays, day: string, kind: TrackKind): boolean =>
  (days[day] ?? "").includes(kind);

/** Mark or unmark one thing on one day, here and on the account. */
export function setMark(kind: TrackKind, on: boolean, day = dayName()): void {
  const days = readDays();
  if (has(days, day, kind) === on) return;
  const marks = (days[day] ?? "").replace(kind, "") + (on ? kind : "");
  if (marks) days[day] = marks;
  else delete days[day];
  writeDays(days);
  // signed out, or offline: the mark is kept here and goes up with the next
  // visit to the wall (pullDays)
  void api("/api/tracker", { method: "POST", body: { day, kind, on } }).catch(
    () => {}
  );
}

/** Today counts as read. Cheap to call again: it does nothing the second time. */
export function markRead(): void {
  setMark("r", true);
}

/**
 * Bring this device and the account into step. A mark made on either side
 * stands, and the ones only this device knew of are sent up.
 */
export async function pullDays(): Promise<TrackDays> {
  const local = readDays();
  let remote: TrackDays;
  try {
    remote = (await api<{ days: TrackDays }>("/api/tracker")).days;
  } catch {
    return local;
  }
  const merged: TrackDays = { ...remote };
  for (const [day, marks] of Object.entries(local)) {
    for (const kind of ["r", "p"] as const) {
      if (marks.includes(kind) && !has(merged, day, kind)) {
        merged[day] = (merged[day] ?? "") + kind;
        void api("/api/tracker", {
          method: "POST",
          body: { day, kind, on: true },
        }).catch(() => {});
      }
    }
  }
  writeLocal(KEY, JSON.stringify(merged));
  return merged;
}

/**
 * How many days in a row, ending today. A day not yet done does not break the
 * run: it is still today, so the run is counted to yesterday until it is.
 */
export function streak(days: TrackDays, kind: TrackKind): number {
  let back = has(days, dayName(), kind) ? 0 : 1;
  let run = 0;
  while (has(days, dayBefore(back), kind)) {
    run++;
    back++;
  }
  return run;
}

/** How many days this calendar month. */
export function thisMonth(days: TrackDays, kind: TrackKind): number {
  const month = dayName().slice(0, 7);
  return Object.keys(days).filter(
    (day) => day.startsWith(month) && has(days, day, kind)
  ).length;
}
