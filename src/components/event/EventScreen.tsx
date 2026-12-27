"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type MouseEventHandler } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import DiaTopActions from "@/components/DiaTopActions";
import Icon from "@/components/Icon";
import EventCallup from "@/components/event/EventCallup";
import EventInfo from "@/components/event/EventInfo";
import EventMoney from "@/components/event/EventMoney";
import EventPlaces from "@/components/event/EventPlaces";
import { EventTabs, EventTop, eventLine } from "@/components/event/EventTop";
import { setPersonCallupAction } from "@/app/(app)/concerts/actions";
import { publishBackupSearchAction, setMyAttendanceAction } from "@/app/(artist)/actions";
import { openEvent, previewOnClick } from "@/lib/event-preview";
import { eventMoments, eventPlaces, eventTabs, eventTitle, nowAndNext, outOfCallup, placeForPhase, untilText, type EventData, type EventPlace, type EventTab, type Moment } from "@/lib/event-screen";

// La pantalla per consultar un esdeveniment: la mateixa per a tothom, amb el
// que cadascú pot veure i fer (event-data.ts). Es toca el llapis i s'obre el
// formulari de sempre, a /editar.

export type Answer = "yes" | "no" | null;
export type EventCtx = {
  data: EventData; places: EventPlace[]; moments: Moment[];
  now: number | null; // null fins que hi ha rellotge (al servidor no se sap quina hora és per a qui mira)
  attendance: Record<string, string>; answer: (name: string, value: Answer) => void; busy: string;
  called: boolean; // si qui mira està convocat
  fail: (text: string) => void; done: (text: string) => void; // avisos que marxen sols
  edit: (at?: string) => { href: string; onClick: MouseEventHandler }; // l'enllaç al formulari, per la pestanya que toqui
};

// L'hora, al dia. "clock": una hora fixa, per fer proves.
function useNow(clock?: number): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (clock) { setNow(clock); return; }
    const tick = () => setNow(Date.now());
    tick();
    const t = window.setInterval(tick, 20000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [clock]);
  return now;
}

// Si qui mira hi està convocat.
function isCalled({ concert: c, band, me, formations }: EventData): boolean {
  return !!me && !outOfCallup(c, band, formations.find((f) => f.id === c.formationId)?.slots)[me];
}

// La pestanya on s'era en obrir el formulari, per tornar-hi en sortir-ne.
let left: { id: string; tab: EventTab } | null = null;

export default function EventScreen({ data, modal = false, clock }: { data: EventData; modal?: boolean; clock?: number }) {
  const { concert: c, base, can, me } = data;
  const router = useRouter();
  const tabs = eventTabs(c.kind);
  const [tab, setTab] = useState<EventTab>(tabs[0]);
  const now = useNow(clock);

  useEffect(() => {
    const kept = left?.id === c.id ? left.tab : null, hash = window.location.hash.slice(1) as EventTab;
    left = null;
    const first = tabs.includes(hash) ? hash : kept && tabs.includes(kept) ? kept : null;
    if (first) setTab(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // La capçalera petita surt quan la gran ja ha marxat per dalt.
  const mark = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = mark.current;
    if (!el) return;
    const seen = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < 200), { root: el.closest(".route-modal-overlay"), rootMargin: "-55px 0px 0px" });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const pick = (t: EventTab) => {
    setTab(t);
    window.history.replaceState(window.history.state, "", "#" + t);
    // En canviar de pestanya amb la capçalera amagada, es comença pel principi.
    if (stuck) mark.current?.scrollIntoView();
  };

  // Les respostes, totes aquí: la meva surt a dalt i també a Convocatòria.
  const [attendance, setAttendance] = useState<Record<string, string>>(c.attendance || {});
  useEffect(() => setAttendance(c.attendance || {}), [c.attendance]);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const fail = useCallback((text: string) => setNote({ text, bad: true }), []), done = useCallback((text: string) => setNote({ text, bad: false }), []);
  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(null), note.bad ? 5000 : 3500);
    return () => window.clearTimeout(t);
  }, [note]);
  const answer = async (name: string, value: Answer) => {
    if (busy) return;
    const before = attendance, next = { ...attendance };
    if (value) next[name] = value; else delete next[name];
    setAttendance(next);
    setBusy(name);
    try {
      if (name === me) await setMyAttendanceAction(c.id, value); else await setPersonCallupAction(c.id, name, { answer: value });
      router.refresh();
    } catch {
      setAttendance(before);
      fail("No s'ha pogut desar la resposta. Torna-ho a provar.");
    }
    setBusy("");
  };

  const places = useMemo(() => eventPlaces(c, data.navApp), [c, data.navApp]);
  const moments = useMemo(() => eventMoments(c), [c]);
  const called = isCalled(data);
  const list = `${base}/concerts`, form = `${list}/${c.id}/editar`;
  const leave = () => { left = { id: c.id, tab }; };
  const edit: EventCtx["edit"] = (at) => {
    const href = at ? `${form}#${at}` : form, show = previewOnClick(href, c);
    return { href, onClick: (e) => { leave(); show(e); } };
  };
  const ctx: EventCtx = { data, places, moments, now, attendance, answer, busy, called, fail, done, edit };

  const back = modal
    ? <button type="button" className="es-round" aria-label="Torna" title="Torna" onClick={() => router.back()} data-help="esdeveniment-tornar"><Icon name="back" size={20} /></button>
    : <Link href={list} className="es-round" aria-label="Torna als esdeveniments" title="Torna als esdeveniments"><Icon name="back" size={20} /></Link>;
  const pencil = can.form && (
    <Link {...edit()} className="es-round main" aria-label="Edita" title="Edita" data-help="esdeveniment-edita"><Icon name="pencil" size={20} /></Link>
  );
  const share = (sheet: boolean) => <DiaTopActions concert={c} band={data.band} iconBtnClass="es-round" showRouteSheet={sheet} canWhatsApp={can.admin} onEdit={can.form ? () => { leave(); openEvent(router, `${form}#ruta`, c); } : undefined} />;
  const soon = upNext(moments, places, c.date, now);

  return (
    <div className={"es" + (stuck ? " stuck" : "")}>
      <div className="es-mini" aria-hidden={!stuck}>
        <div>{back}<div className="es-mini-t"><b>{eventTitle(c).title}</b><span>{soon ? `${soon.name}, d'aquí a ${untilText(soon.left)}` : eventLine(c)}</span></div>{pencil || share(false)}</div>
      </div>
      <EventTop e={c} today={data.today} back={back} tools={<>{share((c.kind || "bolo") === "bolo")}{pencil}</>}>
        <NowCard moments={moments} places={places} date={c.date} now={now} />
        {called && c.date >= data.today && c.status !== "cancel·lat" && <MyAnswer ctx={ctx} />}
      </EventTop>
      <div ref={mark} className="es-mark" />
      <div className="es-tabs-w"><EventTabs tabs={tabs} current={tab} onPick={pick} news={can.admin && data.claims?.some((x) => x.status === "pendent") ? { balanc: "hi ha despeses per acceptar" } : undefined} /></div>
      <div className="es-body" id="es-panel" role="tabpanel" aria-labelledby={"es-tab-" + tab}>
        {tab === "ubicacions" && <EventPlaces ctx={ctx} />}
        {tab === "informacio" && <EventInfo ctx={ctx} />}
        {tab === "convocatoria" && <EventCallup ctx={ctx} />}
        {tab === "balanc" && <EventMoney ctx={ctx} />}
      </div>
      {note && <div className="es-toast" role={note.bad ? "alert" : "status"}><Icon name={note.bad ? "alert" : "check"} size={18} />{note.text}</div>}
    </div>
  );
}

// El que ve: la fase següent, amb quant falta i on és.
function upNext(moments: Moment[], places: EventPlace[], date: string, now: number | null) {
  if (now === null) return null;
  const { cur, next, live } = nowAndNext(moments, date, now), n = moments[next];
  if (!live || !n) return null;
  return { name: n.name, time: n.time, left: n.at - now, during: moments[cur]?.name || "", place: placeForPhase(n.name, places) };
}

function NowCard({ moments, places, date, now }: { moments: Moment[]; places: EventPlace[]; date: string; now: number | null }) {
  const n = upNext(moments, places, date, now);
  if (!n) return null;
  return (
    <section className="es-now" aria-label="Ara toca">
      <div className="es-now-t"><small>{n.during ? `Ara: ${n.during.toLowerCase()}` : "Ara toca"}</small><b>{n.name}</b><span className="in">{`d'aquí a ${untilText(n.left)} · ${n.time}`}</span></div>
      {n.place && <a className="es-go" href={n.place.href} target="_blank" rel="noreferrer" aria-label={`Anar-hi: ${n.place.name || n.place.label}`} title={`Anar-hi: ${n.place.name || n.place.label}`}><Icon name="nav" size={21} /></a>}
    </section>
  );
}

// La resposta de qui mira. Qui diu que no pot, des d'aquí busca suplent.
function MyAnswer({ ctx: { data, attendance, answer, busy, fail } }: { ctx: EventCtx }) {
  const { me, concert: c } = data, mine = attendance[me];
  const [asking, setAsking] = useState(false);
  const [searching, setSearching] = useState(!!c.noSubstitute?.[me]);
  const [pending, start] = useTransition();
  const say = (value: Answer) => { setAsking(false); answer(me, value); };
  if (asking || (mine !== "yes" && mine !== "no")) return (
    <div className="es-answer ask" data-help="assistencia-botons">
      <b>Hi vas?</b>
      <button type="button" className="es-btn yes sm" disabled={!!busy} onClick={() => say("yes")}><Icon name="check" size={17} />Disponible</button>
      <button type="button" className="es-btn no sm" disabled={!!busy} onClick={() => say("no")}>No disponible</button>
    </div>
  );
  return (
    <div className={"es-answer " + mine} data-help="assistencia-botons">
      <b><Icon name={mine === "yes" ? "check" : "x"} size={19} />{mine === "yes" ? "Disponible" : "No disponible"}</b>
      {mine === "no" && !(c.substitutes || {})[me] && (searching
        ? <span className="es-pill"><Icon name="search" size={13} />Buscant suplent</span>
        : <button type="button" className="es-btn sm" disabled={pending} title="Busca un suplent a Escenari" onClick={() => start(async () => {
            const done = await publishBackupSearchAction(c.id).catch(() => null);
            if (done?.ok) setSearching(true); else fail("No s'ha pogut publicar la cerca. Torna-ho a provar.");
          })}><Icon name="search" size={16} />Suplent</button>)}
      <button type="button" className="es-btn sm" disabled={!!busy} onClick={() => setAsking(true)}>Canvia</button>
    </div>
  );
}
