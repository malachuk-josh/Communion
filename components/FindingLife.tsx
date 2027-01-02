"use client";

// Finding Life: Mount Greylock Baptist Church's telling of the gospel, on a
// page of its own (words in lib/findingLife). It keeps the look of the page it
// comes from, the church's blues and turquoise and its lettering, in every one
// of the app's themes: it is one thing, handed from person to person, and
// should look the same to whoever opens it.

import { EB_Garamond, Spinnaker } from "next/font/google";
import Link from "next/link";
import { useEffect, useState } from "react";
import Icon from "@/components/Icon";
import ShareSheet from "@/components/ShareSheet";
import { verseAnchor, type CameFrom } from "@/lib/cameFrom";
import { CHURCH, FINDING_LIFE, findingLifeUrl, type TractVerse } from "@/lib/findingLife";
import { useI18n, type Lang } from "@/lib/i18n";
import { scrollToY, scrollY, scrollerTop, viewportH } from "@/lib/scroller";

const heading = Spinnaker({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--fl-heading",
});
// Every weight, in the one file they all share. Asked for 400 and 600 by name,
// Google now and then answers with an address the build cannot read, and the
// whole deployment fails.
const body = EB_Garamond({
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--fl-body",
});

/** A verse, whose reference opens it in The Word with the way back offered. */
function Verse({ verse, from }: { verse: TractVerse; from: CameFrom }) {
  const { b, c, v } = verse.at;
  return (
    <figure className="fl-verse" id={verseAnchor(verse.at)}>
      <blockquote>“{verse.text}”</blockquote>
      <figcaption>
        <Link href={`/?b=${b}&c=${c}&v=${v}&from=${from}`}>{verse.ref}</Link>
      </figcaption>
    </figure>
  );
}

const paragraphs = (list: string[]) => list.map((p) => <p key={p}>{p}</p>);

/** `lang`: the page of one language, from a link; otherwise the reader's own. */
export default function FindingLife({ lang: fixed }: { lang?: Lang }) {
  const { lang: mine } = useI18n();
  const lang = fixed ?? mine;
  const w = FINDING_LIFE[lang];
  const [sharing, setSharing] = useState(false);
  // back from The Word to this same page, whichever address it was read at
  const from: CameFrom = fixed === "es" ? "finding-life-es" : "finding-life";

  // Coming back from a verse, land on that verse and not at the top. The app
  // starts every new screen at its top over a few frames (lib/scroller), so
  // this waits for them, and gives way to a reader already scrolling.
  useEffect(() => {
    const verse = /^#(verse-[\d-]+)$/.exec(window.location.hash)?.[1];
    if (!verse) return;
    let frame = 0;
    let left = 4;
    const step = () => {
      if (left-- > 0) {
        frame = requestAnimationFrame(step);
        return;
      }
      const el = document.getElementById(verse);
      if (!el || scrollY() > 40) return;
      const box = el.getBoundingClientRect();
      scrollToY(scrollY() + box.top - scrollerTop() - Math.max(24, (viewportH() - box.height) / 3));
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, []);
  // the same gold button that brings people here from the home screen, with
  // the share symbol added: here it opens the share sheet
  const share = (
    <button type="button" className="share-pill" onClick={() => setSharing(true)}>
      <Icon name="cross" /> {w.share.title} <Icon name="share" />
    </button>
  );

  return (
    <article className={`fl ${heading.variable} ${body.variable}`} lang={lang}>
      <header className="fl-hero">
        <p className="fl-label">{w.kicker}</p>
        <h1>{w.title}</h1>
        <p>{w.lead}</p>
        {/* tap to play, with sound; only the still is fetched until then */}
        <figure className="fl-film">
          <video
            controls
            playsInline
            preload="none"
            poster="/finding-life/film-poster.jpg"
            aria-label={w.film}
          >
            <source src="/finding-life/film.mp4" type="video/mp4" />
          </video>
          <figcaption>{w.film}</figcaption>
        </figure>
        {share}
      </header>

      <section className="fl-photo fl-stars">
        <p className="fl-label">{w.questions.label}</p>
        <h2>{w.questions.heading}</h2>
        <ul className="fl-asks">
          {w.questions.list.map((q) => (
            <li key={q}>{q}</li>
          ))}
        </ul>
      </section>
      <section className="fl-plain">
        {paragraphs(w.questions.after)}
        <p className="fl-answer">{w.questions.answer}</p>
      </section>

      <section className="fl-tint">
        <p className="fl-label">{w.made.label}</p>
        <h2>{w.made.heading}</h2>
        {paragraphs(w.made.body)}
        <Verse verse={w.made.verse} from={from} />
      </section>

      <div className="fl-lake" aria-hidden />
      <section className="fl-plain">
        <p className="fl-label">{w.wrong.label}</p>
        <h2>{w.wrong.heading}</h2>
        {paragraphs(w.wrong.body)}
      </section>
      <section className="fl-band">
        <Verse verse={w.wrong.verse} from={from} />
      </section>

      <section className="fl-tint">
        <p className="fl-label">{w.news.label}</p>
        <h2>{w.news.heading}</h2>
        {paragraphs(w.news.body)}
      </section>
      <section className="fl-band">
        <Verse verse={w.news.verse} from={from} />
      </section>

      <div className="fl-tomb" aria-hidden />
      <section className="fl-plain">
        <p className="fl-label">{w.restored.label}</p>
        <h2>{w.restored.heading}</h2>
        <ol className="fl-steps">
          {w.restored.list.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <p className="fl-answer">{w.restored.after}</p>
      </section>

      <section className="fl-band fl-response">
        <p className="fl-label">{w.response.label}</p>
        <h2>{w.response.heading}</h2>
        {paragraphs(w.response.body)}
        <Verse verse={w.response.verse} from={from} />
        <div className="fl-prayer">
          <p className="fl-label">{w.faith.label}</p>
          <h3>{w.faith.heading}</h3>
          <p>{w.faith.body}</p>
          <blockquote>{paragraphs(w.faith.prayer)}</blockquote>
        </div>
      </section>

      <section className="fl-plain fl-help">
        <h2>{w.help.heading}</h2>
        <p>{w.help.body}</p>
        <address>
          <a href={CHURCH.site} target="_blank" rel="noreferrer">
            <strong>{CHURCH.name}</strong>
          </a>
          <br />
          {CHURCH.street}
          <br />
          {CHURCH.town}
          <br />
          <a href={CHURCH.tel}>{CHURCH.phone}</a>
        </address>
        <div className="fl-actions">
          <a className="fl-btn fl-btn-line" href={CHURCH.sms}>
            {w.help.text}
          </a>
          <a className="fl-btn fl-btn-line" href={CHURCH.visit} target="_blank" rel="noreferrer">
            {w.help.visit}
          </a>
        </div>
      </section>

      <footer className="fl-hero fl-pass">
        <h2>{w.share.prompt}</h2>
        {share}
      </footer>

      {sharing && (
        <ShareSheet
          onClose={() => setSharing(false)}
          page={{ ...w.share, name: w.name, url: findingLifeUrl(lang) }}
        />
      )}
    </article>
  );
}
