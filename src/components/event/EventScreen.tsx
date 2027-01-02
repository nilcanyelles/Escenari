"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type ComponentType, type MouseEvent, type MouseEventHandler } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import DeleteEventDialog from "@/components/DeleteEventDialog";
import DiaTopActions from "@/components/DiaTopActions";
import Icon, { type IconName } from "@/components/Icon";
import SaveChangesDialog from "@/components/SaveChangesDialog";
import EventCallup from "@/components/event/EventCallup";
import EventInfo from "@/components/event/EventInfo";
import EventMoney from "@/components/event/EventMoney";
import EventPlaces from "@/components/event/EventPlaces";
import NowCard, { useNow } from "@/components/event/NowCard";
import { EventTabs, EventTop } from "@/components/event/EventTop";
import { ShownPill, StatusPill } from "@/components/event/EventState";
import { useDoubleTapEdit } from "@/components/event/useDoubleTapEdit";
import { usePanes } from "@/components/event/usePanes";
import { deleteConcertAction, setPersonCallupAction } from "@/app/(app)/concerts/actions";
import { publishBackupSearchAction, setMyAttendanceAction } from "@/app/(artist)/actions";
import { canEditPart, isFormPart, openEvent, previewOnClick, takeNewEvent, type FormPart } from "@/lib/event-preview";
import { forgetLeft, landingOf, leaveEvent, leftFrom, type Landing, type Left } from "@/lib/event-return";
import { forgiveDeleted, noteDeleted } from "@/lib/event-deleted";
import { forgetEvent } from "@/lib/event-offline";
import { useDraftQuestion } from "@/lib/leave-question";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { MONTH_ABBR, daysBetween, formatDateFull, today } from "@/lib/format";
import { eventHead, eventMoments, eventPath, eventTitle, eventPlaces, eventTabs, comingLine, comingUp, isCalledTo, type EventData, type EventPlace, type EventTab, type Moment } from "@/lib/event-screen";
import { dayPending } from "@/lib/route-sheet";
import { liveOfEvent, type LiveGig } from "@/lib/now-playing";
import { codeOf, eventAt, paths } from "@/lib/paths";
import { useAddress } from "@/lib/use-address";
import { windowTitle } from "@/lib/titles";

// La pantalla per consultar un esdeveniment: la mateixa per a tothom, amb el
// que cadascú pot veure i fer (event-data.ts). Tocant dos cops un bloc s'edita: el
// formulari de sempre, a /editar, s'obre per aquell apartat, i en sortir-ne es torna
// on es veu l'última cosa que s'hi ha tocat (lib/event-return.ts).

export type Answer = "yes" | "no" | null;
export type EventCtx = {
  data: EventData; places: EventPlace[]; moments: Moment[];
  live: LiveGig | null; // de quan a quan és en curs, i les fases amb els viatges
  now: number | null; // null fins que hi ha rellotge (al servidor no se sap quina hora és per a qui mira)
  attendance: Record<string, string>; answer: (name: string, value: Answer) => void; busy: string;
  called: boolean; // si qui mira està convocat
  saved: boolean; // la còpia desada en aquest aparell: només per mirar
  fail: (text: string) => void; done: (text: string, undo?: () => void) => void; // avisos que marxen sols; amb «undo», es pot desfer
  edit: (at: FormPart) => { href: string; onClick: MouseEventHandler }; // l'enllaç al formulari, amb només aquell apartat desplegat
  hint: (mouse?: boolean) => void; // «Toca dos cops per editar»
  remove?: () => void; // pregunta si s'elimina l'esdeveniment; no hi és si qui mira no pot
  // El que amb dos tocs no obre el formulari (un viatge, la formació, els detalls): qui ho fa.
  editors: Map<string, (id: string) => void>;
  holdDraft: (d: Draft | null) => void; after: (go: () => void) => void; // hi ha un text a mig escriure: abans de marxar, es pregunta
  landing: FormPart | ""; // on s'ha arribat en tornar del formulari
  away: boolean; // la pestanya només es veu de passada, mentre es llisca (usePanes): encara no demana res
};
const PANES: Record<EventTab, ComponentType<{ ctx: EventCtx }>> = { ubicacions: EventPlaces, informacio: EventInfo, convocatoria: EventCallup, balanc: EventMoney };
const HOW = { touch: "Toca dos cops per editar", mouse: "Fes doble clic per editar" };
type Draft = { save: () => Promise<boolean>; drop: () => void };

/** El que porta un bloc que es pot editar tocant-lo dos cops: quin apartat del formulari
 *  és («parts»; el primer, el que s'obre) i, si s'edita d'una altra manera, com («how»). */
export function editable({ data, saved }: Pick<EventCtx, "data" | "saved">, parts: FormPart | FormPart[], how?: string) {
  const all = Array.isArray(parts) ? parts : [parts], may = !saved && canEditPart(data.can, all[0]);
  return { "data-part": all.join(" "), "data-edit": may ? how || all[0] : undefined };
}
/** Qui respon a dos tocs en un bloc amb data-edit="key" o "key:id". */
export function useEditAction({ editors }: Pick<EventCtx, "editors">, key: string, run: ((id: string) => void) | null) {
  useEffect(() => {
    if (!run) return;
    editors.set(key, run);
    return () => { if (editors.get(key) === run) editors.delete(key); };
  });
}

// Si qui mira hi està convocat.
function isCalled({ concert: c, band, me, formations }: EventData): boolean {
  return isCalledTo(c, band, me, formations.find((f) => f.id === c.formationId)?.slots);
}

// En tornar del formulari: porta la pantalla on toca i ressalta un moment el que s'ha
// editat. El que s'acaba de desar pot arribar una mica més tard i fer moure els apartats:
// s'hi queda uns segons, o fins que es toca la pantalla. Si l'apartat ha quedat buit, és
// el seu «Afegeix…», que porta la mateixa clau.
function settleAt(page: Element, root: Element, was: Left, to: Landing) {
  let shown: Element | null = null;
  const calm = Date.now() + 1500, find = () => {
    if (!to.part || to.part === "info/dades") return null;
    const part = [...root.querySelectorAll(`[data-part~="${to.part}"]`)], place = to.place && root.querySelector(`[data-place="${CSS.escape(to.place)}"]`);
    return place || part[0] || null;
  };
  const put = () => {
    const el = find(), head = (root.querySelector(".es-mini") as HTMLElement).offsetHeight + (root.querySelector(".es-tabs-w") as HTMLElement).offsetHeight + 12;
    if (!el) page.scrollTo(0, to.y);
    else {
      // Un lloc, amb el mapa si hi cap sencer. Si es veu tot sense baixar gens, es queda a dalt.
      const map = el.closest(".es-map"), room = page.clientHeight - head - 14, own = map && map.getBoundingClientRect().height < room ? map : el, r = own.getBoundingClientRect();
      const top = r.top + page.scrollTop - page.getBoundingClientRect().top;
      page.scrollTo(0, top + r.height < page.clientHeight - 24 ? 0 : top - head);
    }
    const mark = to.part === "info/dades" ? root.querySelector(".es-who") : el;
    if (mark && mark !== shown && Date.now() < calm) { shown?.classList.remove("part-here"); shown = mark; mark.classList.add("part-here"); window.setTimeout(() => mark.classList.remove("part-here"), 1900); }
  };
  const seen = new ResizeObserver(put), touches = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
  const stop = () => { window.clearTimeout(end); seen.disconnect(); touches.forEach((t) => window.removeEventListener(t, settle)); };
  const settle = () => { forgetLeft(was); stop(); };
  const end = window.setTimeout(settle, 4000);
  touches.forEach((t) => window.addEventListener(t, settle, { passive: true }));
  put();
  seen.observe(root);
  return stop;
}

// «asked»: la pestanya que demana l'adreça, si se sap des del servidor.
// «saved»: sense cobertura, la còpia que hi ha desada en aquest aparell (app/sense-cobertura).
export default function EventScreen({ data, modal = false, clock, asked, saved }: { data: EventData; modal?: boolean; clock?: number; asked?: string; saved?: { at: number; back: () => void } }) {
  const { concert: c, can, me } = data;
  // El títol de la finestra: oberta per sobre d'una altra pantalla, Next no posa el de la pàgina.
  useEffect(() => { document.title = windowTitle(eventTitle(c).title); }, [c]);
  const router = useRouter();
  const tabs = eventTabs(c.kind).filter((t) => !saved || t !== "balanc");
  // En tornar del formulari, la pestanya on toca ja des del primer moment.
  const from = leftFrom(c.id), [tab, setTab] = useState<EventTab>(() => (from ? landingOf(from, tabs).tab : tabs.find((t) => t === asked) || tabs[0]));
  const now = useNow(clock);

  const root = useRef<HTMLDivElement>(null), mark = useRef<HTMLDivElement>(null), page = () => mark.current?.closest(".route-modal-overlay");
  // Si s'hi havia entrat per un enllaç, aquesta pantalla no s'ha tret mai de sota: se sap que
  // s'hi torna perquè torna a ser la seva adreça.
  const open = eventAt(usePathname()), here = open?.code === codeOf(c.id) && open.at !== "editar";
  // L'adreça porta el nom i la pestanya. En entrar-hi mana ella: fins que no s'ha obert la que diu, no es toca.
  const first = useRef<EventTab | null>(null);
  useAddress(eventPath(c, tab), () => { if (first.current && first.current !== tab) return false; first.current = null; return true; });
  const [landing, setLanding] = useState<{ was: Left; to: Landing } | null>(null);
  useIsomorphicLayoutEffect(() => {
    if (!here) return;
    // Abans la pestanya anava al darrere («#convocatoria»), i els trajectes eren al formulari («#viatges»).
    const was = leftFrom(c.id), hash = window.location.hash.slice(1), at = hash || eventAt(window.location.pathname)?.at, to = was && landingOf(was, tabs);
    const go = to ? to.tab : tabs.find((t) => t === at || (at === "viatges" && t === "ubicacions"));
    if (go) { first.current = go; setTab(go); }
    if (was && to) setLanding({ was, to });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here, c.id]);
  useIsomorphicLayoutEffect(() => {
    const on = page();
    if (!landing || landing.to.tab !== tab || !on || !root.current) return;
    return settleAt(on, root.current, landing.was, landing.to);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landing]);

  // La capçalera petita surt quan la gran ja ha marxat per dalt.
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = mark.current;
    if (!el) return;
    const seen = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.top < 200), { root: el.closest(".route-modal-overlay"), rootMargin: "-55px 0px 0px" });
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  // Un text a mig escriure (EventNotes): ni es canvia de pestanya ni se'n surt sense preguntar-ho.
  const draft = useRef<Draft | null>(null), [drafting, setDrafting] = useState(false);
  const [asking, setAsking] = useState<{ go: () => void } | null>(null), [saving, setSaving] = useState(false);
  const holdDraft = useCallback((d: Draft | null) => { draft.current = d; setDrafting(!!d); }, []);
  const ask = useCallback((go: () => void) => setAsking({ go }), []), release = useDraftQuestion(drafting, ask);
  const after = (go: () => void) => { if (draft.current) ask(go); else go(); };
  const settle = async (keep: boolean) => {
    const d = draft.current, go = asking!.go;
    if (keep && d) { setSaving(true); const ok = await d.save(); setSaving(false); if (!ok) { setAsking(null); return; } } else d?.drop();
    setAsking(null);
    await release();
    go();
  };

  // Passar de pestanya: les dues de costat, seguint el dit (usePanes).
  const panes = usePanes({
    tabs, tab, root, mark, stay: () => (draft.current ? ask : null),
    onTab: setTab,
  });
  const pick = (t: EventTab) => { if (t === tab) return; if (draft.current) ask(() => setTab(t)); else panes.go(t); };

  // Les respostes, totes aquí: la meva surt a dalt i també a Convocatòria.
  const [attendance, setAttendance] = useState<Record<string, string>>(c.attendance || {});
  useEffect(() => setAttendance(c.attendance || {}), [c.attendance]);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ text: string; bad: boolean; icon?: IconName; undo?: () => void } | null>(null);
  const fail = useCallback((text: string) => setNote({ text, bad: true }), []), done = useCallback((text: string, undo?: () => void) => setNote({ text, bad: false, undo }), []);
  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(null), note.undo ? 7000 : note.bad ? 5000 : note.icon ? 2200 : 3500);
    return () => window.clearTimeout(t);
  }, [note]);
  // Si ja n'hi ha un de posat, no es repeteix ni el tapa.
  const hint = useCallback((mouse?: boolean) => setNote((n) => n || { text: HOW[mouse ? "mouse" : "touch"], bad: false, icon: "hand" }), []);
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
  const live = useMemo(() => liveOfEvent(data, moments), [data, moments]);
  const called = isCalled(data);
  const list = paths.events, form = eventPath(c, "editar"), opening = { ...c, noMoney: !can.admin };
  const leave = () => leaveEvent({ id: c.id, tab, y: page()?.scrollTop || 0 });
  const openForm = (to: string) => after(() => { leave(); openEvent(router, `${form}#${to}`, opening); });
  const edit = (at: FormPart) => {
    const href = `${form}#${at}`, show = previewOnClick(href, opening);
    return { href, onClick: (e: MouseEvent<HTMLAnchorElement>) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
      if (draft.current) { e.preventDefault(); openForm(at); return; }
      leave(); show(e);
    } };
  };
  const [editors] = useState(() => new Map<string, (id: string) => void>());
  useDoubleTapEdit(root, (what) => {
    const [key, id = ""] = what.split(":"), own = editors.get(key);
    if (own) after(() => own(id)); else if (isFormPart(what)) openForm(what);
  }, hint);
  // Eliminar-lo, qui també ho pot fer des de la llista. En acabat es torna on s'era.
  const [removing, setRemoving] = useState<"" | "ask" | "busy">("");
  const remove = async () => {
    setRemoving("busy");
    noteDeleted(c.id);
    try { await deleteConcertAction(c.id); } catch { forgiveDeleted(c.id); setRemoving(""); fail("No s'ha pogut eliminar. Torna-ho a provar."); return; }
    forgetEvent(c.id).catch(() => {}); // ni a la còpia per mirar sense cobertura
    if (modal) router.back(); else router.replace(list);
  };
  const ctx: EventCtx = { remove: can.events && !saved ? () => after(() => setRemoving("ask")) : undefined, data, places, moments, live, now, attendance, answer, busy, called, saved: !!saved, fail, done, edit, hint, editors, holdDraft, after, landing: landing?.to.part || "", away: panes.moving };
  const mayEdit = can.form && !saved, header = editable(ctx, "info/dades");
  // S'acaba de crear: es diu un sol cop com s'edita.
  useEffect(() => {
    if (mayEdit && takeNewEvent(c.id)) setNote({ text: HOW[window.matchMedia("(hover: hover) and (pointer: fine)").matches ? "mouse" : "touch"], bad: false, icon: "hand" });
  }, [mayEdit, c.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const goBack = () => after(() => (saved ? saved.back() : router.back()));
  const back = modal || saved
    ? <button type="button" className="es-round" aria-label="Torna" title="Torna" onClick={goBack} data-help="esdeveniment-tornar"><Icon name="back" size={20} /></button>
    : <Link href={list} className="es-round" aria-label="Torna als esdeveniments" title="Torna als esdeveniments" onClick={(e) => { if (draft.current) { e.preventDefault(); after(() => router.push(list)); } }}><Icon name="back" size={20} /></Link>;
  const share = (sheet: boolean) => !saved && <DiaTopActions concert={c} band={data.band} iconBtnClass="es-round" link={eventPath(c, tab)} showRouteSheet={sheet} canWhatsApp={can.admin} onEdit={can.form ? () => openForm("ruta") : undefined} />;
  const head = eventHead(c), soon = now === null ? null : comingUp(live, now);

  return (
    <div ref={root} className={"es" + (stuck ? " stuck" : "")}>
      {saved && <Offline at={saved.at} />}
      <div className="es-mini" aria-hidden={!stuck}>
        <div data-edit={header["data-edit"]}>{back}<div className="es-mini-t"><b>{head.town}</b><span>{soon ? `${soon.phase.name}. ${comingLine(soon)}` : head.title || (dayPending(c) ? "Dia per decidir" : formatDateFull(c.date))}</span></div>{share(false)}</div>
      </div>
      <EventTop e={c} today={data.today} back={back} zone={header} tools={share((c.kind || "bolo") === "bolo")}
        pickDay={mayEdit && <Link {...edit("info/dades")} className="es-btn lilac sm es-day"><Icon name="calendar" size={17} />Tria el dia</Link>}
        state={mayEdit && <StatusPill ctx={ctx} />} shown={mayEdit && <ShownPill ctx={ctx} />}
        keyEdit={mayEdit && <Link {...edit("info/dades")} className="es-key">Edita l&apos;esdeveniment</Link>}>
        <NowCard gig={live} places={places} navApp={data.navApp} now={now} />
        {called && c.date >= data.today && c.status !== "cancel·lat" && <MyAnswer ctx={ctx} />}
      </EventTop>
      <div ref={mark} className="es-mark" />
      <div className="es-tabs-w"><EventTabs bar={panes.bar} tabs={tabs} current={tab} onPick={pick} news={can.admin && data.claims?.some((x) => x.status === "pendent") ? { balanc: "hi ha despeses per acceptar" } : undefined} /></div>
      <div ref={panes.wrap} className="es-panes">
        {panes.shown.map((t) => {
          const Pane = PANES[t], on = t === tab;
          return <div key={t} data-pane={t} className={"es-body" + (on ? "" : " es-side")} id={on ? "es-panel" : undefined} role={on ? "tabpanel" : undefined} aria-labelledby={on ? "es-tab-" + t : undefined} aria-hidden={!on || undefined} inert={!on}><Pane ctx={ctx} /></div>;
        })}
      </div>
      {note && <div className="es-toast" role={note.bad ? "alert" : "status"}><Icon name={note.icon || (note.bad ? "alert" : "check")} size={18} /><span>{note.text}</span>{note.undo && <button type="button" onClick={() => { setNote(null); note.undo!(); }}><Icon name="undo" size={16} />Desfés</button>}</div>}
      {removing && <DeleteEventDialog kind={c.kind} name={eventTitle(c).title} busy={removing === "busy"} onConfirm={() => { void remove(); }} onCancel={() => setRemoving("")} />}
      {asking && <SaveChangesDialog busy={saving} onSave={() => { void settle(true); }} onDiscard={() => { void settle(false); }} onStay={() => setAsking(null)} />}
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
