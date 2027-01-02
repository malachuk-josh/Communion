import type { Metadata, Viewport } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { LanguageProvider } from "@/lib/i18n";
import { ReadingProvider } from "@/lib/reading";
import { AccountProvider } from "@/lib/account";
import Nav from "@/components/Nav";
import PullToRefresh from "@/components/PullToRefresh";
import ViewportInsets from "@/lib/viewport";
import PushPrompt from "@/components/PushPrompt";
import VotdPrompt from "@/components/VotdPrompt";
import ThemeIcons from "@/components/ThemeIcons";
import ThemePrompt from "@/components/ThemePrompt";
import InstallWatch from "@/components/InstallWatch";
import Welcome from "@/components/Welcome";
import OfflineReady from "@/components/OfflineReady";
import ActingAs from "@/components/ActingAs";
import BarnabasHost from "@/components/BarnabasHost";
import PageBoundary from "@/components/ErrorBoundary";
import "./globals.css";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Communion — Read the Word. Study the Word.",
  description:
    "A Bible app for reading and studying the Word: Scripture in multiple translations and languages, the Hebrew and Greek behind it, a journal and reading plans. John 1:1.",
  openGraph: {
    title: "Communion",
    description: "Read the Word. Study the Word.",
    images: ["/og.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "Communion",
    description: "Read the Word. Study the Word.",
    images: ["/og.png"],
  },
  appleWebApp: {
    capable: true,
    title: "Communion",
    // transparent status bar: the app's live background paints the strip,
    // so it follows theme switches instead of freezing at launch
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  // no pinch zoom: the reader has its own text-size controls, and accidental
  // zoom is far more common than intentional on a home-screen app
  maximumScale: 1,
  userScalable: false,
  // extend the page under the status bar so the strip above the header is
  // painted by the app's own background in every theme
  viewportFit: "cover",
  // Safari has always resized only the visual viewport when the keyboard
  // opens, and Chrome for Android has done the same since 108. Saying so
  // pins Firefox 132+ and anything later to that one model, so
  // lib/viewport.tsx has a single behaviour to measure instead of two.
  interactiveWidget: "resizes-visual",
};

const clerkEnabled = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const app = (
    <html lang="en">
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html:
              // storage access itself can throw where it is blocked by
              // policy, so the read sits inside its own try and the theme
              // falls back to the default rather than taking the page down.
              // The default is White for somebody new; a reader who was here
              // before it, and never chose, keeps the Grey they were shown
              // and is offered White once (components/ThemePrompt)
              'var t,w=null;try{t=localStorage.getItem("communion.theme");w=localStorage.getItem("communion.welcomed")}catch(e){t=null}try{if(t!=="dark"&&t!=="light"&&t!=="white"&&t!=="grey"){t=w==="1"?"grey":"white";try{localStorage.setItem("communion.theme",t);if(t==="white")localStorage.setItem("communion.themeAsked","1")}catch(e){}}if(t!=="dark")document.documentElement.dataset.theme=t;var m=document.querySelector(\'meta[name="theme-color"]\');if(m)m.setAttribute("content",t==="light"?"#f3e8cf":t==="white"?"#ffffff":t==="grey"?"#000000":"#0b0d1a")}catch(e){}' +
              // preview only: /?glass=plain keeps The Word's page plain
              'try{var g=new URLSearchParams(location.search).get("glass");if(g)localStorage.setItem("communion.glass",g);if(localStorage.getItem("communion.glass")==="plain")document.documentElement.dataset.glass="plain"}catch(e){}',
          }}
        />
        <LanguageProvider>
          <AccountProvider>
          <ReadingProvider>
            <ViewportInsets />
            <div className="bg-scene" aria-hidden />
            <PullToRefresh />
            <Nav />
            {/* The page scrolls; the document does not. See lib/scroller.
                The header is above this and the bottom bar is below it, so
                neither is part of the scroll — which is the whole point.

                Not position:fixed, deliberately: a positioned overflow
                ancestor becomes the containing block for fixed descendants
                and clips them to itself, and every modal in the app is a
                fixed overlay rendered inside the page. Sized by the flex
                column on <body> instead, so it clips nothing. */}
            <div id="app-scroll" className="app-scroll">
              {/* Around the page, not the document: a broken screen must not
                  take the nav bar with it, or there is no way off it. */}
              <main className="page">
                <PageBoundary>{children}</PageBoundary>
              </main>
            </div>
            <ActingAs />
            {/* Barnabas's conversation, kept above the pages so it carries
                on while he moves the app from one screen to another */}
            <BarnabasHost />
            <Welcome />
            <PushPrompt />
            <VotdPrompt />
            <ThemePrompt />
            <ThemeIcons />
            <InstallWatch />
            <OfflineReady />
          </ReadingProvider>
          </AccountProvider>
        </LanguageProvider>
      </body>
    </html>
  );

  return clerkEnabled ? <ClerkProvider>{app}</ClerkProvider> : app;
}
