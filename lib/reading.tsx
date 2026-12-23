"use client";

// Shares the reader's current position with the sticky nav header, and lets
// the header drive the reader: the passage chip opens the control sheet, the
// ✦ button turns study mode on. Study mode lives here rather than in Reader
// because both the header and the reader read and write it.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { readLocal, writeLocal } from "@/lib/storage";

/** Fired the instant before study mode flips, while the old layout still stands. */
export const STUDY_WILL_CHANGE = "communion:study-will-change";

export interface ReadingPosition {
  bookNr: number;
  chapter: number;
}

interface ReadingContextValue {
  position: ReadingPosition | null;
  setPosition: (position: ReadingPosition) => void;
  panelOpen: boolean;
  setPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
  study: boolean;
  toggleStudy: () => void;
  /** on or off outright, for when a rule decides rather than a tap */
  setStudyMode: (on: boolean) => void;
}

const ReadingContext = createContext<ReadingContextValue>({
  position: null,
  setPosition: () => {},
  panelOpen: false,
  setPanelOpen: () => {},
  study: false,
  toggleStudy: () => {},
  setStudyMode: () => {},
});

export function ReadingProvider({ children }: { children: React.ReactNode }) {
  const [position, setPosition] = useState<ReadingPosition | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [study, setStudy] = useState(false);
  /** the same answer, readable from a callback without a stale closure */
  const studyRef = useRef(false);

  // Study mode is gone: its tools are on the card a tap on a verse raises
  // (components/VerseSheet), in the one way of reading there is now. The
  // switch stays in the shape of things so nothing that asks falls over, and
  // a reader who left it on last time is simply reading.

  const setStudyMode = useCallback((on: boolean) => {
    void on; // nothing to turn on
  }, []);

  const toggleStudy = useCallback(
    () => setStudyMode(!studyRef.current),
    [setStudyMode]
  );

  const value = useMemo(
    () => ({
      position,
      setPosition,
      panelOpen,
      setPanelOpen,
      study,
      toggleStudy,
      setStudyMode,
    }),
    [position, panelOpen, study, toggleStudy, setStudyMode]
  );
  return (
    <ReadingContext.Provider value={value}>{children}</ReadingContext.Provider>
  );
}

export function useReading(): ReadingContextValue {
  return useContext(ReadingContext);
}

