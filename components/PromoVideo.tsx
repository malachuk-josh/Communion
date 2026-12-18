"use client";

// The promo film, where a newcomer might want it: the page a shared link
// opens, and About Communion. Tap to play, with sound; nothing but the
// poster is fetched until then, since most people here are on a phone.

import { useI18n } from "@/lib/i18n";

export default function PromoVideo() {
  const { t } = useI18n();
  return (
    <video
      className="get-video"
      controls
      playsInline
      preload="none"
      poster="/promo/communion-promo-poster.jpg"
      aria-label={t("get.video")}
    >
      <source src="/promo/communion-promo.mp4" type="video/mp4" />
    </video>
  );
}
