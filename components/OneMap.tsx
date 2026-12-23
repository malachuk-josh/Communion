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
import { useRouter } from "next/navigation";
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
  type Patch,
  type Place,
  type Realm,
  type View,
  type Way,
} from "@/components/ChapterMap";
import Icon from "@/components/Icon";
import PlaceCard, { type Places, type TappedPlace } from "@/components/PlaceCard";
import { PassageWords, usePassage } from "@/components/VersePop";
import { loadAtlas, type Atlas } from "@/lib/atlas";
import { BOOKS } from "@/lib/bible";
import {
  loadEraStory,
  loadJourneyStory,
  stepWays,
  type EraStory,
  type JourneyStory,
} from "@/lib/eraStory";
import { useI18n, type MessageKey } from "@/lib/i18n";
import { load } from "@/lib/mapData";

/** The one ground: Spain to India, Ethiopia to the Black Sea — the widest drawn. */
const GROUND = "world";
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
      Number(((lon - b[0]) * kb * sb).toFixed(2)),
      Number(((b[3] - lat) * sb).toFixed(2)),
    ];
  };
}

/** The closer drawings, tightest first: each laid over its part of the ground. */
const CLOSER = ["levant", "asia-minor", "egypt-sinai", "near-east", "mediterranean"];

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
  const least = base.width / 40;
  const w = Math.max(least, (x1 - x0) * 1.3);
  const h = Math.max(least * 0.75, (y1 - y0) * 1.3);
  return [(x0 + x1) / 2 - w / 2, (y0 + y1) / 2 - h / 2, w, h];
}

/** A stop's verse, in the small card the story is told in. */
function StopVerse({ at }: { at: [number, number, number] }) {
  const { t } = useI18n();
  const verse = useMemo(() => ({ text: "", b: at[0], c: at[1], v: at[2] }), [at[0], at[1], at[2]]); // eslint-disable-line react-hooks/exhaustive-deps
  const { text, missing, label, translation } = usePassage(verse);
  return (
    <>
      {missing ? (
        <p className="cal-hint">{t("shelf.verseOffline")}</p>
      ) : text ? (
        <p>
          <PassageWords text={text} />
        </p>
      ) : (
        <div className="skeleton bk-pop-wait" />
      )}
      <Link className="one-ref" href={`/?b=${at[0]}&c=${at[1]}&v=${at[2]}`}>
        <Icon name="book" /> {label} <span className="bk-pop-tr">{translation}</span>
      </Link>
    </>
  );
}

export interface OneStart {
  era?: string;
  journey?: string;
  step?: number;
  /** a place asked for by its id: lit, framed, its card open */
  place?: string;
  /** a chapter's own map: its places, and its part of a journey */
  chapter?: [number, number];
}

/** What a place or a chapter asked for puts on the ground, until the reader moves on. */
interface Subject {
  title: string;
  places: Place[];
  route?: ChapterMapData["route"];
  focus: View;
}

export default function OneMap({
  start,
  onClose,
  onVerse,
}: {
  start?: OneStart;
  /** opened over a page (the reader's Context): ✕ closes it, and it covers the tab bar */
  onClose?: () => void;
  /** a verse of the chapter it was opened from, chosen on a place's card */
  onVerse?: (verse: number) => void;
}) {
  const { lang, t } = useI18n();
  const router = useRouter();
  const [base, setBase] = useState<Base | null | undefined>(undefined);
  const [atlas, setAtlas] = useState<Atlas | null>(null);
  const [names, setNames] = useState<Eras>({});
  const [ages, setAges] = useState<Age[]>([]);
  const [story, setStory] = useState<EraStory | null>(null);
  const [jstory, setJstory] = useState<JourneyStory | null>(null);
  const [card, setCard] = useState<TappedPlace | null>(null);
  const [mounted, setMounted] = useState(false);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [patches, setPatches] = useState<Patch[]>([]);

  // The closer drawings, fetched once the map is up and put into the
  // ground's units; until they come, and for any that does not, the ground
  // is simply as coarse there as it was.
  useEffect(() => {
    let live = true;
    Promise.all(
      CLOSER.map((id) => load<Base | null>(`/maps/base/${id}.json`, null).then(checkedBase))
    ).then((all) => {
      if (!live) return;
      const out: Patch[] = [];
      all.forEach((b, i) => {
        const id = CLOSER[i];
        if (!b || !EDGES[id]) return;
        const to = carrier(id);
        const [x0, y0] = to(0, 0);
        const [x1, y1] = to(b.width, b.height);
        out.push({
          id,
          rect: [x0, y0, x1 - x0, y1 - y0],
          land: b.land.map((d) => carryPath(d, to)),
          lakes: b.lakes.map((d) => carryPath(d, to)),
          rivers: b.rivers.map((d) => carryPath(d, to)),
          terrain: (b.terrain ?? []).map((t) => ({
            n: t.n,
            k: t.k,
            d: t.d.map((d) => carryPath(d, to)),
          })),
          sites: b.sites.map((s) => {
            const [x, y] = to(s[1], s[2]);
            return [s[0], x, y, s[3], s[4], s[5]];
          }),
        });
      });
      setPatches(out);
      // their hills, asked for ahead of need, one after another, so that
      // coming in close finds them there rather than waiting on them
      (async () => {
        for (const p of out) {
          if (!live) return;
          await new Promise<void>((done) => {
            const img = new Image();
            img.onload = img.onerror = () => done();
            img.src = `/maps/relief/${p.id}.webp`;
          });
        }
      })();
    });
    return () => {
      live = false;
    };
  }, []);

  // what is laid over the ground
  const [realmsOn, setRealmsOn] = useState(true);
  const [journeysOn, setJourneysOn] = useState(true);
  const [age, setAge] = useState<string | null>(start?.era ?? null);
  const [journey, setJourney] = useState<string | null>(start?.journey ?? null);
  /** the story being told, a step at a time: the journey's if one is chosen, else the age's */
  const [step, setStep] = useState<number | null>(start?.step ?? null);
  const [playing, setPlaying] = useState(false);
  const [trip, setTrip] = useState(start?.era || start?.journey ? 1 : 0);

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
      // a journey asked for by name brings its age with it
      const j = start?.journey ? a?.journeys.find((x) => x.id === start.journey) : undefined;
      if (j && !start?.era) setAge(j.era);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A place or a chapter asked for: found on the window it was drawn on, and
  // brought across to the ground.
  const wantPlace = start?.place;
  const wantBook = start?.chapter?.[0];
  const wantChapter = start?.chapter?.[1];
  useEffect(() => {
    let live = true;
    const es = lang === "es";
    (async () => {
      if (wantBook && wantChapter) {
        const book = await load<Record<string, ChapterMapData>>(`/maps/${wantBook}.json`, {});
        const row = book?.[String(wantChapter)];
        if (!live || !row || !Array.isArray(row.places) || !EDGES[row.base]) return;
        const to = carrier(row.base);
        const [fx, fy, fw, fh] = row.focus;
        const [x0, y0] = to(fx, fy);
        const [x1, y1] = to(fx + fw, fy + fh);
        setSubject({
          title: `${BOOKS[wantBook - 1]?.[es ? "es" : "en"] ?? ""} ${wantChapter}`,
          places: row.places.map((p) => {
            const [x, y] = to(p.x, p.y);
            return { ...p, x, y };
          }),
          route: row.route
            ? {
                ...row.route,
                legs: row.route.legs.map((l) => ({ ...l, p: l.p.map(([x, y]) => to(x, y)) })),
                stops: row.route.stops.map((st) => {
                  const [x, y] = to(st.x, st.y);
                  return { ...st, x, y };
                }),
              }
            : undefined,
          focus: [x0, y0, x1 - x0, y1 - y0],
        });
        if (row.era) setAge(row.era);
        setTrip((n) => n + 1);
      } else if (wantPlace) {
        const [a, places] = await Promise.all([
          loadAtlas(),
          load<Places | null>("/maps/places.json", null),
        ]);
        if (!live || !a) return;
        const id = places?.same?.[wantPlace] ?? wantPlace;
        const at = a.where[id] ?? a.where[wantPlace];
        const windowId = a.windows[at] ?? a.windows[a.windows.length - 1];
        if (!windowId || !EDGES[windowId]) return;
        const win = checkedBase(await load<Base | null>(`/maps/base/${windowId}.json`, null));
        const site = win?.sites.find((x) => x[5] === id) ?? win?.sites.find((x) => x[5] === wantPlace);
        if (!live || !win || !site) return;
        const record = places?.places?.[id];
        const name = record?.[0] ?? site[0];
        const [x, y] = carrier(windowId)(site[1], site[2]);
        // the country about the place: a few days' walk each way
        const w = 26;
        setSubject({
          title: name,
          places: [{ n: name, x, y, t: record?.[1] ?? "settlement", id }],
          focus: [x - w / 2, y - w / 2, w, w],
        });
        setCard({ id, n: name });
        setTrip((n) => n + 1);
      }
    })();
    return () => {
      live = false;
    };
  }, [wantPlace, wantBook, wantChapter, lang]);

  useEffect(() => {
    let live = true;
    setStory(null);
    if (age) loadEraStory(age).then((s) => live && setStory(s));
    return () => {
      live = false;
    };
  }, [age]);

  const road = atlas?.journeys.find((j) => j.id === journey);
  useEffect(() => {
    let live = true;
    setJstory(null);
    if (journey) loadJourneyStory(journey).then((s) => live && setJstory(s));
    return () => {
      live = false;
    };
  }, [journey]);

  const { now, toggleNow, modern } = useMapNow(base ?? null);

  /** opened on Jerusalem: the land about it, not the whole of the ground */
  const home = useMemo((): View | null => {
    if (!base) return null;
    const site = base.sites.find((s) => s[5] === JERUSALEM);
    const [cx, cy] = site ? [site[1], site[2]] : [513, 222];
    const w = base.width / 5;
    const h = w * 1.3;
    return [cx - w / 2, cy - h / 2, w, h];
  }, [base]);

  const eraBase = atlas?.eras.find((e) => e.id === age)?.base;

  /** every journey, on the ground, with the age it belongs to */
  const roads = useMemo(
    () =>
      (atlas?.journeys ?? []).map((j) => {
        const to = carrier(j.base);
        return {
          id: j.id,
          era: j.era,
          legs: j.legs.map((l) => carryWay(l, to)),
          stops: j.stops.map((s) => {
            const [x, y] = to(s.x, s.y);
            return { ...s, x, y };
          }),
        };
      }),
    [atlas]
  );
  const listed = useMemo(() => (age ? roads.filter((r) => r.era === age) : roads), [roads, age]);
  const chosen = roads.find((r) => r.id === journey);

  /** the steps of whatever is being told: a journey's stops, or the age's story */
  const jsteps = jstory && road && jstory.stops.length === road.visits.length ? jstory.stops : null;
  const steps = journey ? (jsteps?.length ?? 0) : (story?.steps.length ?? 0);
  const at = step !== null && step < steps ? step : null;
  const eraStep = !journey && at !== null ? story?.steps[at] : undefined;
  const stop = journey && at !== null ? jsteps?.[at] : undefined;

  const realms = useMemo((): Realm[] => {
    if (!story || !eraBase || !realmsOn) return [];
    const to = carrier(eraBase);
    const shown = eraStep?.lands ?? story.show;
    return story.lands
      .filter((l) => shown.includes(l.id))
      .map((l) => {
        const xy =
          Number.isFinite(l.x) && Number.isFinite(l.y) ? to(l.x as number, l.y as number) : null;
        return { ...l, d: carryPath(l.d, to), ...(xy ? { x: xy[0], y: xy[1] } : {}) };
      });
  }, [story, eraBase, realmsOn, eraStep]);

  /** the places this step lights, and the way anyone went at it */
  const told = useMemo(() => {
    let places: Place[] = [];
    let ways: Way[] = [];
    if (stop && road) {
      const to = carrier(road.base);
      const [x, y] = to(stop.x, stop.y);
      places = [{ ...stop, x, y }];
      const leg = at !== null && at > 0 ? chosen?.legs[at - 1] : undefined;
      if (leg) ways = [leg];
    } else if (eraStep && story && eraBase) {
      const to = carrier(eraBase);
      places = eraStep.places.map((p) => {
        const [x, y] = to(p.x, p.y);
        return { ...p, x, y };
      });
      ways = stepWays(story, eraStep).map((w) => carryWay(w, to));
    }
    // nothing being told: what was asked for stays lit
    if (!stop && !eraStep && subject && !journey) places = subject.places;
    return { places, ways };
  }, [stop, road, at, chosen, eraStep, story, eraBase, subject, journey]);

  const key = `${age ?? "all"}:${journey ?? ""}:${at ?? "-"}:${trip}`;

  const layer = useMemo((): EraLayer => {
    // the journeys of an age, faint, to be noticed and chosen; one chosen is
    // drawn as its own road, with its stops, so the others step back. With no
    // age chosen all twenty-two would be a knot over Galilee: none are drawn.
    const faint = journeysOn && age && !journey && at === null && !subject ? listed : [];
    return {
      realms,
      glow: eraStep?.glow,
      trails: faint,
      trail: null,
      ways: told.ways,
      key,
      lit: told.places.length > 0,
      ...(journey ? { tone: "wj" as const } : {}),
    };
  }, [realms, journeysOn, age, journey, at, listed, eraStep, told, key, subject]);

  const data = useMemo((): ChapterMapData | null => {
    if (!base || !home) return null;
    /** a stop badge's visits, from its numbers: "1·15", "11–13" */
    const visits = (n: string) =>
      n.split("·").flatMap((part) => {
        const [a, b] = part.split("–").map(Number);
        return b ? Array.from({ length: b - a + 1 }, (_, k) => a + k) : [a];
      });
    const route =
      chosen && journeysOn
        ? {
            j: chosen.id,
            legs: chosen.legs.map((l, i) => ({
              ...l,
              s: (at === null || i < at - 1 ? 1 : 0) as 0 | 1,
            })),
            stops: chosen.stops.map((s) => ({
              ...s,
              s: (at === null || visits(s.n).some((v) => v <= at + 1) ? 1 : 0) as 0 | 1,
            })),
          }
        : !journey && at === null
          ? subject?.route
          : undefined;
    return {
      base: GROUND,
      era: age ?? "",
      focus: home,
      places: told.places,
      ...(route ? { route } : {}),
    };
  }, [base, home, age, chosen, journeysOn, at, told, subject, journey]);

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

  /** where the map goes when something is chosen */
  const frame = useMemo(() => {
    if (!base || !home || trip === 0) return null;
    const points = [
      ...told.places.map((p): [number, number] => [p.x, p.y]),
      ...told.ways.flatMap((w) => w.p),
    ];
    if (subject && !journey && at === null) return { focus: subject.focus, above: true, key };
    if (points.length) return { focus: frameOf(points, base), above: true, key };
    if (chosen && journeysOn) {
      return { focus: frameOf(chosen.legs.flatMap((l) => l.p), base), above: true, key };
    }
    if (age && eraBase) {
      // the window the age was drawn on is where it happened
      const e = EDGES[eraBase];
      const to = carrier(eraBase);
      const h =
        (1000 * (e[3] - e[1])) / ((e[2] - e[0]) * Math.cos((((e[1] + e[3]) / 2) * Math.PI) / 180));
      return { focus: frameOf([to(0, 0), to(1000, h)], base), above: true, key };
    }
    return { focus: home, above: true, key };
  }, [base, home, trip, age, eraBase, chosen, journeysOn, told, key, subject, journey, at]);

  // Playing, the story moves on by itself, and stops at its end
  useEffect(() => {
    if (!playing || at === null) return;
    if (at >= steps - 1) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => {
      setStep(at + 1);
      setTrip((n) => n + 1);
    }, journey ? 4200 : 6500);
    return () => window.clearTimeout(id);
  }, [playing, at, steps, journey]);

  if (!mounted) return null;
  const es = lang === "es";
  const listsButton = onClose ? (
    <button type="button" className="lex-close" onClick={onClose} aria-label={t("search.close")}>
      ✕
    </button>
  ) : (
    <button
      type="button"
      className="lex-close"
      onClick={() => router.push("/maps?list=1", { scroll: false })}
      aria-label={t("one.lists")}
      title={t("one.lists")}
    >
      <Icon name="search" />
    </button>
  );
  if (base === undefined || !data || !home) {
    return createPortal(
      <div className={`map-full one-map${onClose ? " over" : ""}`} role="dialog" aria-label={t("maps.title")}>
        <div className="map-full-bar">
          <div className="map-full-title">
            <p className="mp-era">{base === undefined ? t("common.loading") : t("maps.failed")}</p>
          </div>
          <div className="map-full-tools">{listsButton}</div>
        </div>
      </div>,
      document.body
    );
  }

  const index = age ? ages.findIndex((a) => a.id === age) + 1 : 0;
  const current = ages[index - 1];
  const go = (n: number | null) => {
    setStep(n);
    setTrip((k) => k + 1);
  };
  const pickAge = (i: number) => {
    setSubject(null);
    setAge(i > 0 ? (ages[i - 1]?.id ?? null) : null);
    setJourney(null);
    setPlaying(false);
    go(null);
  };
  const pickJourney = (id: string | null) => {
    if (id) setSubject(null);
    setJourney(id);
    if (id) {
      setJourneysOn(true);
      const j = roads.find((r) => r.id === id);
      if (j && j.era !== age) setAge(j.era);
    }
    setPlaying(false);
    go(null);
  };
  const play = () => {
    if (steps === 0) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (at === null || at >= steps - 1) go(0);
    setPlaying(true);
  };

  const dock = (
    <div className="one-dock">
      {/* the story, a step at a time, told here and shown on the map */}
      {at !== null && (
        <div className="glass one-story">
          <div className="one-story-head">
            <span className="one-count">
              {at + 1} / {steps}
            </span>
            <strong>
              {stop ? stop.n : eraStep?.date ? eraStep.date[es ? 1 : 0] : t(`one.age.${age}` as MessageKey)}
            </strong>
            <button
              type="button"
              className="one-x"
              onClick={() => {
                setPlaying(false);
                go(null);
              }}
              aria-label={t("search.close")}
            >
              ✕
            </button>
          </div>
          <div className="one-story-body">
            {stop ? (
              <StopVerse at={es && stop.refEs ? stop.refEs : stop.ref} />
            ) : eraStep ? (
              <p>{es ? eraStep.es : eraStep.en}</p>
            ) : null}
          </div>
        </div>
      )}

      <div className="glass one-bar">
        {/* the journeys of the age, each a tap away; one chosen, its steps */}
        {journeysOn && listed.length > 0 && (
          <div className="one-strip" role="group" aria-label={t("one.journeys")}>
            {listed.map((r) => (
              <button
                key={r.id}
                type="button"
                className={`chip${journey === r.id ? " chip-active" : ""}`}
                aria-pressed={journey === r.id}
                onClick={() => pickJourney(journey === r.id ? null : r.id)}
              >
                {t(`map.journey.${r.id}` as MessageKey)}
              </button>
            ))}
          </div>
        )}

        <div className="one-line">
          <div className="one-when">
            <strong>{current ? t(`one.age.${current.id}` as MessageKey) : t("one.allTime")}</strong>
            <span>{current ? years(current, es) : t("one.allTimeYears")}</span>
          </div>
          {steps > 0 && (
            <div className="one-steps">
              <button
                type="button"
                className="one-btn"
                disabled={at === null || at === 0}
                onClick={() => {
                  setPlaying(false);
                  go((at ?? 1) - 1);
                }}
                aria-label={t("one.prev")}
              >
                ‹
              </button>
              <button
                type="button"
                className="one-btn one-play"
                onClick={play}
                aria-label={playing ? t("one.pause") : journey ? t("maps.playJourney") : t("one.playAge")}
              >
                <Icon name={playing ? "pause" : "play"} />
              </button>
              <button
                type="button"
                className="one-btn"
                disabled={at !== null && at >= steps - 1}
                onClick={() => {
                  setPlaying(false);
                  go(at === null ? 0 : at + 1);
                }}
                aria-label={t("one.next")}
              >
                ›
              </button>
            </div>
          )}
          <div className="one-layers" role="group" aria-label={t("one.layers")}>
            {(
              [
                ["journeys", journeysOn, () => setJourneysOn(!journeysOn), "runner"],
                ["realms", realmsOn, () => setRealmsOn(!realmsOn), "shield"],
                ["today", now, toggleNow, "globe"],
              ] as const
            ).map(([id, on, flip, icon]) => (
              <button
                key={id}
                type="button"
                role="switch"
                aria-checked={on}
                className={`one-btn one-layer${on ? " on" : ""}`}
                onClick={flip}
                aria-label={t(`one.${id}` as MessageKey)}
                title={t(`one.${id}` as MessageKey)}
              >
                <Icon name={icon} />
              </button>
            ))}
          </div>
        </div>

        {/* the timeline: drag through the ages, and the map follows */}
        <input
          className="one-slider"
          type="range"
          min={0}
          max={ages.length}
          step={1}
          value={index}
          onChange={(e) => pickAge(Number(e.target.value))}
          aria-label={t("one.timeline")}
          aria-valuetext={current ? t(`one.age.${current.id}` as MessageKey) : t("one.allTime")}
          style={{ ["--at" as string]: `${(index / Math.max(1, ages.length)) * 100}%` }}
        />
      </div>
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
          onClose={onClose ?? (() => {})}
          onPlace={setCard}
          modern={modern}
          now={now}
          onNow={toggleNow}
          title={
            subject && !journey
              ? subject.title
              : current
                ? t(`map.era.${current.id}` as MessageKey)
                : t("one.title")
          }
          subtitle={
            subject && !journey && current
              ? t(`map.era.${current.id}` as MessageKey)
              : journey ? t(`map.journey.${journey}` as MessageKey) : current ? years(current, es) : t("one.subtitle")
          }
          resetLabel={t("maps.reset")}
          about={dock}
          fitAbove
          layer={layer}
          onTrail={(id) => pickJourney(id)}
          frame={frame}
          one={{ maxZoom: 170, exit: listsButton, patches, over: !!onClose }}
        />,
        document.body
      )}
      {card && (
        <PlaceCard
          place={card}
          bookNr={start?.chapter?.[0] ?? 0}
          chapter={start?.chapter?.[1] ?? 0}
          onClose={() => setCard(null)}
          onGoToVerse={(verse) => {
            setCard(null);
            if (onVerse) {
              onClose?.();
              onVerse(verse);
            } else if (start?.chapter) {
              router.push(`/?b=${start.chapter[0]}&c=${start.chapter[1]}&v=${verse}`);
            }
          }}
          onGoToRef={([b, c, v]) => {
            setCard(null);
            onClose?.();
            router.push(v ? `/?b=${b}&c=${c}&v=${v}` : `/?b=${b}&c=${c}`);
          }}
        />
      )}
    </>
  );
}
