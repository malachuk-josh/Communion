"use client";

// Which theme is on, read from the page itself and kept in step with it.
//
// Two controls change the theme — the button in the header and the four in
// Settings — and each used to read the page once, when it appeared. Change it
// with one and the other went on showing the theme from before, so the header
// button could picture the theme you were already in. The page's own
// attribute is the one answer both can watch.

import { useEffect, useState } from "react";
import { writeLocal } from "@/lib/storage";

export type Theme = "dark" | "light" | "grey" | "white";

function read(): Theme {
  const current = document.documentElement.dataset.theme;
  return current === "light" || current === "grey" || current === "white"
    ? current
    : "dark";
}

export function useDocumentTheme(): Theme {
  const [theme, setTheme] = useState<Theme>("dark");
  useEffect(() => {
    setTheme(read());
    const watch = new MutationObserver(() => setTheme(read()));
    watch.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => watch.disconnect();
  }, []);
  return theme;
}

/** What the phone's own bar is painted to sit with each theme. */
const BAR: Record<Theme, string> = {
  dark: "#0b0d1a",
  grey: "#000000",
  light: "#f3e8cf",
  white: "#ffffff",
};

/** Put a theme on, and keep it for next time. */
export function applyTheme(next: Theme): void {
  if (next === "dark") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = next;
  writeLocal("communion.theme", next);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", BAR[next]);
}
