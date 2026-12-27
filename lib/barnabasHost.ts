// Where Barnabas is on the screen.
//
// His conversation lives above the pages (components/BarnabasHost, in the
// root layout), so that it carries on, microphone and all, while the app
// moves from one screen to another. His own page only marks the place where
// he is to be shown; this is how the two find each other.

type Listener = () => void;

let slot: HTMLElement | null = null;
let wanted = false;
const listeners = new Set<Listener>();

const tell = () => listeners.forEach((l) => l());

/** His page is on the screen, and this is where he goes in it. */
export function offerSlot(el: HTMLElement): void {
  wanted = true;
  slot = el;
  tell();
}

/** His page has gone: he is kept, out of sight, until it is back. */
export function withdrawSlot(el: HTMLElement): void {
  if (slot !== el) return;
  slot = null;
  tell();
}

export function subscribeHost(l: Listener): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export const currentSlot = (): HTMLElement | null => slot;
/** Whether he has been opened at all since the app was loaded. */
export const hostWanted = (): boolean => wanted;
