// The picture a Finding Life link shows when it is sent (lib/findingLifeCard),
// in English and Spanish: 1200x630, drawn in Chromium from the church's photo,
// colours and heading typeface, and kept in public/finding-life/.
//
//   node scripts/build-finding-life-card.mjs <spinnaker.woff2>
//
// The typeface is Spinnaker (SIL Open Font License), from @fontsource/spinnaker.
// Needs playwright, which is not one of the app's own packages.

import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = new URL("..", import.meta.url);
const data = async (url, type) => `data:${type};base64,${(await readFile(url)).toString("base64")}`;

const font = await data(process.argv[2], "font/woff2");
const lake = await data(new URL("public/finding-life/lake.webp", root), "image/webp");
const icon = await data(new URL("assets/og/icon.png", root), "image/png");

const CARDS = {
  en: { name: "Finding Life", line: "A message about purpose, life, and Jesus", size: 118 },
  es: { name: "Encuentra la vida", line: "Un mensaje sobre el propósito, la vida y Jesús", size: 92 },
};

const page = ({ name, line, size }) => `<!doctype html><style>
@font-face { font-family: Spin; src: url(${font}); }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; position: relative; overflow: hidden; color: #fff; font-family: Spin, sans-serif;
  background: linear-gradient(270deg, rgba(3,39,62,.94) 0%, rgba(5,66,100,.8) 48%, rgba(7,84,127,.12) 82%), url(${lake}) left center / cover; }
.bar { position: absolute; inset: auto 0 0 0; height: 18px; background: linear-gradient(90deg, #79dfe8, #2bb8c8 45%, #0cc4c6); }
.words { position: absolute; left: 500px; right: 64px; top: 0; bottom: 18px; display: flex; flex-direction: column; justify-content: center; }
h1 { font-weight: 400; font-size: ${size}px; line-height: 1.04; }
.rule { width: 120px; height: 6px; border-radius: 3px; margin: 30px 0 28px; background: #0cc4c6; }
.line { text-wrap: balance; font-size: 36px; line-height: 1.3; color: #8eeaf0; }
.foot { position: absolute; left: 500px; right: 64px; bottom: 52px; display: flex; align-items: center; gap: 14px; font-size: 25px; color: #e7f7f9; }
.foot img { width: 40px; height: 40px; border-radius: 10px; }
</style><div class="words"><h1>${name}</h1><div class="rule"></div><p class="line">${line}</p></div>
<div class="foot"><img src="${icon}">Communion</div><div class="bar"></div>`;

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [lang, card] of Object.entries(CARDS)) {
  await tab.setContent(page(card));
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({
    path: new URL(`public/finding-life/card-${lang}.jpg`, root).pathname,
    type: "jpeg",
    quality: 88,
  });
}
await browser.close();
