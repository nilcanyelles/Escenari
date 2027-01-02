"use client";

import { useMemo, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BandLogo from "@/components/BandLogo";
import Icon from "@/components/Icon";
import { shownHour } from "@/lib/event-hour";
import { KIND_META, KIND_ORDER, OFF_META } from "@/lib/event-kind";
import { openEvent } from "@/lib/event-preview";
import { eventLines, eventPath, KIND_COUNT, kindOfEvent } from "@/lib/event-screen";
import { byDay, CALENDAR_VIEWS, chief, dayName, dotLines, heatScale, isOff, monthDays, openMonth, pick, shortDay, step, switchTo, titleOfPlace, weekDays, wholeDay, type Place } from "@/lib/events-calendar";
import { capitalize, formatConcertTime, MONTH_FULL, pad2, WEEKDAY_SHORT } from "@/lib/format";
import { bandPhotoDataUri } from "@/lib/tags";
import type { Band, Concert } from "@/lib/types";

// El Calendari d'Esdeveniments: el mes, la setmana o l'any. Ensenya els mateixos esdeveniments que la
// Llista; què es mira i quin dia hi ha triat ho porta l'adreça (lib/events-calendar.ts). Cada tipus té
// el seu color i, als dies, és una rodoneta. Crear-ne un és cosa del botó «Nou», que ja sap el dia triat.

type Go = (next: Place) => void;
type Kinds = { hidden: string[]; onKind: (kind: string) => void };

const lookOf = (c: Concert) => (isOff(c) ? OFF_META : KIND_META[kindOfEvent(c)]);
const ink = (m?: { color: string; bg: string }) => (m ? { "--k": m.color, "--kb": m.bg } as CSSProperties : undefined);
const hourOf = (c: Concert) => shownHour(c) || formatConcertTime(c.time || "");
const many = (n: number, [one, more]: [string, string]) => `${n} ${n === 1 ? one : more}`;

const MOVES: Record<string, [string, string]> = { mes: ["Mes anterior", "Mes següent"], setmana: ["Setmana anterior", "Setmana següent"], any: ["Any anterior", "Any següent"] };

/** El que es mira, amb les fletxes, i si és per mesos, setmanes o anys. «slot», el lloc del botó de crear;
 * a l'ordinador, també els tipus. */
export function CalendarHead({ place, go, today, slot, ...kinds }: { place: Place; go: Go; today: string; slot?: ReactNode } & Kinds) {
  const [what, year] = titleOfPlace(place), [before, after] = MOVES[place.view];
  return (
    <div className="ev-main cal-head">
      <h2 aria-live="polite" className={place.view === "setmana" ? "week" : undefined}><span>{what}</span>{year && <> <small>{year}</small></>}</h2>
      <span className="cal-arrows" data-help="calendari-mou">
        <button type="button" aria-label={before} title={before} onClick={() => go(step(place, -1, today))}><Icon name="prev" size={19} /></button>
        <button type="button" aria-label={after} title={after} onClick={() => go(step(place, 1, today))}><Icon name="next" size={19} /></button>
      </span>
      <div className="cal-views" role="group" aria-label="Quant se'n veu" data-help="calendari-periode">
        {CALENDAR_VIEWS.map(([view, name]) => <button key={view} type="button" aria-pressed={view === place.view} onClick={() => view !== place.view && go(switchTo(place, view))}>{name}</button>)}
      </div>
      <KindKeys wide {...kinds} />
      {slot}
    </div>
  );
}

// Els cinc tipus: diuen de quin color és cadascun i, en tocar-los, s'amaguen o tornen.
const KindKeys = ({ hidden, onKind, wide = false }: Kinds & { wide?: boolean }) => (
  <div className={"cal-kinds" + (wide ? " wide" : "")} role="group" aria-label="Tipus que es veuen" data-help="calendari-tipus">
    {KIND_ORDER.map((k) => <button key={k} type="button" aria-pressed={!hidden.includes(k)} style={ink(KIND_META[k])} onClick={() => onKind(k)}><i className="cal-dot" />{KIND_META[k].label}</button>)}
  </div>
);

export default function CalendariView({ place, go, concerts, groups, today, loading = false, ...kinds }: {
  place: Place; go: Go; concerts: Concert[]; today: string;
  groups?: Band[]; // amb tots els grups: cada esdeveniment diu de quin és
  loading?: boolean; // encara arriben els de fa més d'un any
} & Kinds) {
  const router = useRouter(), { hidden } = kinds;
  const all = useMemo(() => byDay(concerts), [concerts]), days = useMemo(() => byDay(concerts, hidden), [concerts, hidden]);
  const on = (d: string) => days.get(d) || [];

  const open = (c: Concert) => ({
    href: eventPath(c), prefetch: false as const, style: ink(lookOf(c)),
    onClick: (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); openEvent(router, eventPath(c), c); },
  });
  const whose = (c: Concert) => {
    const b = groups?.find((x) => x.id === c.bandId);
    return groups ? <span className="cal-whose"><BandLogo src={b?.logo || bandPhotoDataUri(b || { id: c.bandId, name: c.bandName })} alt="" />{b?.name || c.bandName}</span> : null;
  };
  // Un esdeveniment: la població ben gran, el títol, de qui és i l'hora. «date»: també el dia.
  const row = (c: Concert, date = false) => {
    const { town, title } = eventLines(c);
    return (
      <Link key={c.id} {...open(c)} className={"cal-ev" + (isOff(c) ? " off" : "")}>
        {date && <time dateTime={c.date}><b>{+c.date.slice(8)}</b>{shortDay(c.date)}</time>}
        <i className="cal-dot" role="img" aria-label={KIND_META[kindOfEvent(c)].label} />
        <span className="cal-ev-in"><strong>{town}</strong>{title && <small>{title}</small>}{whose(c)}{isOff(c) && <span className="sr-only">Cancel·lat</span>}</span>
        {hourOf(c) && <em>{hourOf(c)}</em>}
      </Link>
    );
  };
  const says = (d: string) => { const list = on(d); return wholeDay(d) + (list.length ? ": " + list.map((c) => `${KIND_META[kindOfEvent(c)].label}${isOff(c) ? " cancel·lat" : ""}, ${eventLines(c).town}`).join("; ") : ""); };
  // «data-nopress»: la zona que es toca és tot el dia, i si el botó s'encongís en prémer-lo es quedaria en només el número.
  const dayBtn = (d: string, children: ReactNode) => <button type="button" className="cal-num" data-nopress aria-pressed={place.day === d} aria-current={d === today ? "date" : undefined} aria-label={says(d)} onClick={() => go(pick(place, d))}>{children}</button>;
  const wait = loading && <p className="cal-wait" role="status">Carregant els d&apos;abans…</p>;
  const weekdays = <div className="cal-wd" aria-hidden="true">{WEEKDAY_SHORT.map((w) => <span key={w}>{w}</span>)}</div>;
  const cls = (d: string, more = "") => "cal-day" + (d === today ? " now" : "") + (d === place.day ? " on" : "") + more;

  if (place.view === "any") {
    const year = place.at.slice(0, 4), months = MONTH_FULL.map((name, i) => {
      const key = `${year}-${pad2(i + 1)}`, dates = monthDays(key), own = dates.filter((d) => d.startsWith(key));
      const all = own.flatMap(on).filter((c) => !isOff(c)), counts = KIND_ORDER.map((k) => [k, all.filter((c) => kindOfEvent(c) === k).length] as const).filter(([, n]) => n > 0);
      return { name, key, own, blank: dates.indexOf(own[0]), counts };
    });
    const heat = heatScale(months.flatMap((m) => m.own.map(on)));
    return (
      <div className="cal">
        {wait}
        <div className="cal-year">
          {months.map(({ name, key, own, blank, counts }) => (
            <button key={key} type="button" className={"cal-month" + (today.startsWith(key) ? " now" : "")} aria-label={`${capitalize(name)}: ${counts.map(([k, n]) => many(n, KIND_COUNT[k])).join(", ") || "cap esdeveniment"}`} onClick={() => go(openMonth(key, today))}>
              <span className="cal-month-head">{capitalize(name)}<span>{counts.map(([k, n]) => <b key={k} style={ink(KIND_META[k])}>{n}</b>)}</span></span>
              <span className="cal-mini" aria-hidden="true">
                {own.map((d, i) => { const top = chief(on(d)), h = heat(on(d)); return <i key={d} className={(top ? "has" + (h >= 0.7 ? " deep" : "") : "") + (d === today ? " now" : "")} style={{ ...ink(top && lookOf(top)), ...(top && { "--h": h }), ...(i ? {} : { gridColumnStart: blank + 1 }) } as CSSProperties}>{i + 1}</i>; })}
              </span>
            </button>
          ))}
        </div>
        <KindKeys {...kinds} />
      </div>
    );
  }

  if (place.view === "setmana") {
    const week = weekDays(place.at);
    return (
      <div className="cal">
        {wait}
        <div className="cal-week">
          {week.map((d, i) => { const top = chief(on(d)); return (
            <div key={d} className={cls(d, top ? " has" : "")} style={ink(top && lookOf(top))}>
              {dayBtn(d, <>{WEEKDAY_SHORT[i]}<b>{+d.slice(8)}</b></>)}
              <div className="cal-day-in">{on(d).map((c) => row(c))}</div>
            </div>
          ); })}
        </div>
        <KindKeys {...kinds} />
      </div>
    );
  }

  const month = place.at.slice(0, 7), cells = monthDays(month), own = cells.filter((d) => d.startsWith(month)), shown = place.day ? [place.day] : own;
  const list = shown.flatMap(on), none = shown.some((d) => all.has(d)) ? "Cap dels tipus triats" : place.day ? "Dia lliure" : "Cap esdeveniment";
  return (
    <div className="cal mes">
      <div className="cal-grid">
        {weekdays}
        <div className="cal-days" data-help="calendari-dia">
          {cells.map((d) => { const evs = on(d), top = chief(evs); return (
            <div key={d} className={cls(d, (top ? " has" : "") + (d.startsWith(month) ? "" : " out"))} style={ink(top && lookOf(top))}>
              {dayBtn(d, <b>{+d.slice(8)}</b>)}
              {evs.length > 0 && <span className="cal-dots" aria-hidden="true">{dotLines(evs).map(({ list: [c, more, ...rest] }) => <span key={c.id} className={more && "many"} style={ink(lookOf(c))}><i className="cal-dot" />{more && "×" + (rest.length + 2)}</span>)}</span>}
            </div>
          ); })}
        </div>
        <KindKeys {...kinds} />
      </div>
      <section className="cal-list" aria-label={place.day ? dayName(place.day) : titleOfPlace(place)[0]}>
        <div className="cal-list-head"><h3>{place.day ? dayName(place.day) : titleOfPlace(place)[0]}</h3>{wait || (!list.length && <span>{none}</span>)}</div>
        {list.map((c) => row(c, !place.day))}
      </section>
    </div>
  );
}
