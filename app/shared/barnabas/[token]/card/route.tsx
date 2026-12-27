import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { readShared } from "@/lib/barnabas";
import { fallbackLine, previewOf } from "@/lib/barnabasPreview";

export const dynamic = "force-dynamic";

// The picture a shared devotional or sermon shows when its link is sent: its
// own title, what it is, a sentence on it, that it was built with Barnabas AI
// and who shared it, in the colours
// of the app's own link card. Open to whoever holds the link, like the page.

const SIZE = { width: 1200, height: 630 };
const GOLD = "#e3b45c";
const INK = "#d5d3e3";
const FAINT = "#9a98b4";

/** Cut at a word, with an ellipsis, so a long line ends cleanly. */
function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 24)).replace(/[\s,;:.—-]+$/, "")}…`;
}

let kept: Promise<{ medium: Buffer; regular: Buffer; icon: string }> | null = null;
function assets() {
  kept ??= Promise.all([
    readFile(join(process.cwd(), "assets/og/EBGaramond-500.woff")),
    readFile(join(process.cwd(), "assets/og/EBGaramond-400.woff")),
    readFile(join(process.cwd(), "assets/og/icon.png")),
  ]).then(([medium, regular, icon]) => ({
    medium,
    regular,
    icon: `data:image/png;base64,${icon.toString("base64")}`,
  }));
  return kept;
}

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const shared = await readShared(token);
  if (!shared) return new Response("Not found", { status: 404 });
  const p = previewOf(shared);
  const { medium, regular, icon } = await assets();

  const title = clip(p.title, 84);
  const size = title.length <= 22 ? 104 : title.length <= 38 ? 86 : title.length <= 58 ? 70 : 58;
  const line = clip(p.line || fallbackLine(p), size >= 86 ? 150 : 110);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "58px 72px 54px",
          background: "linear-gradient(118deg, #22245a 0%, #15163a 42%, #0b0c1c 100%)",
          fontFamily: "Garamond",
          color: INK,
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 30,
            letterSpacing: 5,
            textTransform: "uppercase",
            color: FAINT,
          }}
        >
          {clip(p.label, 52)}
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              fontSize: size,
              fontWeight: 500,
              lineHeight: 1.08,
              color: GOLD,
            }}
          >
            {title}
          </div>
          <div style={{ display: "flex", marginTop: 26, fontSize: 38, lineHeight: 1.3 }}>
            {line}
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(227, 180, 92, 0.28)",
            paddingTop: 26,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 32, color: INK }}>{p.made}</div>
            {p.by ? (
              <div style={{ display: "flex", marginTop: 4, fontSize: 26, color: FAINT }}>
                {clip(p.by, 44)}
              </div>
            ) : null}
          </div>
          <div style={{ display: "flex", alignItems: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={icon} width={58} height={58} alt="" style={{ borderRadius: 14 }} />
            <div style={{ display: "flex", marginLeft: 18, fontSize: 40, color: GOLD }}>
              Communion
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...SIZE,
      fonts: [
        { name: "Garamond", data: medium, weight: 500, style: "normal" },
        { name: "Garamond", data: regular, weight: 400, style: "normal" },
      ],
      // the address carries the piece's version, so a changed piece is asked
      // for afresh and this one can be kept a while
      headers: { "cache-control": "public, max-age=3600" },
    }
  );
}
