"use client";

import { useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import NowCard, { useNow } from "@/components/event/NowCard";
import { openEvent } from "@/lib/event-preview";
import { KINDS, eventHead, eventPlaces, eventTitle, kindOfEvent } from "@/lib/event-screen";
import { MONTH_ABBR, MONTH_FULL, WEEKDAY_FULL, addDays, capitalize, daysBetween, formatConcertTimePhrase, formatDateHead, isConcertOver } from "@/lib/format";
import { liveGig, pickLive, type LiveTrips } from "@/lib/now-playing";
import type { Concert } from "@/lib/types";

// El primer de l'Inici del grup: els esdeveniments que venen, amb un calendari
// petit, o el bolo que hi ha en curs. Porta a Esdeveniments o al bolo.

const COUNT: Record<string, [string, string]> = {
  bolo: ["bolo", "bolos"], assaig: ["assaig", "assajos"], reunio: ["reunió", "reunions"], premsa: ["acte de premsa", "actes de premsa"], altre: ["altre", "altres"],
};
const DAYS = ["dl.", "dt.", "dc.", "dj.", "dv.", "ds.", "dg."];
const weekday = (date: string) => { const [y, m, d] = date.split("-").map(Number); return (new Date(y, m - 1, d).getDay() + 6) % 7; };

type Props = {
  concerts: Concert[]; // els del grup que veu qui mira
  trips: Record<string, LiveTrips>; // els viatges dels bolos d'aquests dies
  me: string; navApp?: string; today: string;
  base: string; // "" o "/artista"
  clock?: number; // una hora fixa, per fer proves
};

export default function GroupEvents({ concerts, trips, me, navApp, today, base, clock }: Props) {
  const router = useRouter(), now = useNow(clock), list = `${base}/concerts`;
  const gigs = useMemo(() => concerts.filter((c) => trips[c.id]).map((c) => ({ c, live: liveGig(c, trips[c.id], me) })), [concerts, trips, me]);
  const on = now === null ? null : pickLive(gigs, now);

  // Mentre hi ha un bolo a prop, es torna a mirar si han canviat els horaris o el vehicle.
  const near = gigs.length > 0 && !clock;
  useEffect(() => {
    if (!near) return;
    let last = Date.now();
    const look = () => { if (document.visibilityState === "visible" && Date.now() - last > 60000) { last = Date.now(); router.refresh(); } };
    const t = window.setInterval(look, 180000);
    document.addEventListener("visibilitychange", look);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, [near, router]);

  if (on) {
    const { c, live } = on.gig, { town, title } = eventHead(c);
    return (
      <section className="gr-ev gr-ev-live" aria-label="Ara toca">
        <div className="gr-ev-now">
          <Link href={`${list}/${c.id}`} className="gr-hit" aria-label={`Obre el bolo: ${title || town}`} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); openEvent(router, `${list}/${c.id}`, c); }} />
          <p className="gr-ev-gig"><b>Ara toca</b><span>{[town, title].filter(Boolean).join(" · ")}</span><Icon name="next" size={18} /></p>
          <NowCard gig={live} places={eventPlaces(c, navApp)} navApp={navApp} now={now} />
        </div>
        <div className="gr-ev-all">
          {on.others > 0 && <span className="gr-ev-more">{on.others === 1 ? "Hi ha un altre bolo en curs" : `Hi ha ${on.others} bolos més en curs`}</span>}
          <Link href={list} className="gr-ev-list"><Icon name="list" size={16} />Veure tots els bolos</Link>
        </div>
      </section>
    );
  }

  const active = concerts.filter((c) => c.status !== "cancel·lat");
  const coming = active.filter((c) => !isConcertOver(c.date, c.time)).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const counts = Object.keys(KINDS).map((k) => [k, coming.filter((c) => kindOfEvent(c) === k).length] as const).filter(([, n]) => n > 0);
  const next = coming[0], days: Record<string, Concert[]> = {};
  active.forEach((c) => (days[c.date] ||= []).push(c));
  return (
    <section className="gr-ev" aria-label="Esdeveniments">
      <Link href={list} className="gr-hit" aria-label={next ? "Obre Esdeveniments" : "No hi ha esdeveniments propers. Obre Esdeveniments"} data-help="grup-esdeveniments" />
      <div className="gr-ev-main">
        {next ? (<>
          <p className="gr-ev-counts">{counts.map(([k, n]) => <span key={k} style={{ color: KINDS[k].color }}><strong>{n}</strong> {COUNT[k][n === 1 ? 0 : 1]}</span>)}</p>
          <div className="gr-ev-next">
            <small>{nextWord(next.date, today)}</small>
            <b>{nameOf(next)}</b>
            <span>{[formatDateHead(next.date).replace(` de ${today.slice(0, 4)}`, ""), next.exactTime ? next.exactTime.slice(0, 5) : formatConcertTimePhrase(next.time)].filter(Boolean).join(", ")}</span>
          </div>
        </>) : <p className="gr-ev-none">No hi ha esdeveniments propers</p>}
      </div>
      <MiniMonth today={today} days={days} href={list} />
      <TwoWeeks today={today} days={days} href={list} />
    </section>
  );
}

const nextWord = (date: string, today: string) => { const n = daysBetween(today, date); return n <= 0 ? "Avui" : n === 1 ? "Demà" : `D'aquí a ${n} dies`; };
const nameOf = (c: Concert) => { const { title, where } = eventTitle(c); return title === where || !where ? title : `${title} · ${where}`; };

// Un dia: si té res, amb el color del que hi ha i porta a la llista en aquella data.
function Day({ date, today, events = [], href, label }: { date: string; today: string; events?: Concert[]; href: string; label?: string }) {
  const n = Number(date.slice(8)), kinds = [...new Set(events.map(kindOfEvent))], cls = "gr-day" + (date === today ? " now" : "") + (date < today ? " past" : "");
  const inside = <>{label && <small aria-hidden="true">{label}</small>}<b>{n}</b>{kinds.length > 1 && <i aria-hidden="true">{kinds.map((k) => <u key={k} style={{ background: KINDS[k].color }} />)}</i>}</>;
  if (!events.length) return <span className={cls} aria-hidden={date !== today}>{inside}</span>;
  const [y, m] = date.split("-").map(Number);
  const says = `${WEEKDAY_FULL[new Date(y, m - 1, n).getDay()]} ${n} de ${MONTH_FULL[m - 1]}: ${events.map(nameOf).join(", ")}`;
  return <Link href={`${href}?dia=${date}`} className={cls + " on"} style={{ color: KINDS[kinds[0]].color }} aria-label={says} title={events.map(nameOf).join("\n")}>{inside}</Link>;
}

type CalProps = { today: string; days: Record<string, Concert[]>; href: string };

// A l'ordinador, el mes d'ara.
function MiniMonth({ today, days, href }: CalProps) {
  const [y, m] = today.split("-").map(Number), first = today.slice(0, 8) + "01", size = new Date(y, m, 0).getDate();
  return (
    <div className="gr-month" role="group" aria-label={`Calendari de ${MONTH_FULL[m - 1]}`}>
      <h3>{capitalize(MONTH_FULL[m - 1])}</h3>
      <div className="gr-month-days">
        {DAYS.map((d) => <small key={d} aria-hidden="true">{d}</small>)}
        {Array.from({ length: weekday(first) }, (_, i) => <span key={"b" + i} />)}
        {Array.from({ length: size }, (_, i) => { const date = addDays(first, i); return <Day key={date} date={date} today={today} events={days[date]} href={href} />; })}
      </div>
    </div>
  );
}

// Al mòbil, els catorze dies que venen: dues setmanes senceres, sense haver de desplaçar res.
function TwoWeeks({ today, days, href }: CalProps) {
  return (
    <div className="gr-weeks" role="group" aria-label="Els propers 14 dies">
      {Array.from({ length: 14 }, (_, i) => {
        const date = addDays(today, i), n = Number(date.slice(8)), label = i < 7 ? DAYS[weekday(date)] : n === 1 ? MONTH_ABBR[Number(date.slice(5, 7)) - 1] : undefined;
        return <Day key={date} date={date} today={today} events={days[date]} href={href} label={label} />;
      })}
    </div>
  );
}
