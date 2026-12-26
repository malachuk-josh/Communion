// The app's mark in each theme: the tab icon (64 px) and the icon an
// iPhone takes when the app is added to the Home Screen (180 px).
//
// Illuminated keeps the icon the app has always had (public/icons/icon-512.png);
// the other three are the same cross and open book, drawn here in their
// theme's colours. Run: node scripts/build-theme-icons.mjs
import sharp from "sharp";

const THEMES = {
  grey: { bg: ["#1b1c1f", "#101113"], cross: ["#f2f2f2", "#b9b9b9"], cover: "#9c9c9c", page: "#f1f1f1", line: "#6c6c6c" },
  light: { bg: ["#f6ecd4", "#e6d4ae"], cross: ["#a36c14", "#6c4508"], cover: "#80530d", page: "#fdf8ea", line: "#9a875f" },
  white: { bg: ["#ffffff", "#ffffff"], cross: ["#16171c", "#16171c"], cover: "#16171c", page: "#ffffff", line: "#55565c" },
};

const svg = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs>
<linearGradient id="b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.bg[0]}"/><stop offset="1" stop-color="${c.bg[1]}"/></linearGradient>
<linearGradient id="c" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.cross[0]}"/><stop offset="1" stop-color="${c.cross[1]}"/></linearGradient>
</defs>
<rect width="512" height="512" fill="url(#b)"/>
<rect x="241" y="110" width="30" height="165" rx="12" fill="url(#c)"/>
<rect x="188" y="157" width="136" height="31" rx="10" fill="url(#c)"/>
<path d="M109 290Q185 262 256 298Q327 262 403 290L403 400Q327 372 256 410Q185 372 109 400Z" fill="${c.cover}"/>
<path d="M122 298Q190 276 252 306L252 394Q190 364 122 388Z" fill="${c.page}"/>
<path d="M260 306Q322 276 390 298L390 388Q322 364 260 394Z" fill="${c.page}"/>
<g fill="none" stroke="${c.line}" stroke-width="7" stroke-linecap="round">
<path d="M146 316Q196 300 238 319"/><path d="M146 338Q196 322 238 341"/><path d="M146 360Q196 344 238 363"/>
<path d="M274 319Q316 300 366 316"/><path d="M274 341Q316 322 366 338"/><path d="M274 363Q316 344 366 360"/>
</g></svg>`;

const SIZES = [64, 180];
for (const size of SIZES) {
  await sharp("public/icons/icon-512.png").resize(size, size).png().toFile(`public/icons/theme/dark-${size}.png`);
}
for (const [name, colours] of Object.entries(THEMES)) {
  const big = await sharp(Buffer.from(svg(colours)), { density: 288 }).resize(1024, 1024).png().toBuffer();
  for (const size of SIZES) {
    await sharp(big).resize(size, size).png().toFile(`public/icons/theme/${name}-${size}.png`);
  }
}
console.log("theme icons written");
