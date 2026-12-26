"use client";

// The app's icon in the reader's theme: the one in the browser tab, and the
// one an iPhone takes when the app is added to the Home Screen.
//
// The tab icon follows the theme as it changes. The Home Screen icon is read
// by iOS once, at the moment of adding, so it is the theme in use then and
// stays that way. Android takes its icon from the manifest, which is one
// file for everybody, and is left alone. Drawn by scripts/build-theme-icons.mjs.

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { useDocumentTheme } from "@/lib/theme";

function point(link: HTMLLinkElement, href: string) {
  if (link.getAttribute("href") === href) return;
  link.setAttribute("href", href);
  link.setAttribute("type", "image/png");
}

export default function ThemeIcons() {
  const theme = useDocumentTheme();
  const pathname = usePathname();

  useEffect(() => {
    const base = `/icons/theme/${theme}`;
    const set = () => {
      document.head
        .querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]')
        .forEach((link) => {
          link.setAttribute("sizes", "64x64");
          point(link, `${base}-64.png`);
        });
      document.head
        .querySelectorAll<HTMLLinkElement>('link[rel="apple-touch-icon"]')
        .forEach((link) => {
          link.setAttribute("sizes", "180x180");
          point(link, `${base}-180.png`);
        });
    };
    set();
    // the page's own links can be written again as pages change
    const watch = new MutationObserver(set);
    watch.observe(document.head, { childList: true });
    return () => watch.disconnect();
  }, [theme, pathname]);

  return null;
}
