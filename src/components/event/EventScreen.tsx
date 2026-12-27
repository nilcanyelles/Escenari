"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type MouseEvent, type MouseEventHandler } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import DiaTopActions from "@/components/DiaTopActions";
import Icon from "@/components/Icon";
import EventCallup from "@/components/event/EventCallup";
import EventInfo from "@/components/event/EventInfo";
import EventMoney from "@/components/event/EventMoney";
import EventPlaces from "@/components/event/EventPlaces";
import { EventTabs, EventTop } from "@/components/event/EventTop";
import { useSwipeTabs } from "@/components/event/useSwipeTabs";
import { setPersonCallupAction } from "@/app/(app)/concerts/actions";
import { publishBackupSearchAction, setMyAttendanceAction } from "@/app/(artist)/actions";
import { FORM_TAB, formTabs, openEvent, previewOnClick, type FormPart } from "@/lib/event-preview";
import { MONTH_ABBR, daysBetween, formatDateFull, today } from "@/lib/format";
import { eventHead, eventMoments, eventPlaces, eventTabs, comingLine, comingUp, outOfCallup, placeForPhase, type EventData, type EventPlace, type EventTab, type Moment } from "@/lib/event-screen";

// La pantalla per consultar un esdeveniment: la mateixa per a tothom, amb el
// que cadascú pot veure i fer (event-data.ts). Es toca el llapis i s'obre el
// formulari de sempre, a /editar.

export type Answer = "yes" | "no" | null;
export type EventCtx = {
  data: EventData; places: EventPlace[]; moments: Moment[];
  now: number | null; // null fins que hi ha rellotge (al servidor no se sap quina hora és per a qui mira)
  attendance: Record<string, string>; answer: (name: string, value: Answer) => void; busy: string;
  called: boolean; // si qui mira està convocat
  saved: boolean; // la còpia desada en aquest aparell: només per mirar
  fail: (text: string) => void; done: (text: string) => void; // avisos que marxen sols
  edit: (at: FormPart) => { href: string; onClick: MouseEventHandler }; // l'enllaç al formulari, amb només aquell apartat desplegat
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

// On s'era en obrir el formulari, per tornar-hi en sortir-ne: la pestanya, l'alçada
// i a quin punt de la pantalla hi havia el llapis que s'ha tocat.
type Left = { id: string; tab: EventTab; y: number; at: string; name: string; top: number };
let left: Left | null = null;
const nameOf = (el: Element) => el.getAttribute("aria-label") || el.textContent || "";

// Deixa el llapis tocat al mateix punt on era. El que s'acaba de desar pot fer moure
// els apartats i arribar una mica més tard: s'hi queda uns segons, o fins que es toca
// la pantalla. Un «Afegeix…» que ja s'ha omplert ara és el llapis del seu apartat.
function returnTo(page: Element, body: Element, was: Left) {
  const put = () => {
    const all = was.at ? [...page.querySelectorAll(`a[href$="#${was.at}"]`)] : [], el = all.find((x) => nameOf(x) === was.name) || all[0];
    page.scrollTo(0, el ? page.scrollTop + el.getBoundingClientRect().top - was.top : was.y);
  };
  const seen = new ResizeObserver(put), touches = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  const stop = () => { window.clearTimeout(end); seen.disconnect(); touches.forEach((t) => window.removeEventListener(t, settle)); };
  const settle = () => { if (left === was) left = null; stop(); };
  const end = window.setTimeout(settle, 4000);
  touches.forEach((t) => window.addEventListener(t, settle, { passive: true }));
  put();
  seen.observe(body);
  return stop;
}

// «saved»: sense cobertura, la còpia que hi ha desada en aquest aparell (app/sense-cobertura).
export default function EventScreen({ data, modal = false, clock, saved }: { data: EventData; modal?: boolean; clock?: number; saved?: { at: number; back: () => void } }) {
  const { concert: c, base, can, me } = data;
  const router = useRouter();
  const tabs = eventTabs(c.kind).filter((t) => !saved || t !== "balanc");
  const [tab, setTab] = useState<EventTab>(tabs[0]);
  const now = useNow(clock);

  const mark = useRef<HTMLDivElement>(null), page = () => mark.current?.closest(".route-modal-overlay");
  useEffect(() => {
    const hash = window.location.hash.slice(1) as EventTab;
    const first = tabs.includes(hash) ? hash : left?.id === c.id && tabs.includes(left.tab) ? left.tab : null;
    if (first) setTab(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // En tornar del formulari. Si s'hi havia entrat per un enllaç, aquesta pantalla no s'ha
  // tret mai de sota: se sap perquè torna a ser la seva adreça.
  const here = usePathname() === `${base}/concerts/${c.id}`;
  useEffect(() => {
    const on = page(), body = mark.current?.parentElement;
    if (here && left?.id === c.id && on && body) return returnTo(on, body, left);
  }, [here, c.id]);

  // La capçalera petita surt quan la gran ja ha marxat per dalt.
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

  const panel = useRef<HTMLDivElement>(null), beside = (by: 1 | -1) => tabs[tabs.indexOf(tab) + by];
  useSwipeTabs(panel, (by) => !!beside(by), (by) => pick(beside(by)));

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
  const list = `${base}/concerts`, form = `${list}/${c.id}/editar`, opening = { ...c, noMoney: !can.admin };
  const leave = (el?: Element, at = "") => { left = { id: c.id, tab, y: page()?.scrollTop || 0, at, name: el ? nameOf(el) : "", top: el?.getBoundingClientRect().top || 0 }; };
  const edit = (to: string, at?: FormPart) => {
    const href = `${form}#${to}`, show = previewOnClick(href, opening);
    return { href, onClick: (e: MouseEvent<HTMLAnchorElement>) => { leave(e.currentTarget, at); show(e); } };
  };
  const ctx: EventCtx = { data, places, moments, now, attendance, answer, busy, called, saved: !!saved, fail, done, edit: (at) => edit(at, at) };

  const back = modal || saved
    ? <button type="button" className="es-round" aria-label="Torna" title="Torna" onClick={() => (saved ? saved.back() : router.back())} data-help="esdeveniment-tornar"><Icon name="back" size={20} /></button>
    : <Link href={list} className="es-round" aria-label="Torna als esdeveniments" title="Torna als esdeveniments"><Icon name="back" size={20} /></Link>;
  const pencil = can.form && (
    <Link {...edit(formTabs(can.admin).find(([k]) => k === FORM_TAB[tab])?.[0] || "info")} className="es-round main" aria-label="Edita" title="Edita" data-help="esdeveniment-edita"><Icon name="pencil" size={20} /></Link>
  );
  const share = (sheet: boolean) => !saved && <DiaTopActions concert={c} band={data.band} iconBtnClass="es-round" showRouteSheet={sheet} canWhatsApp={can.admin} onEdit={can.form ? () => { leave(); openEvent(router, `${form}#ruta`, opening); } : undefined} />;
  const head = eventHead(c), soon = now === null ? null : comingUp(moments, c.date, now);

  return (
    <div className={"es" + (stuck ? " stuck" : "")}>
      {saved && <Offline at={saved.at} />}
      <div className="es-mini" aria-hidden={!stuck}>
        <div>{back}<div className="es-mini-t"><b>{head.town}</b><span>{soon ? [soon.now || soon.next, comingLine(soon)].filter(Boolean).join(". ") : head.title || formatDateFull(c.date)}</span></div>{pencil || share(false)}</div>
      </div>
      <EventTop e={c} today={data.today} back={back} tools={<>{share((c.kind || "bolo") === "bolo")}{pencil}</>}>
        <NowCard moments={moments} places={places} date={c.date} now={now} />
        {called && c.date >= data.today && c.status !== "cancel·lat" && <MyAnswer ctx={ctx} />}
      </EventTop>
      <div ref={mark} className="es-mark" />
      <div className="es-tabs-w"><EventTabs tabs={tabs} current={tab} onPick={pick} news={can.admin && data.claims?.some((x) => x.status === "pendent") ? { balanc: "hi ha despeses per acceptar" } : undefined} /></div>
      <div ref={panel} className="es-body" id="es-panel" role="tabpanel" aria-labelledby={"es-tab-" + tab}>
        {tab === "ubicacions" && <EventPlaces ctx={ctx} />}
        {tab === "informacio" && <EventInfo ctx={ctx} />}
        {tab === "convocatoria" && <EventCallup ctx={ctx} />}
        {tab === "balanc" && <EventMoney ctx={ctx} />}
      </div>
      {note && <div className="es-toast" role={note.bad ? "alert" : "status"}><Icon name={note.bad ? "alert" : "check"} size={18} />{note.text}</div>}
    </div>
  );
}

// L'avís que el que es veu és una còpia desada, i de quan és.
function Offline({ at }: { at: number }) {
  const [online, setOnline] = useState(false);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  const d = new Date(at), two = (n: number) => String(n).padStart(2, "0"), ago = daysBetween(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, today());
  const day = ago === 0 ? "avui" : ago === 1 ? "ahir" : `el ${d.getDate()} ${MONTH_ABBR[d.getMonth()]}`;
  return (
    <div className="es-offline" role="status">
      <Icon name={online ? "refresh" : "no-signal"} size={19} />
      <span><b>{online ? "Torna a haver-hi cobertura" : "Sense cobertura"}</b><small>Ho veus com estava {day} a les {two(d.getHours())}:{two(d.getMinutes())}</small></span>
      <button type="button" className="es-btn sm" onClick={() => window.location.reload()}>Actualitza</button>
    </div>
  );
}

function NowCard({ moments, places, date, now }: { moments: Moment[]; places: EventPlace[]; date: string; now: number | null }) {
  const c = now === null ? null : comingUp(moments, date, now), name = c && (c.now || c.next), place = name ? placeForPhase(name, places) : null;
  if (!c) return null;
  return (
    <section className="es-now" aria-label="Ara mateix">
      <div className="es-now-t">
        <small>{c.now ? <><i className="es-live" aria-hidden="true" />Ara</> : "A continuació"}</small>
        <b>{name}</b>
        {comingLine(c) && <span className="in">{comingLine(c)}</span>}
      </div>
      {place && <a className="es-go" href={place.href} target="_blank" rel="noreferrer" aria-label={`Anar-hi: ${place.name || place.label}`} title={`Anar-hi: ${place.name || place.label}`}><Icon name="pin" size={21} /></a>}
    </section>
  );
}

// La resposta de qui mira. Qui diu que no pot, des d'aquí busca suplent.
function MyAnswer({ ctx: { data, attendance, answer, busy, fail, saved } }: { ctx: EventCtx }) {
  const { me, concert: c } = data, mine = attendance[me];
  const [asking, setAsking] = useState(false);
  const [searching, setSearching] = useState(!!c.noSubstitute?.[me]);
  const [pending, start] = useTransition();
  const say = (value: Answer) => { setAsking(false); answer(me, value); };
  if (saved) return (
    <div className={"es-answer " + (mine === "yes" || mine === "no" ? mine : "ask")}>
      <b>{mine === "yes" ? <><Icon name="check" size={19} />Disponible</> : mine === "no" ? <><Icon name="x" size={19} />No disponible</> : "Encara no has respost"}</b>
    </div>
  );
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
