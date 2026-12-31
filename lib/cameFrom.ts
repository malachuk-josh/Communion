// The screens that send a reader into The Word and want a way back offered
// there: the `from` in the address, and where the pill it brings up leads
// (components/Reader).

import type { MessageKey } from "@/lib/i18n";

export interface Landing {
  b: number;
  c: number;
  v?: number;
}

const WAYS = {
  journal: { label: "reader.backToJournal", path: "/menu/journal", toVerse: false },
  "finding-life": { label: "reader.backToFindingLife", path: "/finding-life", toVerse: true },
  "finding-life-es": { label: "reader.backToFindingLife", path: "/finding-life/es", toVerse: true },
} satisfies Record<string, { label: MessageKey; path: string; toVerse: boolean }>;

export type CameFrom = keyof typeof WAYS;

/** An allowlist and not the raw value: this ends up in an href. */
export function asCameFrom(value: string | null | undefined): CameFrom | null {
  return value && Object.hasOwn(WAYS, value) ? (value as CameFrom) : null;
}

/** The place a verse has on the page that links to it. */
export const verseAnchor = ({ b, c, v }: Landing) => `verse-${b}-${c}-${v ?? 1}`;

/** The way back, to the verse that was tapped where the page has it marked. */
export function wayBack(from: CameFrom, landed: Landing | null): { label: MessageKey; href: string } {
  const { label, path, toVerse } = WAYS[from];
  return { label, href: toVerse && landed ? `${path}#${verseAnchor(landed)}` : path };
}
