"use client";

import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import Link from "next/link";
import { dayPending, normalizeRouteSheet, type RouteSheetDefaults } from "@/lib/route-sheet";
import { useRouter } from "next/navigation";
import BandLogo from "@/components/BandLogo";
import Icon from "@/components/Icon";
import { LiveDot, useNow } from "@/components/event/NowCard";
import { openEvent } from "@/lib/event-preview";
import { KIND_COUNT, KINDS, comingLine, comingParts, comingUp, eventHead, eventPath, eventPlaces, eventTitle, kindOfEvent, placeOfPhase, townOf, waitingFor, type EventPlace } from "@/lib/event-screen";
import { MONTH_ABBR, MONTH_FULL, WEEKDAY_FULL, addDays, daysBetween, isConcertOver } from "@/lib/format";
import { liveGig, pickLive, type LiveGig, type LiveTrips } from "@/lib/now-playing";
import { phaseLook } from "@/lib/phase-look";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { bandPhotoDataUri } from "@/lib/tags";
import { normalize } from "@/lib/text";
import type { Band, Concert, Formation } from "@/lib/types";
import { paths } from "@/lib/paths";

// El primer de l'Inici del grup: els esdeveniments que venen, amb un calendari
// petit, o el que hi ha en curs (des de 4 hores abans). Porta a Esdeveniments o a l'esdeveniment.

const COUNTED = ["bolo", "assaig", "reunio", "premsa", "altre"]; // de més a menys important: al mòbil, també de més gran a més petit
const DAYS = ["dl.", "dt.", "dc.", "dj.", "dv.", "ds.", "dg."];
const weekday = (date: string) => { const [y, m, d] = date.split("-").map(Number); return (new Date(y, m - 1, d).getDay() + 6) % 7; };

/** Un grup i, si qui mira en forma part, el seu nom allà. */
export type GroupOf = { band: Band; member: string; formations: Formation[] };
type Props = {
  concerts: Concert[]; // els del grup que veu qui mira
  trips: Record<string, LiveTrips>; // els esdeveniments d'aquests dies, amb els seus viatges
  me: string; navApp?: string; today: string;
  band?: Band | null; formations?: Formation[]; member?: string; // el seu nom al grup, si en forma part: compta els que li falta respondre
  sheet?: RouteSheetDefaults | null; // els camps per defecte del grup: un bolo sense full de ruta en porta els noms
  groups?: Record<string, GroupOf>; // a l'agència, els de tots els seus grups: el que és de cadascun
  clock?: number; // una hora fixa, per fer proves
};

export default function GroupEvents({ concerts, trips, me, navApp, today, sheet, clock, band = null, formations, member = "", groups }: Props) {
  const router = useRouter(), now = useNow(clock), list = paths.events;
  const gigs = useMemo(() => concerts.filter((c) => trips[c.id]).map((c) => ({ c, live: liveGig(c, trips[c.id], groups ? groups[c.bandId]?.member || "" : me) })), [concerts, trips, me, groups]);
  const on = now === null ? null : pickLive(gigs, now);

  // Mentre hi ha un esdeveniment a prop, es torna a mirar si han canviat els horaris o el vehicle.
  const near = gigs.length > 0 && !clock;
  useEffect(() => {
    if (!near) return;
    let last = Date.now();
    const look = () => { if (document.visibilityState === "visible" && Date.now() - last > 60000) { last = Date.now(); router.refresh(); } };
    const t = window.setInterval(look, 180000);
    document.addEventListener("visibilitychange", look);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, [near, router]);

  // On està convocat i encara no ha dit res: porta a Esdeveniments, al primer.
  const wait = groups
    ? Object.values(groups).flatMap((g) => waitingFor(concerts.filter((c) => c.bandId === g.band.id), g.band, g.member, g.formations)).sort((a, b) => a.date.localeCompare(b.date))
    : waitingFor(concerts, band, member, formations);
  const ask = wait.length > 0 && <Link href={`${list}?dia=${wait[0].date}`} className="gr-ev-ask" aria-label={wait.length === 1 ? "Tens 1 esdeveniment per confirmar" : `Tens ${wait.length} esdeveniments per confirmar`}><Icon name="clock" size={16} />{wait.length} per confirmar</Link>;

  const live = on ? [on.gig.c, ...on.others.map((o) => o.c)] : [];
  const active = concerts.filter((c) => c.status !== "cancel·lat");
  const coming = active.filter((c) => !isConcertOver(c.date, c.time) && !live.includes(c)).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const counts = COUNTED.map((k) => [k, coming.filter((c) => kindOfEvent(c) === k).length] as const).filter(([, n]) => n > 0);
  const root = useSmoothSwap(on ? "ara" : "propers", now !== null);
  const go = (c: Concert) => (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); openEvent(router, eventPath(c), c); };

  if (on) {
    const { c } = on.gig, own = groups ? groups[c.bandId]?.band.defaultRouteSheet : sheet;
    return (
      <section ref={root} className="gr-ev gr-ev-live" aria-label="Ara">
        <LiveNow of={groups?.[c.bandId]?.band} gig={on.gig} now={now!} navApp={navApp} href={eventPath(c)} onOpen={go(c)}
          places={eventPlaces(c.routeSheet ? c : { ...c, routeSheet: normalizeRouteSheet(null, c, own) as typeof c.routeSheet }, navApp)} />
        {on.others.map((o) => <Link key={o.c.id} href={eventPath(o.c)} className="gr-live-too" onClick={go(o.c)}><LiveDot /><Whose band={groups?.[o.c.bandId]?.band} /><span>També en curs: <b>{eventTitle(o.c).title}</b></span><Icon name="next" size={18} /></Link>)}
        <div className="gr-live-all">
          <Link href={list} className="gr-hit" aria-label="Obre Esdeveniments" data-help="grup-esdeveniments" />
          <Icon name="calendar" size={20} />
          <div className="gr-live-next">
            <div>
              <b>{coming.length ? "Propers esdeveniments" : "Tots els esdeveniments"}</b>
              {coming.length > 0 && <p>{counts.map(([k, n]) => <span key={k} style={{ color: KINDS[k].color }}>{n} {KIND_COUNT[k][n === 1 ? 0 : 1]}</span>)}</p>}
            </div>
            {ask}
          </div>
          <Icon name="next" size={18} />
        </div>
      </section>
    );
  }

  const next = coming.slice(0, 3), days: Record<string, Concert[]> = {};
  active.forEach((c) => (days[c.date] ||= []).push(c));
  return (
    <section ref={root} className={"gr-ev" + (ask ? " asks" : "")} aria-label="Propers esdeveniments">
      <Link href={list} className="gr-hit" aria-label={next.length ? "Obre Esdeveniments" : "No hi ha esdeveniments propers. Obre Esdeveniments"} data-help="grup-esdeveniments" />
      <div className="gr-ev-main">
        <div className="gr-ev-title"><span className="gr-ic"><Icon name="calendar" size={24} /></span><h2>Propers esdeveniments</h2></div>
        {next.length ? (<>
          <div className="gr-ev-line"><p className="gr-ev-counts">{counts.map(([k, n]) => <span key={k} className={k} style={{ color: KINDS[k].color }}><strong>{n}</strong> {KIND_COUNT[k][n === 1 ? 0 : 1]}</span>)}</p>{ask}</div>
          <OneWeek today={today} days={days} href={list} />
          <div className="gr-ev-row">{next.map((c) => <NextUp key={c.id} of={groups?.[c.bandId]?.band} event={c} today={today} href={eventPath(c)} />)}</div>
        </>) : <><p className="gr-ev-none">Encara no n'hi ha cap</p><OneWeek today={today} days={days} href={list} /></>}
      </div>
      <FiveWeeks today={today} days={days} href={list} />
      {/* Al mòbil, damunt la vora de dalt; a l'ordinador, el del costat del recompte. A «Ara», a la fila de baix. */}
      {ask}
    </section>
  );
}

// Quan comença o s'acaba «Ara», la targeta creix o s'encongeix a poc a poc i la resta de l'Inici no
// fa cap salt. La primera vegada, no: surt directament com ha de ser.
function useSmoothSwap(what: string, ready: boolean) {
  const ref = useRef<HTMLElement>(null), was = useRef({ what: "", height: 0 });
  useIsomorphicLayoutEffect(() => {
    const el = ref.current;
    if (!el || !ready) return;
    const height = el.offsetHeight, before = was.current;
    was.current = { what, height };
    if (!before.what || before.what === what || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const clipPath = "inset(-24px 0 0 0 round 0 0 20px 20px)"; // per dalt no: hi surt la píndola de «per confirmar»
    el.animate([{ height: before.height + "px", clipPath }, { height: height + "px", clipPath }], { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    for (const child of el.children) child.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: "ease-out" });
  });
  return ref;
}

/** De quin grup és, quan n'hi ha de diversos. */
const Whose = ({ band }: { band?: Band }) => band ? <BandLogo className="gr-whose" src={band.logo || bandPhotoDataUri(band)} alt={band.name} title={band.name} /> : null;

// «Ara»: la rodona amb l'anell que s'omple, la fase i el que li queda, i el botó del mapa. A l'ordinador, també la que ve.
function LiveNow({ of, gig: { c: event, live }, now, places, navApp, href, onOpen }: { of?: Band; gig: { c: Concert; live: LiveGig | null }; now: number; places: EventPlace[]; navApp?: string; href: string; onOpen: (e: React.MouseEvent) => void }) {
  const c = comingUp(live, now)!, { phase, then } = c, { icon, hue } = phaseLook(phase.name), { town, title } = eventHead(event);
  const [before, time, after] = comingParts(c), place = placeOfPhase(phase, places, navApp), to = `Anar-hi: ${place?.name}`, open = !c.left;
  return (
    <div className={"gr-live" + (c.soon ? " soon" : "")} style={{ "--hue": hue } as CSSProperties}>
      <Link href={href} className="gr-hit" aria-label={`Ara, ${[of?.name, town, title].filter(Boolean).join(", ")}: ${phase.name}. ${comingLine(c)}. Obre l'esdeveniment`} onClick={onOpen} />
      <span className="gr-live-ring" aria-hidden="true">
        <svg viewBox="0 0 88 88"><circle cx="44" cy="44" r="40" /><circle cx="44" cy="44" r="40" pathLength="100" className={open ? "open" : c.pct < 0.5 ? "none" : undefined} style={open ? undefined : { strokeDasharray: `${c.pct.toFixed(1)} 100` }} /></svg>
        <Icon key={icon} name={icon} />
      </span>
      <div className="gr-live-t" aria-hidden="true">
        <p className="gr-live-at"><LiveDot /><Whose band={of} /><span><b>Ara</b> · {town}</span></p>
        <h2 key={phase.name + c.on}>{phase.name}</h2>
        <p className="gr-live-in">{before} {time && <strong>{time}</strong>} {after}</p>
      </div>
      {then && <p className="gr-live-then" aria-hidden="true">Després<b>{then.name}</b>{then.time}</p>}
      {place?.href && <a className="gr-live-map" href={place.href} target="_blank" rel="noreferrer" aria-label={to} title={to}><Icon name="pin" /></a>}
    </div>
  );
}

const nextWord = (date: string, today: string) => { const n = daysBetween(today, date); return n <= 0 ? "Avui" : n === 1 ? "Demà" : `D'aquí a ${n} dies`; };

// Un dels que venen (tres de costat, només a l'ordinador): la data curta i, en gran, com es diu i a quina població. Obre l'esdeveniment.
function NextUp({ of, event: c, today, href }: { of?: Band; event: Concert; today: string; href: string }) {
  const router = useRouter(), lines = useRef<HTMLDivElement>(null);
  // El nom i la població, sencers i en una sola línia cadascun: si són llargs, amb la lletra més petita.
  useIsomorphicLayoutEffect(() => {
    const box = lines.current!;
    const fit = () => box.querySelectorAll("b").forEach((b) => {
      b.style.fontSize = "";
      b.style.whiteSpace = "";
      const full = parseFloat(getComputedStyle(b).fontSize), size = Math.floor(full * Math.min(1, box.clientWidth / b.scrollWidth) * 10) / 10;
      if (size < full) b.style.fontSize = Math.max(12, size) + "px";
      if (size < 12) b.style.whiteSpace = "normal"; // tan llarg que ni així hi cap: no es talla mai
    });
    fit();
    document.fonts?.ready.then(() => { if (box.isConnected) fit(); });
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [c.festaEntitat, c.city]);
  const [y, m, d] = c.date.split("-").map(Number), k = KINDS[kindOfEvent(c)], town = townOf(c.city), own = (c.festaEntitat || "").trim();
  const name = own || (town && kindOfEvent(c) === "bolo" ? "" : k.label);
  return (
    <Link href={href} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); openEvent(router, href, c); }} className="gr-ev-next">
      {dayPending(c) ? <p><Whose band={of} /><span style={{ color: k.color }}>Dia per decidir</span></p> : <p><Whose band={of} /><time dateTime={c.date} style={{ color: k.color }}>{d} {MONTH_ABBR[m - 1]} {y}</time><small>{nextWord(c.date, today)}</small></p>}
      <div ref={lines}>
        {name && <b>{name}</b>}
        {town && normalize(town) !== normalize(name) && <b className={name ? "town" : undefined}>{town}</b>}
      </div>
    </Link>
  );
}
const nameOf = (c: Concert) => { const { title, where } = eventTitle(c); return title === where || !where ? title : `${title} · ${where}`; };

// Un dia: a sota del número, una rodoneta per cada esdeveniment, amb el color del que és. Porta al Calendari, en aquella data.
function Day({ date, today, events = [], href, label }: { date: string; today: string; events?: Concert[]; href: string; label?: string }) {
  const n = Number(date.slice(8)), cls = "gr-day" + (date === today ? " now" : "") + (date < today ? " past" : "");
  const inside = <>{label && <small aria-hidden="true">{label}</small>}<b>{n}</b>{events.length > 0 && <i aria-hidden="true">{events.map((e) => <u key={e.id} style={{ background: KINDS[kindOfEvent(e)].color }} />)}</i>}</>;
  if (!events.length) return <span className={cls} aria-hidden={date !== today}>{inside}</span>;
  const [y, m] = date.split("-").map(Number);
  const says = `${WEEKDAY_FULL[new Date(y, m - 1, n).getDay()]} ${n} de ${MONTH_FULL[m - 1]}: ${events.map(nameOf).join(", ")}`;
  return <Link href={`${href}?vista=calendari&dia=${date}`} className={cls + " on"} aria-label={says} title={events.map(nameOf).join("\n")}>{inside}</Link>;
}

type CalProps = { today: string; days: Record<string, Concert[]>; href: string };

// Tocar el calendari, allà on sigui, obre Esdeveniments pel Calendari; la resta de la fitxa, per la Llista.
const ToCalendar = ({ href }: { href: string }) => <Link href={`${href}?vista=calendari`} className="gr-hit" aria-label="Obre el Calendari" />;

// Al mòbil, només els set dies que venen, començant per avui.
const OneWeek = ({ today, days, href }: CalProps) => (
  <div className="gr-week" role="group" aria-label="Els propers set dies">
    <ToCalendar href={href} />
    {Array.from({ length: 7 }, (_, i) => { const d = addDays(today, i); return <Day key={d} date={d} today={today} events={days[d]} href={href} label={DAYS[weekday(d)]} />; })}
  </div>
);

// A l'ordinador, cinc setmanes senceres, de dilluns a diumenge, començant per la d'ara; a sobre, quants
// bolos hi ha el mes que ve.
function FiveWeeks({ today, days, href }: CalProps) {
  const start = addDays(today, -weekday(today)), [y, m] = today.split("-").map(Number), next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  const gigs = Object.entries(days).reduce((n, [d, list]) => n + (d.startsWith(next) ? list.filter((c) => kindOfEvent(c) === "bolo").length : 0), 0);
  return (
    <div className="gr-weeks" role="group" aria-label="Les properes setmanes">
      <ToCalendar href={href} />
      <h3><strong>{gigs || "Cap"}</strong> {gigs > 1 ? "bolos" : "bolo"} al proper mes</h3>
      <div className="gr-weeks-days">
        {DAYS.map((d) => <small key={d} aria-hidden="true">{d}</small>)}
        {Array.from({ length: 35 }, (_, i) => {
          const date = addDays(start, i);
          return <Day key={date} date={date} today={today} events={days[date]} href={href} label={date.endsWith("-01") ? MONTH_ABBR[Number(date.slice(5, 7)) - 1] : undefined} />;
        })}
      </div>
    </div>
  );
}
