"use client";

// The days this reader opened The Word, for the week of marks on Today.
// Kept on the device: it is a private tally, and it asks nothing of anybody.

import { readLocal, writeLocal } from "@/lib/storage";

const KEY = "communion.readingDays";

/** A date on the reader's own calendar, as YYYY-MM-DD. */
export function dayKey(date = new Date()): string {
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}

export function readingDays(): string[] {
  try {
    const raw = JSON.parse(readLocal(KEY) ?? "[]") as unknown;
    return Array.isArray(raw) ? raw.filter((d): d is string => typeof d === "string") : [];
  } catch {
    return [];
  }
}

/** Today was a day in the Word. The last ten weeks are plenty to keep. */
export function markReadToday(): void {
  const today = dayKey();
  const days = readingDays();
  if (days.includes(today)) return;
  writeLocal(KEY, JSON.stringify([...days, today].slice(-70)));
}
