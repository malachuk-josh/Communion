import type { Metadata } from "next";
import { CHURCH, FINDING_LIFE, findingLifePath } from "@/lib/findingLife";
import type { Lang } from "@/lib/i18n";

/**
 * What a sent Finding Life link shows. The pictures are made by
 * scripts/build-finding-life-card.mjs; raise the number when one changes, so
 * an app holding the old one asks again.
 */
export function findingLifeMetadata(lang: Lang): Metadata {
  const { name, card } = FINDING_LIFE[lang];
  const image = {
    url: `/finding-life/card-${lang}.jpg?v=1`,
    width: 1200,
    height: 630,
    alt: card.alt,
  };
  return {
    title: `${name} · ${CHURCH.name}`,
    description: card.description,
    openGraph: {
      title: name,
      description: card.description,
      type: "article",
      siteName: "Communion",
      url: findingLifePath(lang),
      locale: lang === "es" ? "es_US" : "en_US",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: name,
      description: card.description,
      images: [image],
    },
  };
}
