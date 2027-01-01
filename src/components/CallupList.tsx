"use client";

import { useLayoutEffect, useRef, type PointerEvent, type RefObject } from "react";
import type { StageGrab } from "@/components/FormationCallup";
import Icon from "@/components/Icon";
import VerifiedTick from "@/components/VerifiedTick";
import { CrewRoleSvg, crewRoleIconKey } from "@/lib/crewRoles";
import { useShorterNames } from "@/components/useShorterNames";
import { doesThere, isChosen, slotPeople, stageMove } from "@/lib/callup";
import { unavailText } from "@/lib/format";
import { slotLabel } from "@/lib/formation-layout";
import { instrumentIconFor, instrumentsFor, personPhotoDataUri, splitInstruments } from "@/lib/tags";
import { normalize } from "@/lib/text";
import type { Concert, FormationSlot, Person } from "@/lib/types";

// La gent d'una convocatòria, en una sola llista amb dues pestanyes: músics i crew. La
// mateixa al formulari i a la pantalla de l'esdeveniment. Amb una plaça de la formació
// triada («pick»), primer surt qui hi pot anar i la resta queda apagada: tocar algú l'hi
// posa. Sense cap de triada, tocar algú obre el seu panell (PersonSheet).

export type CallupSide = "music" | "crew";
export type CallupSaid = "yes" | "wait" | "no" | "out"; // out: no convocat
export type CallupPerson = {
  name: string; said: CallupSaid;
  chosen: boolean; // ja s'ha triat que hi vagi: té plaça a la formació, o se l'ha convocat a mà
  does: { name: string; now: boolean }[]; crew?: boolean; // tot el que toca (o fa), primer el que hi fa aquell dia (now)
  photo?: string | null; linked?: string; me?: boolean; // linked: què diu la marca de qui té usuari
  cover?: string; warn?: string; // qui el cobreix, o si se'n busca suplent; si no està disponible aquell dia
  guest?: string; // no és del grup: què hi fa
  covers?: string; // a qui cobreix: el seu panell és on es confirma o es treu el suplent
};
export type CallupPick = { slot: string; instrument: string; label: string; person: string; seated: string[] }; // person: qui hi ha ara; seated: tots els que ja tenen plaça

const SAYS: Record<CallupSaid, string> = { yes: "disponible", wait: "pendent de confirmar", no: "no disponible", out: "no convocat" };
const RANK: Record<CallupSaid, number> = { yes: 1, wait: 2, out: 3, no: 8 };
const same = (a: string, b: string) => normalize(a) === normalize(b);
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** La gent d'un esdeveniment, per pestanyes: primer els convocats, per l'ordre de les places que tenen, i al final els que no ho estan. */
export function callupPeople({ members, crew, slots, assignments, excluded, attendance, roles, isOut, substitutes, confirmed, requests = [], unavail = {}, photos, account, me }: {
  members: Person[]; crew: Person[]; slots: FormationSlot[] | null | undefined; assignments: Record<string, string>; excluded: Record<string, boolean>;
  attendance: Record<string, string>; roles: Concert["personRoles"]; isOut: (name: string) => boolean; substitutes: Record<string, string>; confirmed: Record<string, boolean>;
  requests?: { memberName: string; status: string; applications: unknown[] }[]; unavail?: Record<string, string>; // només per a qui ho pot veure
  photos: Record<string, string>; account: (name: string) => string | undefined; me?: string; // account: què diu la marca de qui té usuari
}): Record<CallupSide, CallupPerson[]> {
  const placed = slotPeople(slots, assignments), has = (name: string) => placed.filter((p) => same(p.name, name)).map((p) => p.instrument);
  const ours = (name: string) => [...members, ...crew].some((m) => same(m.name, name)) || placed.some((p) => same(p.name, name)); // ja hi té la seva fila
  const entry = (m: Person, crew: boolean): CallupPerson => {
    const name = m.name, out = isOut(name), all = crew ? splitInstruments(m.role) : instrumentsFor(m), now = out ? [] : doesThere(m, crew, slots, assignments, roles);
    const said = attendance[name], away = !out && said === "no", sub = away ? substitutes[name] : "", asked = away ? requests.find((r) => r.memberName === name && r.status === "oberta") : undefined, n = asked?.applications.length || 0;
    return {
      name, crew, said: out ? "out" : said === "yes" || said === "no" ? said : "wait", chosen: !out && (crew || isChosen(name, excluded, slots, assignments)),
      does: [...now.map((x) => ({ name: x, now: true })), ...all.filter((x) => !now.some((y) => same(x, y))).map((x) => ({ name: x, now: false }))],
      photo: photos[normalize(name)], linked: account(name), me: !!me && same(name, me),
      cover: sub && ours(sub) ? `Hi va ${sub}${confirmed[name] ? "" : ", per confirmar"}` : asked && !sub ? (n ? `Suplent: ${n} ${n === 1 ? "candidatura" : "candidatures"}` : "Se'n busca suplent") : undefined,
      warn: !out && unavail[name] ? unavailText(unavail[name]) : undefined,
    };
  };
  const at = (p: CallupPerson) => { const i = placed.findIndex((x) => same(x.name, p.name)); return p.said === "out" ? 2000 : i < 0 ? 999 : i; };
  // Qui té plaça sense ser del grup.
  const guests = [...new Set(placed.map((p) => p.name).filter((name) => ![...members, ...crew].some((m) => same(m.name, name))))].map((name): CallupPerson => ({ name, said: "yes", chosen: true, guest: "Suplent", does: [...new Set(has(name))].map((x) => ({ name: x, now: true })) }));
  // Cada suplent de fora del grup, just a sota de qui cobreix; si en cobreix més d'un, un sol cop.
  const covered = (list: CallupPerson[]) => {
    const subs = new Map<string, CallupPerson>();
    return list.flatMap((p) => {
      const name = p.said === "no" && !p.guest ? (substitutes[p.name] || "").trim() : "", seen = subs.get(normalize(name)), does = p.does.filter((x) => x.now);
      if (!name || ours(name)) return [p];
      if (seen) { seen.guest += `, ${p.name}`; seen.does.push(...does.filter((x) => !seen.does.some((y) => same(x.name, y.name)))); return [p]; }
      const sub: CallupPerson = { name, crew: p.crew, said: confirmed[p.name] ? "yes" : "wait", chosen: true, does: [...does], photo: photos[normalize(name)], guest: `Suplent de ${p.name}`, covers: p.name };
      subs.set(normalize(name), sub);
      return [p, sub];
    });
  };
  const sort = (list: CallupPerson[]) => covered(list.sort((a, b) => at(a) - at(b)));
  return { music: sort([...members.map((m) => entry(m, false)), ...guests]), crew: sort(crew.filter((c) => !members.some((m) => same(m.name, c.name))).map((c) => entry(c, true))) };
}
/** Quina pestanya es veu: la triada, si a totes dues hi ha algú. */
export const callupSide = (people: Record<CallupSide, CallupPerson[]>, side: CallupSide): CallupSide => (people.music.length && people.crew.length ? side : people.music.length ? "music" : "crew");
/** La plaça triada, com la necessita la llista. */
export function callupPick(slots: FormationSlot[] | null | undefined, assignments: Record<string, string>, slot: string | null): CallupPick | null {
  const s = slot ? slots?.find((x) => x.id === slot) : undefined;
  return s ? { slot: s.id, instrument: s.instrument, label: slotLabel(slots!, s), person: (assignments[s.id] || "").trim(), seated: slotPeople(slots, assignments).map((p) => p.name) } : null;
}

export function CallupTabs({ side, onSide, count, people, hang = false, help }: {
  side: CallupSide; onSide: (side: CallupSide) => void; count: Record<CallupSide, { yes: number; total: number }>;
  people: Record<CallupSide, CallupPerson[]>; hang?: boolean; help?: string; // hang: penja de la pestanya de convocatòria
}) {
  return (
    <div className={hang ? "fm-seg es-hang" : "cl-tabs"} role="group" aria-label="Qui es mira">
      {(["music", "crew"] as const).map((k) => (
        <button key={k} type="button" aria-pressed={side === k} data-help={k === "crew" ? help : undefined} onClick={() => onSide(k)}>
          {!hang && <Icon name={k === "crew" ? "headphones" : "music"} size={18} />}{k === "crew" ? "Crew" : "Músics"} <small>{count[k].yes}/{count[k].total}</small>
          {people[k].some((p) => p.said === "wait") && <><i className="cl-dot" /><span className="sr-only">, hi ha gent pendent de confirmar</span></>}
        </button>
      ))}
    </div>
  );
}

export function CallupRows({ people, pick, grab, busy = false, mayAnswer, onAnswer, onOpen, onBack, help }: {
  people: CallupPerson[]; pick?: CallupPick | null; grab?: RefObject<StageGrab | null>; busy?: boolean;
  mayAnswer: (name: string) => boolean; onAnswer: (name: string, value: "yes" | "no" | null) => void;
  onOpen?: (name: string) => void; onBack?: (name: string) => void; help?: string; // sense «onOpen», només es mira
}) {
  const list = useRef<HTMLDivElement>(null), rows = useRef(new Map<string, HTMLDivElement>()), was = useRef<{ order: string; at: Map<string, number> } | null>(null);
  const fits = (p: CallupPerson) => !!pick && !p.guest && !p.crew && p.does.some((x) => same(x.name, pick.instrument));
  const rank = (p: CallupPerson) => (!fits(p) ? 99 : same(p.name, pick!.person) ? 0 : RANK[p.said] + (pick!.seated.some((n) => same(n, p.name)) ? 4 : 0));
  const shown = pick ? [...people].sort((a, b) => rank(a) - rank(b)) : people, order = shown.map((p) => p.name).join("|");

  // Quan algú canvia de lloc, hi va davant dels ulls.
  const doing = JSON.stringify(Object.fromEntries(shown.map((p) => [p.name, p.does.filter((x) => x.now).map((x) => x.name)]))), did = useRef(doing);
  useLayoutEffect(() => {
    if (did.current === doing) return;
    const before = JSON.parse(did.current) as Record<string, string[]>;
    did.current = doing;
    if (calm()) return;
    // El que algú passa a fer: el nom surt a poc a poc al costat de la icona.
    shown.forEach((p) => rows.current.get(p.name)?.querySelectorAll<HTMLElement>(".cl-does > .now").forEach((el, i) => {
      if (!before[p.name] || before[p.name].includes(p.does[i].name)) return;
      el.animate([{ maxWidth: "27px", overflow: "hidden" }, { maxWidth: el.offsetWidth + "px", overflow: "hidden" }], { duration: 260, easing: "ease-out" });
      el.querySelector("span")!.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
    }));
  });
  useLayoutEffect(() => {
    const at = new Map([...rows.current].map(([name, el]) => [name, el.offsetTop])), old = was.current;
    was.current = { order, at };
    if (!old || old.order === order || calm()) return;
    rows.current.forEach((el, name) => {
      const y = old.at.get(name), dy = y === undefined ? 0 : y - at.get(name)!;
      if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,.8,.2,1)" });
    });
  });
  // En triar una plaça, la pantalla es mou sola: tota la formació a dalt i, a sota, qui hi pot anar. Un cop triat algú, s'hi queda, per seguir amb la següent.
  const slot = pick?.slot, since = useRef(0);
  useLayoutEffect(() => {
    since.current = performance.now();
    const el = list.current, stage = grab?.current?.stage();
    if (!slot || !el?.offsetHeight || !stage) return; // al formulari, la llista pot estar plegada
    let box: Element | null = el.parentElement;
    while (box && !(box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    box ||= document.scrollingElement!;
    // El que queda enganxat a dalt: les pestanyes de l'esdeveniment o la barra del formulari.
    const bar = el.closest(".es")?.querySelector<HTMLElement>(".es-tabs-w") || el.closest(".concert-detail")?.querySelector<HTMLElement>(".cd-topbar");
    const page = box === document.scrollingElement ? 0 : box.getBoundingClientRect().top, y = (x: Element | null | undefined) => x?.getBoundingClientRect().top || 0;
    const spots = [...stage.querySelectorAll(".fc-slot, .fc-line")], tops = spots.map(y), last = spots[tops.indexOf(Math.max(...tops))];
    const row = [...el.children].slice(0, Math.min(3, Math.max(1, shown.filter(fits).length))).pop() as HTMLElement | undefined;
    const by = stageMove({
      stage: y(stage.querySelector(".fc-wide, .fc-list")), first: Math.min(...tops), last: last ? last.getBoundingClientRect().bottom + 34 : 0,
      list: y(el) - 68, people: y(el) + (row ? row.offsetTop + row.offsetHeight : 0) + 12,
      top: page + (bar ? (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight : 0), bottom: page + box.clientHeight,
    });
    if (by) box.scrollBy({ top: by, behavior: calm() ? "instant" : "smooth" });
  }, [slot]); // eslint-disable-line react-hooks/exhaustive-deps
  function take(name: string) {
    if (performance.now() - since.current < 350) return; // dos tocs seguits a la plaça: el segon no ha de triar ningú
    grab?.current?.put(pick!.slot, name);
  }

  // Amb el ratolí, algú de la llista també es pot arrossegar fins a la seva plaça.
  const hand = (name: string) => {
    const on = (what: "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel") => (e: PointerEvent) => { if (e.pointerType === "mouse") grab?.current?.hold(name)[what]?.(e); };
    return { onPointerDown: on("onPointerDown"), onPointerMove: on("onPointerMove"), onPointerUp: on("onPointerUp"), onPointerCancel: on("onPointerCancel") };
  };

  return (
    <div className={"cl" + (pick ? " picking" : "")} ref={list}>
      {pick && !shown.some(fits) && <p className="cl-none" role="status">Ningú del grup el toca</p>}
      {shown.map((p) => {
        const { name, said } = p, can = fits(p), here = can && same(name, pick!.person), off = !!pick && !can, now = p.does.filter((x) => x.now);
        // Qui va amb lector de pantalla sent el que hi fa; si encara no se sap, el que podria fer.
        const does = now.length ? now.map((x) => x.name).join(", ") : p.does.length ? "pot fer " + p.does.map((x) => x.name).join(", ") : "";
        const says = SAYS[said] + (!p.chosen && (said === "yes" || said === "wait") ? ", encara sense plaça" : "");
        const full = name + (p.me ? " (tu)" : ""), last = full.lastIndexOf(" ") + 1; // la marca, sempre al costat de l'última paraula
        const who = (<>
          <span className="cl-ph">
            <img src={p.photo ? `/api/file/${p.photo}` : personPhotoDataUri(name)} alt="" draggable={false} />
            {said === "wait" && <i title="Pendent de confirmar"><Icon name="clock-hands" size={13} /></i>}
          </span>
          <span className="cl-t">
            <b>{full.slice(0, last)}<span className="nw">{full.slice(last)}{p.linked && <VerifiedTick size={13} title={p.linked} />}</span></b>
            {p.does.length > 0 && <Does list={p.does} crew={p.crew} />}
            {p.guest && <small>{p.guest}</small>}
            {said === "out" && <small>No convocat</small>}
            {p.cover && <em>{p.cover}</em>}
            {p.warn && <em>{p.warn}</em>}
          </span>
        </>);
        const about = [name, p.covers && p.guest, says, does].filter(Boolean).join(", ");
        return (
          <div key={name} ref={(el) => { if (el) rows.current.set(name, el); else rows.current.delete(name); }} className={`cl-row ${said}${p.chosen ? " set" : ""}${p.me ? " me" : ""}${off ? " off" : ""}${here ? " here" : ""}`}>
            {onOpen && (!p.guest || p.covers)
              ? <button type="button" className="cl-who" data-through="right" aria-haspopup={pick ? undefined : "dialog"} aria-pressed={can ? here : undefined} disabled={off} aria-label={can ? `Posa ${about}, a ${pick!.label}` : `${about}, més opcions`}
                  {...(grab && !p.crew && !p.guest ? hand(name) : {})} onClick={() => { if (grab?.current?.dropped()) return; if (can) take(name); else onOpen(p.covers || name); }}>{who}</button>
              : <div className="cl-who">{who}<span className="sr-only">, {says}</span></div>}
            {can ? <span className="cl-plus" aria-hidden="true"><Icon name={here ? "check" : "plus"} size={18} /></span>
              : p.guest ? null
              : said === "out" ? onBack && <button type="button" className="cl-call" disabled={off} aria-label={`Convoca ${name}`} onClick={() => onBack(name)}><Icon name="plus" size={15} />Convoca</button>
              : mayAnswer(name) ? (
                <span className="es-tc" role="group" aria-label={`Resposta de ${name}`} data-help={help}>
                  <button type="button" className="y" disabled={busy || off} aria-pressed={said === "yes"} aria-label={`${name}, disponible`} title="Disponible" onClick={() => onAnswer(name, said === "yes" ? null : "yes")}><Icon name="check" size={18} /></button>
                  <button type="button" className="n" disabled={busy || off} aria-pressed={said === "no"} aria-label={`${name}, no disponible`} title="No disponible" onClick={() => onAnswer(name, said === "no" ? null : "no")}><Icon name="x" size={18} /></button>
                </span>
              ) : said !== "wait" && <span className={"es-pill " + (said === "yes" ? "ok" : "no")} aria-hidden="true"><Icon name={said === "yes" ? "check" : "x"} size={13} />{said === "yes" ? "Disponible" : "No disponible"}</span>}
          </div>
        );
      })}
    </div>
  );
}

// El que algú hi fa aquell dia, amb el nom; el que també sap fer, només amb la icona.
function Does({ list, crew }: { list: CallupPerson["does"]; crew?: boolean }) {
  const box = useRef<HTMLSpanElement>(null), now = list.filter((x) => x.now);
  useShorterNames(box, ".now", now.map((x) => x.name).join("\n"));
  return (
    <span className="cl-does" ref={box}>{list.map((x) => {
      const icon = crew ? <CrewRoleSvg icon={crewRoleIconKey(x.name)} size={17} /> : <img src={instrumentIconFor(x.name)} alt="" draggable={false} />;
      return x.now ? <span key={x.name} className="now" title={x.name}>{icon}<span>{x.name}</span></span>
        : <span key={x.name} role="img" aria-label={now.length ? `També fa ${x.name}` : x.name} title={x.name}>{icon}</span>;
    })}</span>
  );
}
