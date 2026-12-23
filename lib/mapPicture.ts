"use client";

// A map as a picture: what is on the glass, as the reader has framed it, with
// its name over it and the app's under it.
//
// The map is an SVG dressed by the stylesheet, and an SVG drawn as an image
// brings no stylesheet with it. So a copy is made in which every element
// carries, written on itself, the look the stylesheet gave it; the shaded
// relief, which the copy could not fetch from inside an image, goes in as
// data. That copy is drawn on a canvas between a heading and a footer.

/** What the stylesheet decides and a drawing depends on. */
const PAINT = [
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-dashoffset",
  "stroke-linecap",
  "stroke-linejoin",
  "opacity",
  "display",
  "visibility",
  "font-size",
  "font-weight",
  "font-style",
  "letter-spacing",
  "text-anchor",
  "dominant-baseline",
  "paint-order",
  "mix-blend-mode",
  "vector-effect",
  "text-transform",
  "font-variant",
  "word-spacing",
];

const asData = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

const loaded = (src: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("the map could not be drawn"));
    img.src = src;
  });

/** The map on the glass as a picture standing alone, of the given size. */
async function standalone(
  svg: SVGSVGElement,
  width: number,
  height: number,
  view: number[]
): Promise<string> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const from = [svg, ...Array.from(svg.querySelectorAll<SVGElement>("*"))];
  const to = [copy, ...Array.from(copy.querySelectorAll<SVGElement>("*"))];
  // the two trees are the same shape, so the same place in each is the same element
  for (let i = 0; i < from.length && i < to.length; i++) {
    const look = getComputedStyle(from[i]);
    let css = "";
    for (const name of PAINT) {
      const value = look.getPropertyValue(name);
      if (value) css += `${name}:${value};`;
    }
    // the app's own faces are not inside the picture; the kind of face is
    const face = look.getPropertyValue("font-family");
    css += `font-family:${/serif/i.test(face) && !/sans/i.test(face.split(",")[0]) ? "Georgia, 'Times New Roman', serif" : "Helvetica, Arial, sans-serif"};`;
    to[i].setAttribute("style", css);
    to[i].removeAttribute("class");
  }
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("viewBox", view.join(" "));
  copy.setAttribute("width", String(width));
  copy.setAttribute("height", String(height));
  // the relief, carried in: a picture cannot go and fetch one
  for (const image of Array.from(copy.querySelectorAll("image"))) {
    const href = image.getAttribute("href");
    if (!href || href.startsWith("data:")) continue;
    try {
      const got = await fetch(href);
      if (!got.ok) throw new Error(String(got.status));
      image.setAttribute("href", await asData(await got.blob()));
    } catch {
      image.remove(); // the flat map, as on a phone that never fetched it
    }
  }
  const text = new XMLSerializer().serializeToString(copy);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
}

export interface MapPictureAsk {
  svg: SVGSVGElement;
  title: string;
  subtitle?: string;
  /** the page's ground and ink, so the picture is of the theme being read in */
  ground: string;
  ink: string;
  accent: string;
}

const W = 1080;
const HEAD = 170;
const FOOT = 96;

export async function mapPicture(ask: MapPictureAsk): Promise<HTMLCanvasElement> {
  // What is framed, less whatever of it lies off the edge of the map: on the
  // glass that part is behind the card of words, in a picture it is a blank.
  const box = ask.svg.viewBox.baseVal;
  let [x, y, w, h] = [box.x, box.y, box.width, box.height];
  const ground = ask.svg.querySelector("image");
  const gw = Number(ground?.getAttribute("width"));
  const gh = Number(ground?.getAttribute("height"));
  if (gw > 0 && gh > 0) {
    const x1 = Math.max(x, 0);
    const y1 = Math.max(y, 0);
    const x2 = Math.min(x + w, gw);
    const y2 = Math.min(y + h, gh);
    if (x2 - x1 > 1 && y2 - y1 > 1) [x, y, w, h] = [x1, y1, x2 - x1, y2 - y1];
  }
  const mapH = Math.round((W * h) / w);
  const src = await standalone(ask.svg, W, mapH, [x, y, w, h]);
  const img = await loaded(src);
  // some phones hand back an image whose own pictures are not in it yet
  await img.decode?.().catch(() => {});

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = HEAD + mapH + FOOT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.fillStyle = ask.ground;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, HEAD, W, mapH);

  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = ask.ink;
  let size = 56;
  ctx.font = `600 ${size}px Georgia, "Times New Roman", serif`;
  while (ctx.measureText(ask.title).width > W * 0.88 && size > 30) {
    size -= 2;
    ctx.font = `600 ${size}px Georgia, "Times New Roman", serif`;
  }
  ctx.fillText(ask.title, W / 2, ask.subtitle ? 84 : 104);
  if (ask.subtitle) {
    ctx.fillStyle = ask.accent;
    ctx.font = `600 26px Helvetica, Arial, sans-serif`;
    ctx.fillText(ask.subtitle.toUpperCase().split("").join("\u200a\u200a"), W / 2, 132);
  }
  ctx.fillStyle = ask.ink;
  ctx.font = `600 32px Georgia, "Times New Roman", serif`;
  ctx.fillText("Communion", W / 2, HEAD + mapH + 60);
  return canvas;
}
