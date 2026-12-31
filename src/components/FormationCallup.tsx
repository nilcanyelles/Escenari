"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { BackupPerson, Formation, FormationSlot, Person } from "@/lib/types";
import { normalize } from "@/lib/text";
import { instrumentsFor, splitInstruments } from "@/lib/tags";
import { noOneLeft } from "@/lib/callup";
import { instrumentIconKey } from "@/lib/instruments";
import { CrewRoleSvg, crewRoleIconKey } from "@/lib/crewRoles";
import { layTags, slotLabel, START_BEND } from "@/lib/formation-layout";
import { InstrumentIcon } from "@/components/InstrumentPicker";
import { useStageBox } from "@/components/FormationEditor";
import Icon, { type IconName } from "@/components/Icon";

// La convocatòria d'un bolo pintada a l'escenari: a cada rodona, l'instrument (o
// el càrrec, a «Crew»), a sota què és i qui hi va i, amb el color de la vora, què ha dit.
// Es toca una plaça per triar qui l'ocupa, o s'hi arrossega algú. «readOnly»: només
// per mirar-lo. «me»: qui mira, amb un cercle a la seva plaça.

type State = "yes" | "wait" | "no" | "sub" | "free";
const MARK: Record<State, IconName> = { yes: "check", wait: "clock-hands", no: "x", sub: "swap", free: "plus" };
const SAYS: Record<State, string> = { yes: "disponible", wait: "per confirmar", no: "no disponible", sub: "suplent", free: "plaça lliure" };
const NOBODY = "Ningú del grup el toca";
const LEGEND: [State, string, string][] = [["yes", "disponible", "disponibles"], ["wait", "per confirmar", "per confirmar"], ["no", "no disponible", "no disponibles"], ["sub", "suplent", "suplents"], ["free", "lliure", "lliures"]];
const same = (a: string, b: string) => normalize(a) === normalize(b);
// label: l'instrument amb el número, si n'hi ha més d'un d'igual.
type Spot = { id: string; what: string; label: string; person: string; name: string; state: State };
type Live = { name: string; x: number; y: number; over: string | null };

// Escriure hi filtra la llista de confiança del grup; també s'hi pot posar
// qualsevol altre nom, però només en confirmar-lo (mai en tocar fora).
// suggest: si la llista surt només de tocar-hi, o cal començar a escriure.
export function OtherName({ backups, suggest, onCommit }: { backups: BackupPerson[]; suggest: boolean; onCommit: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const found = backups.filter((b) => normalize(b.name).includes(normalize(text)));
  const commit = (v: string) => { setText(""); setOpen(false); onCommit(v); };
  return (
    <div className="cd-dropdown fc-other" data-help="bolo-suplent-assignar">
      <input value={text} placeholder="Assigna un suplent" aria-label="Assigna un suplent" onFocus={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setOpen(true); }}
        onBlur={() => setOpen(false)} onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) { e.preventDefault(); commit(text.trim()); } if (e.key === "Escape") setText(""); }} />
      {text.trim() && <button type="button" className="fm-pill" aria-pressed="true" onMouseDown={(e) => e.preventDefault()} onClick={() => commit(text.trim())}>Posa&apos;l</button>}
      {open && (suggest || text.trim()) && found.length > 0 && (
        <div className="cd-dropdown-menu">
          {found.map((b) => <button key={b.name} type="button" className="cd-dropdown-item" onMouseDown={(e) => e.preventDefault()} onClick={() => commit(b.name)}>{b.name}</button>)}
        </div>
      )}
    </div>
  );
}

export default function FormationCallup({ head, formation, assignments, members, crew, backups, attendance, substitutes, substituteConfirmed, isOut, shortName, counts, onAssign, onFill, onCrew, onBack, onEdit, holdEdit = false, cover, onCover, readOnly = false, me }: {
  head?: ReactNode; formation: Formation; assignments: Record<string, string>;
  members: Person[]; crew: Person[]; backups: BackupPerson[];
  attendance: Record<string, string>; substitutes: Record<string, string>; substituteConfirmed: Record<string, boolean>;
  isOut: (name: string) => boolean; shortName: (name: string) => string; counts: { music: { yes: number; total: number }; crew: { yes: number; total: number } };
  onAssign?: (next: Record<string, string>) => void; onFill?: () => number; onCrew?: (name: string) => void; onBack?: (name: string) => void; onEdit?: () => void;
  holdEdit?: boolean; // sense llapis: s'edita mantenint premut el bloc, o amb el teclat
  onCover?: (person: string, sub: string) => void; // qui cobreix algú que no pot venir, sense treure'l de la plaça
  cover?: (person: string) => ReactNode; // de qui té una plaça i no pot venir: la cerca de suplent
  readOnly?: boolean; me?: string;
}) {
  const [tab, setTab] = useState<"music" | "crew">("music");
  const [list, setList] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [hand, setHand] = useState<string | null>(null); // qui s'ha agafat de «Sense plaça» i encara no té lloc
  const [live, setLive] = useState<Live | null>(null);
  const [note, setNote] = useState("");
  const [settled, setSettled] = useState(false); // en obrir-se, cadascú surt ja al seu lloc, sense lliscar-hi
  useEffect(() => { const f = requestAnimationFrame(() => setSettled(true)); return () => cancelAnimationFrame(f); }, []);
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), wide = useRef<HTMLDivElement>(null);
  const box = useStageBox(stage), base = useStageBox(wide);
  // En tocar un instrument de la llista es tanca el que hi hagués obert: que la fila no salti de sota el dit.
  const still = useRef<{ el: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const was = still.current, moved = was?.el.isConnected ? was.el.getBoundingClientRect().top - was.top : 0;
    still.current = null;
    if (!was || Math.abs(moved) < 1) return;
    let p = was.el.parentElement;
    while (p && !(p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
    (p || document.scrollingElement)?.scrollBy({ top: moved, behavior: "instant" });
  }, [sel]);
  const music = tab === "music" || !crew.length, slots = formation.slots;

  const known = (name: string) => members.find((m) => same(m.name, name)) || crew.find((m) => same(m.name, name));
  const plays = (name: string) => { const m = members.find((x) => same(x.name, name)); return m ? instrumentsFor(m) : backups.find((b) => same(b.name, name))?.instruments || null; };
  // De qui no se sap què toca (un nom escrit a mà), es pot posar a tot arreu.
  const can = (name: string, instrument: string) => { const l = plays(name); return !l || l.some((i) => same(i, instrument)); };
  function said(person: string): { name: string; state: State } {
    if (!known(person)) return { name: person, state: "sub" };
    const p = known(person)!.name, a = attendance[p], sub = (substitutes[p] || "").trim();
    if (a === "no") return sub ? { name: sub, state: substituteConfirmed[p] ? "yes" : "wait" } : { name: person, state: "no" };
    return { name: person, state: a === "yes" ? "yes" : "wait" };
  }

  const called = crew.filter((c) => !isOut(c.name));
  const spots: Spot[] = music
    ? slots.map((s) => { const person = (assignments[s.id] || "").trim(); return { id: s.id, what: s.instrument, label: slotLabel(slots, s), person, ...(person ? said(person) : { name: "Lliure", state: "free" as State }) }; })
    : called.map((c) => ({ id: "crew:" + c.name, what: splitInstruments(c.role)[0] || "Crew", label: splitInstruments(c.role).join(", ") || "Crew", person: c.name, ...said(c.name) }));

  // La crew no té llocs desats: es reparteix sola en una fila o més.
  const crewSlots = useMemo<FormationSlot[]>(() => {
    const per = Math.max(3, Math.floor(base.w / 84)), n = Math.max(1, Math.ceil(called.length / per)), size = Math.ceil(called.length / n);
    return called.map((c, i) => ({ id: "crew:" + c.name, instrument: "", x: i, y: 0, row: Math.floor(i / size), bend: START_BEND }));
  }, [base.w, called.map((c) => c.name).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps
  // A sota de cada icona, l'instrument i el nom amb la inicial del cognom («Laia P.»).
  // Si no hi caben, l'escenari és més ample que la pantalla (es desplaça de costat,
  // començant pel mig) o més alt.
  const lay = layTags(music ? slots : crewSlots, Object.fromEntries(spots.map((s) => [s.id, { what: s.label, name: s.state === "free" ? s.name : shortName(s.name) }])), box, { w: base.w, h: 370 });
  const need = lay.need.w > base.w ? lay.need.w : 0, first = (n: string) => n.trim().split(/\s+/)[0];
  useEffect(() => { const w = wide.current; if (w) w.scrollLeft = (w.scrollWidth - w.clientWidth) / 2; }, [need, music, list]);
  useEffect(() => { setSel(null); setHand(null); }, [formation.id, tab]);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 3500); return () => clearTimeout(t); }, [note]);

  // Posa algú en una plaça. Pot tenir-ne més d'una si són d'instruments diferents;
  // si en canvia (l'arrossegues des de «from» o ja en té una del mateix instrument),
  // a la que deixa hi va qui hi havia aquí (si la toca).
  function put(slotId: string, name: string, from?: string | null) {
    const next = { ...assignments }, old = (next[slotId] || "").trim(), mine = slots.filter((s) => next[s.id] && same(next[s.id], name));
    const here = slots.find((s) => s.id === slotId), was = mine.find((s) => (from ? s.id === from : !!here && same(s.instrument, here.instrument)));
    // Un suplent a la plaça de qui no pot venir: el cobreix. La plaça continua sent
    // seva (si al final hi va, torna a sortir-hi), i el panell queda obert per confirmar-lo.
    const away = old ? known(old)?.name : undefined;
    if (away && onCover && attendance[away] === "no" && !known(name) && !mine.length) { setHand(null); onCover(away, name); return; }
    setSel(null);
    setHand(null);
    if (mine.some((s) => s.id === slotId)) return;
    if (was) { if (old && can(old, was.instrument)) next[was.id] = old; else delete next[was.id]; }
    next[slotId] = name;
    onAssign?.(next);
  }
  function empty(slotId: string) {
    const next = { ...assignments };
    delete next[slotId];
    onAssign?.(next);
  }

  // Arrossegar: amb el ratolí, de seguida; amb el dit, mantenint premut (si no,
  // el gest és per desplaçar la pàgina).
  const drag = useRef<{ name: string; from: string | null; x: number; y: number; touch: boolean; on: boolean; timer?: ReturnType<typeof setTimeout> } | null>(null), dragged = useRef(false);
  useEffect(() => {
    const el = root.current;
    const hold = (e: TouchEvent) => { if (drag.current?.on) e.preventDefault(); };
    el?.addEventListener("touchmove", hold, { passive: false });
    return () => { el?.removeEventListener("touchmove", hold); clearTimeout(drag.current?.timer); };
  }, []);
  function target(name: string, x: number, y: number): string | null {
    const r = stage.current?.getBoundingClientRect();
    if (!r) return null;
    let best: string | null = null, near = lay.size;
    slots.forEach((s) => { const p = lay.at[s.id], d = p ? Math.hypot(r.left + (p.x / 100) * r.width - x, r.top + (p.y / 100) * r.height - y) : Infinity; if (d < near && can(name, s.instrument)) { near = d; best = s.id; } });
    return best;
  }
  const hold = (name: string, from: string | null) => (readOnly || !music || !name || list ? {} : {
    onPointerDown: (e: React.PointerEvent) => {
      dragged.current = false;
      if (e.button) return;
      const d = { name, from, x: e.clientX, y: e.clientY, touch: e.pointerType === "touch", on: false, timer: undefined as ReturnType<typeof setTimeout> | undefined }, el = e.currentTarget as HTMLElement, id = e.pointerId;
      drag.current = d;
      if (!d.touch) el.setPointerCapture(id);
      if (d.touch) d.timer = setTimeout(() => { if (drag.current !== d) return; d.on = true; try { el.setPointerCapture(id); } catch { /* ja no hi és */ } navigator.vibrate?.(12); setLive({ name, x: d.x, y: d.y, over: null }); }, 260);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if (!d.on) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7) return;
        if (d.touch) { clearTimeout(d.timer); drag.current = null; return; }
        d.on = true;
      }
      setLive({ name, x: e.clientX, y: e.clientY, over: target(name, e.clientX, e.clientY) });
    },
    onPointerUp: (e: React.PointerEvent) => {
      const d = drag.current;
      clearTimeout(d?.timer);
      drag.current = null;
      setLive(null);
      if (!d?.on) return;
      dragged.current = true; // el clic que ve de deixar-lo anar no compta
      setTimeout(() => { dragged.current = false; }, 80);
      const over = target(name, e.clientX, e.clientY), r = stage.current?.getBoundingClientRect();
      if (over) put(over, name, from);
      else if (from && r && (e.clientY > r.bottom || e.clientY < r.top || e.clientX > r.right || e.clientX < r.left)) empty(from);
    },
    onPointerCancel: () => { clearTimeout(drag.current?.timer); drag.current = null; setLive(null); },
    onContextMenu: (e: React.MouseEvent) => { if (drag.current?.touch) e.preventDefault(); },
  });
  const tapped = (run: () => void) => () => { if (dragged.current) { dragged.current = false; return; } run(); };

  function tapSpot(s: Spot) {
    if (readOnly) return;
    if (!music) return onCrew?.(s.person);
    if (hand) { if (can(hand, s.what)) put(s.id, hand); return; }
    setSel(sel === s.id ? null : s.id);
  }
  function tapPerson(name: string, spot?: string) {
    if (spot) return put(spot, name);
    setSel(null);
    const open = slots.filter((s) => !assignments[s.id] && can(name, s.instrument));
    if (open.length === 1) return put(open[0].id, name);
    setHand(hand === name ? null : name);
  }

  const placesOf = (name: string) => slots.filter((s) => assignments[s.id] && same(assignments[s.id], name)), placeOf = (name: string) => placesOf(name)[0];
  const chosen = music ? spots.find((s) => s.id === sel) : undefined, open = slots.filter((s) => !(assignments[s.id] || "").trim());
  // La tecla d'esborrar treu qui hi ha a la plaça triada, com «Buida la plaça». Mai
  // mentre s'escriu, ni amb una altra finestra a sobre.
  const erase = useRef<(() => void) | null>(null);
  erase.current = chosen?.person && !readOnly ? () => { empty(chosen.id); setSel(null); } : null;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.key !== "Backspace" && e.key !== "Delete") || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !erase.current) return;
      const at = e.target as HTMLElement, me = root.current;
      if (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) return;
      if (!me || [...document.querySelectorAll('.route-modal-overlay, .modal-overlay, [aria-modal="true"]')].some((d) => me.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
      e.preventDefault();
      erase.current();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const RANK: Record<string, number> = { yes: 0, wait: 1, no: 3 };
  const subs = !!chosen && noOneLeft({ members }, chosen.what, slots, assignments, attendance);
  // El suplent que ja cobreix algú d'aquest bolo.
  const covering = (name: string) => Object.entries(substitutes).some(([p, sub]) => attendance[p] === "no" && same(sub, name));
  // shown: el nom que es veu, si no és el de la persona (hi va el seu suplent). now: qui hi ha ara.
  type Candidate = { name: string; state: State; sub: string; shown?: string; now?: boolean };
  // Primer qui hi té la plaça, després qui el pot substituir i, al final, qui ja en té una altra o no hi va.
  const candidates: Candidate[] = !chosen ? [] : [
        ...(chosen.person ? [{ name: chosen.person, shown: chosen.name, now: true, state: chosen.state, sub: same(chosen.name, chosen.person) ? chosen.label : `Suplent de ${shortName(chosen.person)}`, rank: -1 }] : []),
        ...members.filter((m) => !same(m.name, chosen.person) && can(m.name, chosen.what)).map((m) => {
          const state: State = attendance[m.name] === "yes" ? "yes" : attendance[m.name] === "no" ? "no" : "wait", place = placeOf(m.name);
          return { name: m.name, state, sub: place ? placesOf(m.name).map((s) => slotLabel(slots, s)).join(", ") : SAYS[state], rank: RANK[state] + (place ? 2.5 : 0) };
        }),
        // Els suplents, només quan del grup ja no queda ningú que el toqui.
        ...(!subs ? [] : backups).filter((b) => !placeOf(b.name) && !covering(b.name) && b.instruments?.some((i) => same(i, chosen.what))).map((b) => ({ name: b.name, state: "sub" as State, sub: "Suplent", rank: 2 })),
      ].sort((a, b) => a.rank - b.rank);
  // Sense triar cap plaça, només qui encara en pot omplir alguna de lliure.
  const loose: Candidate[] = !music
    ? crew.filter((c) => isOut(c.name)).map((c) => ({ name: c.name, state: "free" as State, sub: c.role || "Crew" }))
    : members.filter((m) => !placeOf(m.name)).map((m) => ({ name: m.name, state: (attendance[m.name] === "yes" ? "yes" : attendance[m.name] === "no" ? "no" : "wait") as State, sub: instrumentsFor(m).filter((i) => open.some((s) => same(s.instrument, i))).join(", ") })).filter((p) => p.sub);
  // A la llista, els candidats surten sota l'instrument mateix i el panell queda per a la resta.
  const aside = list ? undefined : chosen, people = aside ? candidates : loose;
  const full = music && !hand && !aside && slots.length > 0 && !open.length;
  const title = !music ? "Fora de la convocatòria" : hand ? `On toca ${first(hand)}?` : aside ? aside.label : full ? "Formació completa" : "Sense plaça";
  const none = !music ? "Tota la crew hi està convocada" : aside ? NOBODY : full ? "Toca una plaça per canviar qui hi toca" : slots.length ? "Ningú més del grup toca el que falta" : "Aquesta formació encara no té places";

  const aim = live?.name || hand;
  const picture = (s: Spot, px: number, disc = false) => (music ? <InstrumentIcon name={s.what} icon={instrumentIconKey(s.what)} size={px} disc={disc} /> : <CrewRoleSvg icon={crewRoleIconKey(s.what)} size={Math.round(px * 0.8)} />);
  const chip = (p: Candidate, spot?: string) => (
    <button key={p.name} type="button" className={"fc-person st-" + p.state} aria-pressed={!!p.now || hand === p.name} onClick={tapped(() => (music ? tapPerson(p.name, spot) : onBack?.(p.name)))} {...hold(p.name, null)} title={music ? undefined : "Torna'l a la convocatòria"}>
      <i className="fc-dot"><Icon name={MARK[p.state]} size={10} /></i>
      <span><b>{p.shown || p.name}</b><small>{p.sub}</small></span>
    </button>
  );
  const Tap = readOnly ? "div" : "button", isMe = (s: Spot) => !!me && s.state !== "free" && (same(s.name, me) || same(s.person, me));
  const aria = (s: Spot) => `${s.label}: ${s.state === "free" ? SAYS.free : `${s.name}, ${SAYS[s.state]}`}`;

  return (
    <div className={"fc" + (settled ? "" : " fresh")} ref={root} data-help={holdEdit && onEdit ? "bolo-formacio-edita" : undefined}>
      {!readOnly && <div className="fc-head">
        {head}
        {onEdit && <button type="button" className={holdEdit ? "es-key" : "fm-rb"} aria-label={`Edita la formació ${formation.name}`} title="Edita la formació" data-help={holdEdit ? undefined : "bolo-formacio-edita"} onClick={onEdit}>{holdEdit ? "Edita la formació" : <Icon name="pencil" size={18} />}</button>}
        <button type="button" className="fm-pill" aria-pressed="true" title="Omple les places buides amb qui ha dit que sí" onClick={() => { setSel(null); setHand(null); const n = onFill?.() || 0; setNote(n ? `${n} ${n === 1 ? "plaça omplerta" : "places omplertes"}` : "No hi ha ningú confirmat per a les places buides"); }}><Icon name="sparkles" size={16} />Omple</button>
      </div>}
      <div className="fc-bar">
        <div className="fm-seg" role="group" aria-label="Qui es veu">
          <button type="button" aria-pressed={music} onClick={() => setTab("music")}>Músics <small>{counts.music.yes}/{counts.music.total}</small></button>
          {crew.length > 0 && <button type="button" aria-pressed={!music} onClick={() => setTab("crew")}>Crew <small>{counts.crew.yes}/{counts.crew.total}</small></button>}
        </div>
        <div className="fm-seg icons" role="group" aria-label="Com es veu">
          <button type="button" aria-pressed={!list} aria-label="A l'escenari" title="A l'escenari" onClick={() => setList(false)}><Icon name="rows" size={18} /></button>
          <button type="button" aria-pressed={list} aria-label="En una llista" title="En una llista" onClick={() => setList(true)}><Icon name="list" size={18} /></button>
        </div>
      </div>

      <div className={"fc-main" + (readOnly ? " solo" : "")}>
        <div className="fc-left">
          {list ? (
            <div className="fc-list">
              {spots.map((s) => (
                <div key={s.id} className={"fc-item" + (sel === s.id ? " on" : "")}>
                  <Tap {...(readOnly ? {} : { type: "button" as const, "aria-expanded": music ? sel === s.id : undefined, disabled: !!hand && !can(hand, s.what) })} className={"fc-line st-" + s.state + (isMe(s) ? " me" : "")} aria-label={aria(s)} onClick={(e: React.MouseEvent<HTMLElement>) => { still.current = { el: e.currentTarget, top: e.currentTarget.getBoundingClientRect().top }; tapSpot(s); }}>
                    {picture(s, 26)}<span>{s.label}</span><b>{s.name}</b><i className="fc-dot"><Icon name={MARK[s.state]} size={10} /></i>
                  </Tap>
                  {chosen?.id === s.id && (
                    <div className="fc-pick" role="group" aria-label={`Qui pot tocar ${s.label}`} onAnimationEnd={(e) => { if (e.target === e.currentTarget) e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" }); }}>
                      <div className="fc-people">{candidates.map((p) => chip(p, s.id))}{!candidates.length && <p className="fc-none">{NOBODY}</p>}</div>
                      <div className="fc-pick-foot">
                        <OtherName backups={backups} suggest={subs} onCommit={(v) => put(s.id, v)} />
                        {s.person && <button type="button" className="fm-pill" title="També amb la tecla d'esborrar" onClick={() => { empty(s.id); setSel(null); }}>Buida la plaça</button>}
                      </div>
                      {s.person && cover?.(s.person)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="fc-wide" ref={wide}>
              <div className={"fm-stage" + (lay.deep === 1 ? " low" : "")} ref={stage} data-nohint={sel || hand ? "" : undefined} style={{ minWidth: need || undefined, minHeight: lay.need.h || undefined }} onClick={(e) => { if (e.target === e.currentTarget) { setSel(null); setHand(null); } }}>
                {lay.lines && <svg className="fm-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={lay.lines} vectorEffect="non-scaling-stroke" /></svg>}
                {music && <span className="fm-public">PÚBLIC</span>}
                {spots.map((s) => {
                  const p = lay.at[s.id];
                  if (!p) return null;
                  const off = !!aim && music && !can(aim, s.what);
                  return (
                    <Tap key={s.id} {...(readOnly ? { role: "img" } : { type: "button" as const, "aria-pressed": sel === s.id })} className={`fm-slot fc-slot st-${s.state}${isMe(s) ? " me" : ""}${sel === s.id || live?.over === s.id || (hand && !off) ? " sel" : ""}${off ? " off" : ""}`} aria-label={aria(s)} title={aria(s)}
                      style={{ left: p.x + "%", top: p.y + "%", width: lay.size, height: lay.size }} onClick={tapped(() => tapSpot(s))} {...hold(s.person, s.id)}>
                      <span className="fm-disc">{picture(s, Math.round(lay.size * 0.66), true)}</span>
                      <i className="fc-dot"><Icon name={MARK[s.state]} size={10} /></i>
                      <span className="fc-tag" style={{ marginLeft: lay.tags[s.id].shift }}>{lay.tags[s.id].lines.map((l, i) => <span key={i}>{l}</span>)}<b>{lay.tags[s.id].name}</b></span>
                    </Tap>
                  );
                })}
                {!music && !called.length && <p className="fm-empty">Ningú de la crew hi està convocat</p>}
              </div>
            </div>
          )}
          <div className="fc-legend">
            {LEGEND.map(([k, one, more]) => { const all = spots.filter((s) => s.state === k), n = k === "free" ? all.length : new Set(all.map((s) => normalize(s.name))).size; return n > 0 && <span key={k} className={"st-" + k}><Icon name={k === "wait" ? "clock" : MARK[k]} size={k === "wait" ? 14 : 13} />{n} {n === 1 ? one : more}</span>; })}
          </div>
        </div>

        {!readOnly && <div className="fc-side">
          <div className="fc-side-head">
            {aside && picture(aside, 26)}
            {full && <i className="fc-dot st-yes"><Icon name="check" size={10} /></i>}
            <h3>{title}</h3>
            {aside?.person && <button type="button" className="fm-pill" title="També amb la tecla d'esborrar" onClick={() => { empty(aside.id); setSel(null); }}>Buida la plaça</button>}
            {hand && <button type="button" className="fm-pill" onClick={() => setHand(null)}>Cancel·la</button>}
          </div>
          {note && <p className="fc-note" role="status">{note}</p>}
          <div className="fc-people">
            {people.map((p) => chip(p, aside?.id))}
            {!people.length && <p className="fc-none">{none}</p>}
          </div>
          {aside && <OtherName key={aside.id} backups={backups} suggest={subs} onCommit={(v) => put(aside.id, v)} />}
          {aside?.person && cover?.(aside.person)}
        </div>}
      </div>
      {live && createPortal(<span className="fc-ghost" style={{ left: live.x, top: live.y }}>{first(live.name)}</span>, document.body)}
    </div>
  );
}
