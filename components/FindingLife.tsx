"use client";

// Finding Life: Mount Greylock Baptist Church's telling of the gospel, on a
// page of its own (words in lib/findingLife). It keeps the look of the page it
// comes from, the church's blues and turquoise and its lettering, in every one
// of the app's themes: it is one thing, handed from person to person, and
// should look the same to whoever opens it.

import { EB_Garamond, Spinnaker } from "next/font/google";
import Link from "next/link";
import { useState } from "react";
import Icon from "@/components/Icon";
import ShareSheet from "@/components/ShareSheet";
import { CHURCH, FINDING_LIFE, findingLifeUrl, type TractVerse } from "@/lib/findingLife";
import { useI18n, type Lang } from "@/lib/i18n";

const heading = Spinnaker({
  weight: "400",
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--fl-heading",
});
const body = EB_Garamond({
  weight: ["400", "600"],
  subsets: ["latin"],
  display: "swap",
  preload: false,
  variable: "--fl-body",
});

function Verse({ verse }: { verse: TractVerse }) {
  const { b, c, v } = verse.at;
  return (
    <figure className="fl-verse">
      <blockquote>“{verse.text}”</blockquote>
      <figcaption>
        <Link href={`/?b=${b}&c=${c}&v=${v}`}>{verse.ref}</Link>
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
  const share = (
    <button type="button" className="fl-btn" onClick={() => setSharing(true)}>
      <Icon name="share" /> {w.share.button}
    </button>
  );

  return (
    <article className={`fl ${heading.variable} ${body.variable}`} lang={lang}>
      <header className="fl-hero">
        <p className="fl-label">{w.kicker}</p>
        <h1>{w.title}</h1>
        <p>{w.lead}</p>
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
        <Verse verse={w.made.verse} />
      </section>

      <div className="fl-lake" aria-hidden />
      <section className="fl-plain">
        <p className="fl-label">{w.wrong.label}</p>
        <h2>{w.wrong.heading}</h2>
        {paragraphs(w.wrong.body)}
      </section>
      <section className="fl-band">
        <Verse verse={w.wrong.verse} />
      </section>

      <section className="fl-tint">
        <p className="fl-label">{w.news.label}</p>
        <h2>{w.news.heading}</h2>
        {paragraphs(w.news.body)}
      </section>
      <section className="fl-band">
        <Verse verse={w.news.verse} />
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
        <Verse verse={w.response.verse} />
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
