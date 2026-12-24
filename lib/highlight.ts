// Highlights: a colour laid over a kept verse.
//
// A highlight is not a second thing beside the bookmark; it is the bookmark,
// with a colour. So it keeps everything a bookmark had — the account it is
// saved on, the run of verses, the label, the collection — and a verse kept
// before colours existed reads as gold, with nothing to migrate.

export const HL_COLORS = ["gold", "blue", "rose", "green"] as const;
export type HlColor = (typeof HL_COLORS)[number];

/** The colours solid, for the swatches that choose them. */
export const HL_SWATCH: Record<HlColor, string> = {
  gold: "#e5b45b",
  blue: "#6fa8e8",
  rose: "#e88fa0",
  green: "#8fcf9c",
};

export function isHlColor(x: unknown): x is HlColor {
  return typeof x === "string" && (HL_COLORS as readonly string[]).includes(x);
}

/** The colour a kept verse is painted: its own, or gold if it has none. */
export function hlColor(entry: { h?: string } | undefined): HlColor {
  return entry && isHlColor(entry.h) ? entry.h : "gold";
}
