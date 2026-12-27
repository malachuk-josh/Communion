import type { Metadata } from "next";
import SharedBarnabas from "@/components/BarnabasShare";
import { readShared } from "@/lib/barnabas";
import { fallbackLine, previewOf } from "@/lib/barnabasPreview";

type Props = { params: Promise<{ token: string }> };

/**
 * What the link says about itself when it is sent: the piece's own title, a
 * sentence on it, and a picture made for it (./card), in place of the app's
 * general card. A link that shares nothing keeps the app's own.
 */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { token } = await params;
  const shared = await readShared(token).catch(() => null);
  if (!shared) return {};
  const p = previewOf(shared);
  const description = [p.line || fallbackLine(p), `${p.made}.`, p.by].filter(Boolean).join(" ");
  const image = {
    // the number after the version is the picture's own design: raise it when
    // the picture changes, so an app holding the old one asks again
    url: `/shared/barnabas/${token}/card?v=${p.version}-2`,
    width: 1200,
    height: 630,
    alt: p.title,
  };
  return {
    title: `${p.title} · Communion`,
    description,
    openGraph: {
      title: p.title,
      description,
      type: "article",
      siteName: "Communion",
      url: `/shared/barnabas/${token}`,
      images: [image],
    },
    twitter: { card: "summary_large_image", title: p.title, description, images: [image] },
  };
}

export default async function SharedBarnabasPage({ params }: Props) {
  const { token } = await params;
  return <SharedBarnabas token={token} />;
}
