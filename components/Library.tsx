"use client";

// The Library: everything there is to read besides the Bible itself, in one
// place — the Bookshelf, the reading plans, the passages by topic, the
// Picture Bible, and the way to the maps. It was the long lower half of Home;
// Home is Today now (components/Today), and this has a tab of its own.
//
// One search runs over the names of all of it, so a reader who remembers
// "Enoch" or "Passion Week" does not have to know which shelf it is on.

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import Bookshelf from "@/components/Bookshelf";
import { PlansSection, TopicsSection } from "@/components/Discover";
import Icon, { type IconName } from "@/components/Icon";
import PictureShelf from "@/components/PictureShelf";
import { SHELF } from "@/lib/bookshelf";
import { isCustomPlanId } from "@/lib/customPlanTypes";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { PLANS } from "@/lib/plans";

interface Hit {
  icon: IconName;
  label: string;
  kind: string;
  href: string;
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

export default function Library() {
  const { lang, t } = useI18n();
  const [query, setQuery] = useState("");
  // the plan a reminder was about, if this page was opened by one
  const [openPlan, setOpenPlan] = useState<string | null>(null);

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("plan");
    if (wanted && (PLANS.some((p) => p.id === wanted) || isCustomPlanId(wanted))) {
      setOpenPlan(wanted);
    }
  }, []);

  const everything = useMemo<Hit[]>(
    () => [
      ...SHELF.map((book) => ({
        icon: "books" as IconName,
        label: book.title,
        kind: t("library.book"),
        href: `/bookshelf?b=${book.slug}`,
      })),
      ...PLANS.map((plan) => ({
        icon: "plan" as IconName,
        label: t(`plan.${plan.id}` as MessageKey),
        kind: t("library.plan"),
        href: `/library?plan=${plan.id}`,
      })),
      { icon: "picture", label: t("library.pictures"), kind: t("library.place"), href: "/pictures" },
      { icon: "compass", label: t("nav.maps"), kind: t("library.place"), href: "/maps" },
    ],
    // the names are in the reader's language
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang]
  );
  const asked = fold(query.trim());
  const hits = asked ? everything.filter((hit) => fold(hit.label).includes(asked)) : [];

  return (
    <div className="library">
      <h1 className="page-title">{t("nav.library")}</h1>
      <p className="subtitle">{t("library.subtitle")}</p>

      <label className="library-search">
        <Icon name="search" />
        <span className="sr-only">{t("library.search")}</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("library.search")}
        />
      </label>

      {asked ? (
        hits.length === 0 ? (
          <p className="cal-hint library-none">{t("library.none")}</p>
        ) : (
          <div className="library-hits">
            {hits.map((hit) => (
              // a plain link, so a plan's address is read afresh on arriving
              <a key={hit.href} className="glass search-result library-hit" href={hit.href}>
                <span className="ref">
                  <Icon name={hit.icon} /> {hit.label}
                </span>
                <small className="cal-label">{hit.kind}</small>
              </a>
            ))}
          </div>
        )
      ) : (
        <>
          <Bookshelf />
          <p className="cal-hint library-shelf-note">{t("library.shelfNote")}</p>
          <div id="plans">
            <PlansSection open={openPlan} />
          </div>
          <TopicsSection />
          <PictureShelf />
          <div className="today-links library-places">
            <Link className="glass card today-link" href="/maps">
              <strong>
                <Icon name="compass" /> {t("nav.maps")}
              </strong>
              <small>{t("library.mapsHint")}</small>
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
