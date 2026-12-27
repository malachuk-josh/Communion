"use client";

// Barnabas, kept above the pages.
//
// He is drawn once, into an element of his own that this component holds,
// and that element is moved: into his page while it is on the screen, and
// out of sight the rest of the time. Moving the element rather than drawing
// him afresh is what lets a conversation, an open microphone and a reply
// half spoken all survive the app going from one screen to another, which is
// what he does when he is asked to open a passage in The Word.
//
// Nothing of him is loaded until his page is first opened.

import { Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Barnabas from "@/components/Barnabas";
import { useAccount } from "@/lib/account";
import {
  currentSlot,
  hostWanted,
  offerSlot,
  subscribeHost,
  withdrawSlot,
} from "@/lib/barnabasHost";

export default function BarnabasHost() {
  const account = useAccount();
  const slot = useSyncExternalStore(subscribeHost, currentSlot, () => null);
  const wanted = useSyncExternalStore(subscribeHost, hostWanted, () => false);
  const [holder, setHolder] = useState<HTMLDivElement | null>(null);
  const parking = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (wanted && !holder) setHolder(document.createElement("div"));
  }, [wanted, holder]);

  // into his page when it is there, and back out of sight when it is not
  useLayoutEffect(() => {
    if (!holder) return;
    (slot ?? parking.current)?.appendChild(holder);
  }, [holder, slot]);

  return (
    <>
      <div ref={parking} hidden />
      {holder &&
        createPortal(
          <Suspense fallback={null}>
            {/* a different account is a different conversation: begun afresh */}
            <Barnabas key={account.signedIn ? "in" : "out"} away={!slot} />
          </Suspense>,
          holder
        )}
    </>
  );
}

/** The place in his own page where he is shown. */
export function BarnabasSlot() {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    offerSlot(el);
    return () => withdrawSlot(el);
  }, []);
  return <div ref={ref} />;
}
