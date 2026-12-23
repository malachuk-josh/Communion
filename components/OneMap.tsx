"use client";

// One map (a preview of an idea): a single ground, opened on Jerusalem, and
// everything the atlas knows laid over it by switches — the ages along a
// timeline, the realms of an age, the journeys, today's borders.
//
// The ages and journeys were each drawn on the window that suits them, in
// that window's own units. Here they are all put on one window, so each is
// carried across by way of longitude and latitude (the same projection the
// build scripts use: components/ChapterMap, project).

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  MapViewer,
  checkedBase,
  regionsOf,
  useMapNow,
  type Base,
  type ChapterMapData,
  type EraLayer,
  type Eras,
  type MapRegion,
  type Realm,
  type View,
  type Way,
} from "@/components/ChapterMap";
import Icon from "@/components/Icon";
import PlaceCard, { type TappedPlace } from "@/components/PlaceCard";
import { loadAtlas, mapHref, type Atlas } from "@/lib/atlas";
import { loadEraStory, type EraStory } from "@/lib/eraStory";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { load } from "@/lib/mapData";

/** The one ground: Rome to Persia, the Black Sea to the Nile. */
const GROUND = "mediterranean";
const JERUSALEM = "a15257a";

/** Each window's edges [west, south, east, north]; every one is 1000 wide. */
const EDGES: Record<string, [number, number, number, number]> = {
  "asia-minor": [25.4, 36.2, 31.6, 40.6],
  "egypt-sinai": [29.4, 26.8, 36.6, 32.6],
  levant: [33.6, 29.3, 36.9, 33.9],
  mediterranean: [8, 26.5, 50.5, 45.5],
  "near-east": [25, 23.5, 50.5, 42.5],
  world: [-12, 4, 80, 50],
};

/** From one window's units to the ground's. */
function carrier(from: string): (x: number, y: number) => [number, number] {
  const a = EDGES[from];
  const b = EDGES[GROUND];
  if (!a || from === GROUND) return (x, y) => [x, y];
  const ka = Math.cos((((a[1] + a[3]) / 2) * Math.PI) / 180);
  const sa = 1000 / ((a[2] - a[0]) * ka);
  const kb = Math.cos((((b[1] + b[3]) / 2) * Math.PI) / 180);
  const sb = 1000 / ((b[2] - b[0]) * kb);
  return (x, y) => {
    const lon = a[0] + x / (ka * sa);
    const lat = a[3] - y / sa;
    return [
      Number(((lon - b[0]) * kb * sb).toFixed(1)),
      Number(((b[3] - lat) * sb).toFixed(1)),
    ];
  };
}

/** An outline's points, carried across: "M1 2L3 4Z" stays that shape. */
const carryPath = (d: string, to: (x: number, y: number) => [number, number]) =>
  d.replace(/(-?\d+(?:\.\d+)?)[ ,]+(-?\d+(?:\.\d+)?)/g, (_m, x, y) => to(Number(x), Number(y)).join(" "));

const carryWay = (w: Way, to: (x: number, y: number) => [number, number]): Way => ({
  ...w,
  p: w.p.map(([x, y]) => to(x, y)),
});

interface Age {
  id: string;
  from?: number;
  to?: number;
}

/** "2100–1876 BC", "5 BC – AD 30" */
function years(age: Age, es: boolean): string {
  if (age.from === undefined || age.to === undefined) return "";
  const bc = es ? "a. C." : "BC";
  const ad = es ? "d. C." : "AD";
  const { from, to } = age;
  if (from < 0 && to < 0) return `${-from}–${-to} ${bc}`;
  if (from < 0) return es ? `${-from} ${bc} – ${to} ${ad}` : `${-from} ${bc} – ${ad} ${to}`;
  return es ? `${from}–${to} ${ad}` : `${ad} ${from}–${to}`;
}

/** The crop that holds some points, with room about them. */
function frameOf(points: [number, number][], base: Base): View {
  const on = points.filter(([x, y]) => x >= 0 && y >= 0 && x <= base.width && y <= base.height);
  if (on.length === 0) return [0, 0, base.width, base.height];
  const xs = on.map((q) => q[0]);
  const ys = on.map((q) => q[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const least = base.width / 9;
  const w = Math.max(least, (x1 - x0) * 1.3);
  const h = Math.max(least * 0.75, (y1 - y0) * 1.3);
  return [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h];
}

export default function OneMap({ onClose }: { onClose: () => void }) {
  const { lang, t } = useI18n();
  const [base, setBase] = useState<Base | null | undefined>(undefined);
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [names, setNames] = useState<Eras>({});
  const [ages, setAges] = useState<Age[]>([]);
  const [story, setStory] = useState<EraStory | null>(null);
  const [card, setCard] = useState<TappedPlace | null>(null);
  const [mounted, setMounted] = useState(false);

  // the switches
  const [open, setOpen] = useState(true);
  const [timeline, setTimeline] = useState(true);
  const [realmsOn, setRealmsOn] = useState(true);
  const [journeysOn, setJourneysOn] = useState(false);
  const [age, setAge] = useState<string | null>(null);
  const [journey, setJourney] = useState<string | null>(null);
  const [trip, setTrip] = useState(0);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    let live = true;
    Promise.all([
      load<Base | null>(`/maps/base/${GROUND}.json`, null).then(checkedBase),
      loadAtlas(),
      load<Eras>("/maps/eras.json", {}),
      load<{ eras?: Age[] } | null>("/maps/timeline.json", null),
    ]).then(([b, a, e, tl]) => {
      if (!live) return;
      setBase(b);
      setAtlas(a);
      setNames(e && typeof e === "object" ? e : {});
      const known = new Set((a?.eras ?? []).map((x) => x.id));
      setAges((tl?.eras ?? []).filter((x) => x && known.has(x.id)));
    });
    return () => {
      live = false;
    };
  }, []);

  // the realms of the chosen age come with its story
  useEffect(() => {
    let live = true;
    setStory(null);
    if (age) loadEraStory(age).then((s) => live && setStory(s));
    return () => {
      live = false;
    };
  }, [age]);

  const { now, toggleNow, modern } = useMapNow(base ?? null);

  /** opened on Jerusalem: the land about it, not the whole of the ground */
  const home = useMemo((): View | null => {
    if (!base) return null;
    const site = base.sites.find((s) => s[5] === JERUSALEM);
    const [cx, cy] = site ? [site[1], site[2]] : [base.width * 0.64, base.height * 0.72];
    const w = base.width / 4.2;
    const h = w * 1.25;
    return [cx - w / 2, cy - h / 2, w, h];
  }, [base]);

  const eraBase = atlas?.eras.find((e) => e.id === age)?.base;

  /** every journey, on the ground, with the age it belongs to */
  const roads = useMemo(
    () =>
      (atlas?.journeys ?? []).map((j) => {
        const to = carrier(j.base);
        return { id: j.id, era: j.era, legs: j.legs.map((l) => carryWay(l, to)) };
      }),
    [atlas]
  );
  const listed = useMemo(() => (age ? roads.filter((r) => r.era === age) : roads), [roads, age]);

  const realms = useMemo((): Realm[] => {
    if (!story || !eraBase || !realmsOn) return [];
    const to = carrier(eraBase);
    return story.lands
      .filter((l) => story.show.includes(l.id))
      .map((l) => {
        const at =
          Number.isFinite(l.x) && Number.isFinite(l.y) ? to(l.x as number, l.y as number) : null;
        return { ...l, d: carryPath(l.d, to), ...(at ? { x: at[0], y: at[1] } : {}) };
      });
  }, [story, eraBase, realmsOn]);

  const layer = useMemo((): EraLayer => {
    // an age's journeys are few enough to show faint and choose from; all
    // twenty-two at once would be a knot over Galilee, so with no age chosen
    // only the one picked is drawn
    const shown = journeysOn ? (age ? listed : listed.filter((r) => r.id === journey)) : [];
    return {
      realms,
      trails: shown,
      trail: journeysOn ? journey : null,
      ways: [],
      key: `${age ?? "all"}:${journey ?? ""}:${trip}`,
      lit: false,
    };
  }, [realms, journeysOn, listed, journey, age, trip]);

  const data = useMemo(
    (): ChapterMapData | null =>
      base && home ? { base: GROUND, era: age ?? "", focus: home, places: [] } : null,
    [base, home, age]
  );

  const regions = useMemo((): MapRegion[] => {
    if (!base || !data) return [];
    // the whole ground counts, wherever the reader has gone on it
    const own = regionsOf(base, { ...data, focus: [0, 0, base.width, base.height] }, names, lang);
    const named = realms
      .filter((r) => r.en && r.es && Number.isFinite(r.x) && Number.isFinite(r.y))
      .map((r) => ({ en: r.en!, es: r.es!, x: r.x!, y: r.y! }));
    const taken = new Set(named.map((r) => r.en));
    return [...own.filter((r) => !taken.has(r.en)), ...named];
  }, [base, data, names, lang, realms]);

  /** where the map goes when a switch is thrown */
  const frame = useMemo(() => {
    if (!base || !home || trip === 0) return null;
    const key = `${age ?? "all"}:${journey ?? ""}:${trip}`;
    const road = journeysOn ? roads.find((r) => r.id === journey) : undefined;
    if (road) {
      return { focus: frameOf(road.legs.flatMap((l) => l.p), base), above: true, key };
    }
    if (age && eraBase) {
      // the window the age was drawn on is where it happened
      const to = carrier(eraBase);
      const h = (1000 * (EDGES[eraBase][3] - EDGES[eraBase][1])) /
        ((EDGES[eraBase][2] - EDGES[eraBase][0]) *
          Math.cos((((EDGES[eraBase][1] + EDGES[eraBase][3]) / 2) * Math.PI) / 180));
      return { focus: frameOf([to(0, 0), to(1000, h)], base), above: true, key };
    }
    return { focus: home, above: true, key };
  }, [base, home, trip, age, eraBase, journey, journeysOn, roads]);

  if (!mounted) return null;
  if (base === undefined || !data || !home) {
    return createPortal(
      <div className="map-full" role="dialog" aria-modal="true" aria-label={t("maps.title")}>
        <div className="map-full-bar">
          <div className="map-full-title">
            <p className="mp-era">{base === undefined ? t("common.loading") : t("maps.failed")}</p>
          </div>
          <div className="map-full-tools">
            <button type="button" className="lex-close" onClick={onClose} aria-label={t("search.close")}>
              ✕
            </button>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  const es = lang === "es";
  const chosen = ages.find((a) => a.id === age);
  const pickAge = (id: string | null) => {
    setAge(id);
    setJourney(null);
    setTrip((n) => n + 1);
  };
  const pickJourney = (id: string | null) => {
    setJourney(id);
    if (id) setJourneysOn(true);
    setTrip((n) => n + 1);
  };

  const panel = (
    <div className={`glass map-about one-panel${open ? " open" : ""}`}>
      <button type="button" className="map-about-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Icon name="globe" /> {t("one.layers")}
        <span className={`bn-caret${open ? " open" : ""}`} aria-hidden>
          ⌃
        </span>
      </button>
      {open && (
        <div className="map-about-body one-body">
          {/* the switches: what is laid over the ground */}
          <div className="one-row" role="group" aria-label={t("one.layers")}>
            {(
              [
                ["timeline", timeline, () => setTimeline(!timeline), "clock"],
                ["journeys", journeysOn, () => { setJourneysOn(!journeysOn); setTrip((n) => n + 1); }, "runner"],
                ["realms", realmsOn, () => setRealmsOn(!realmsOn), "crown"],
                ["today", now, toggleNow, "globe"],
              ] as const
            ).map(([id, on, flip]) => (
              <button
                key={id}
                type="button"
                role="switch"
                aria-checked={on}
                className={`chip one-switch${on ? " chip-active" : ""}`}
                onClick={flip}
              >
                {t(`one.${id}` as MessageKey)}
              </button>
            ))}
          </div>

          {timeline && (
            <div className="one-strip" role="group" aria-label={t("one.timeline")}>
              <button
                type="button"
                className={`one-age${age === null ? " on" : ""}`}
                onClick={() => pickAge(null)}
              >
                <span className="one-age-name">{t("one.allTime")}</span>
                <span className="one-age-years">{t("one.allTimeYears")}</span>
              </button>
              {ages.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={`one-age${age === a.id ? " on" : ""}`}
                  onClick={() => pickAge(a.id)}
                >
                  <span className="one-age-name">{t(`one.age.${a.id}` as MessageKey)}</span>
                  <span className="one-age-years">{years(a, es)}</span>
                </button>
              ))}
            </div>
          )}

          {journeysOn && (
            <div className="one-strip one-roads" role="group" aria-label={t("one.journeys")}>
              {listed.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className={`chip${journey === r.id ? " chip-active" : ""}`}
                  onClick={() => pickJourney(journey === r.id ? null : r.id)}
                >
                  {t(`map.journey.${r.id}` as MessageKey)}
                </button>
              ))}
              {listed.length === 0 && <span className="cal-hint">{t("one.noJourneys")}</span>}
            </div>
          )}

          {/* what is chosen, and the way into its telling */}
          {journeysOn && journey ? (
            <div className="one-told">
              <p>{t(`map.journeyAbout.${journey}` as MessageKey)}</p>
              <Link className="btn btn-sm btn-primary" href={mapHref({ kind: "journey", id: journey })}>
                <Icon name="runner" /> {t("maps.playJourney")}
              </Link>
            </div>
          ) : chosen ? (
            <div className="one-told">
              <p>{t(`map.eraAbout.${chosen.id}` as MessageKey)}</p>
              <Link className="btn btn-sm btn-primary" href={mapHref({ kind: "era", id: chosen.id })}>
                {t("one.playAge")}
              </Link>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );

  return (
    <>
      {createPortal(
        <MapViewer
          base={base!}
          data={data}
          focus={home}
          regions={regions}
          onClose={onClose}
          onPlace={setCard}
          modern={modern}
          now={now}
          onNow={toggleNow}
          title={chosen ? t(`map.era.${chosen.id}` as MessageKey) : t("one.title")}
          subtitle={
            journeysOn && journey
              ? t(`map.journey.${journey}` as MessageKey)
              : chosen
                ? years(chosen, es)
                : t("one.subtitle")
          }
          resetLabel={t("maps.reset")}
          actions={
            <Link className="chip" href="/maps?list=1">
              <Icon name="book" /> {t("one.lists")}
            </Link>
          }
          about={panel}
          fitAbove
          layer={layer}
          onTrail={(id) => pickJourney(id)}
          frame={frame}
        />,
        document.body
      )}
      {card && (
        <PlaceCard
          place={card}
          bookNr={0}
          chapter={0}
          onClose={() => setCard(null)}
          onGoToVerse={() => {}}
          onGoToRef={() => {}}
        />
      )}
    </>
  );
}
