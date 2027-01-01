"use client";

import { useEffect, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { BackupPerson, Formation, Person } from "@/lib/types";
import { normalize } from "@/lib/text";
import { instrumentsFor } from "@/lib/tags";
import { noOneLeft, seatPerson } from "@/lib/callup";
import { instrumentIconKey } from "@/lib/instruments";
import { layTags, slotLabel } from "@/lib/formation-layout";
import { InstrumentIcon } from "@/components/InstrumentPicker";
import { useStageBox } from "@/components/FormationEditor";
import Icon, { type IconName } from "@/components/Icon";

// Les places d'un bolo pintades a l'escenari (o en una llista): a cada rodona, l'instrument,
// a sota què és i qui hi va i, amb el color de la vora, què ha dit. Es toca una plaça i es
// tria qui l'ocupa a la llista de gent de sota (components/CallupList), o s'hi arrossega
// algú. «readOnly»: només per mirar-lo. «me»: qui mira, amb un cercle a la seva plaça.

type State = "yes" | "wait" | "no" | "sub" | "free";
const MARK: Record<State, IconName> = { yes: "check", wait: "clock-hands", no: "x", sub: "swap", free: "plus" };
const SAYS: Record<State, string> = { yes: "disponible", wait: "per confirmar", no: "no disponible", sub: "suplent", free: "plaça lliure" };
const LEGEND: [State, string, string][] = [["yes", "disponible", "disponibles"], ["wait", "per confirmar", "per confirmar"], ["no", "no disponible", "no disponibles"], ["sub", "suplent", "suplents"], ["free", "lliure", "lliures"]];
const same = (a: string, b: string) => normalize(a) === normalize(b);
// label: l'instrument amb el número, si n'hi ha més d'un d'igual.
type Spot = { id: string; what: string; label: string; person: string; name: string; state: State };
type Live = { name: string; x: number; y: number; over: string | null };
// El que en fa servir la llista de gent: posar algú a la plaça triada, o agafar-lo i deixar-lo en una.
type Hold = Partial<Record<"onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel", (e: React.PointerEvent) => void>>;
export type StageGrab = { stage: () => HTMLElement | null; put: (slot: string, name: string) => void; hold: (name: string) => Hold; dropped: () => boolean };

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

export default function FormationCallup({ head, formation, assignments, members, crew, backups, attendance, substitutes, substituteConfirmed, shortName, pick, onPick, grab, onAssign, onFill, onEdit, tapEdit = false, cover, onCover, readOnly = false, me }: {
  head?: ReactNode; formation: Formation; assignments: Record<string, string>;
  members: Person[]; crew: Person[]; backups: BackupPerson[];
  attendance: Record<string, string>; substitutes: Record<string, string>; substituteConfirmed: Record<string, boolean>;
  shortName: (name: string) => string;
  pick: string | null; onPick: (slot: string | null) => void; // la plaça triada: la llista de gent ensenya qui hi pot anar
  grab?: MutableRefObject<StageGrab | null>;
  onAssign?: (next: Record<string, string>) => void; onFill?: () => number; onEdit?: () => void;
  tapEdit?: boolean; // sense llapis: s'edita tocant dos cops el bloc, o amb el teclat
  onCover?: (person: string, sub: string) => void; // qui cobreix algú que no pot venir, sense treure'l de la plaça
  cover?: (person: string) => ReactNode; // de qui té una plaça i no pot venir: la cerca de suplent
  readOnly?: boolean; me?: string;
}) {
  const [list, setList] = useState(false);
  const [live, setLive] = useState<Live | null>(null);
  const [note, setNote] = useState("");
  const [settled, setSettled] = useState(false); // en obrir-se, cadascú surt ja al seu lloc, sense lliscar-hi
  useEffect(() => { const f = requestAnimationFrame(() => setSettled(true)); return () => cancelAnimationFrame(f); }, []);
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), wide = useRef<HTMLDivElement>(null);
  const box = useStageBox(stage), base = useStageBox(wide);
  const slots = formation.slots;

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

  const spots: Spot[] = slots.map((s) => { const person = (assignments[s.id] || "").trim(); return { id: s.id, what: s.instrument, label: slotLabel(slots, s), person, ...(person ? said(person) : { name: "Lliure", state: "free" as State }) }; });

  // A sota de cada icona, l'instrument i el nom amb la inicial del cognom («Laia P.»).
  // Si no hi caben, l'escenari és més ample que la pantalla (es desplaça de costat,
  // començant pel mig) o més alt.
  const lay = layTags(slots, Object.fromEntries(spots.map((s) => [s.id, { what: s.label, name: s.state === "free" ? s.name : shortName(s.name) }])), box, { w: base.w, h: 370 });
  const need = lay.need.w > base.w ? lay.need.w : 0, first = (n: string) => n.trim().split(/\s+/)[0];
  useEffect(() => { const w = wide.current; if (w) w.scrollLeft = (w.scrollWidth - w.clientWidth) / 2; }, [need, list]);
  useEffect(() => { onPick(null); }, [formation.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 3500); return () => clearTimeout(t); }, [note]);

  function put(slotId: string, name: string, from?: string | null) {
    // Un suplent a la plaça de qui no pot venir: el cobreix. La plaça continua sent
    // seva (si al final hi va, torna a sortir-hi), i queda triada per confirmar-lo.
    const old = (assignments[slotId] || "").trim(), away = old ? known(old)?.name : undefined;
    if (away && onCover && attendance[away] === "no" && !known(name) && !slots.some((s) => assignments[s.id] && same(assignments[s.id], name))) { onCover(away, name); return; }
    onPick(null);
    const next = seatPerson(slots, assignments, slotId, name, can, from);
    if (next !== assignments) onAssign?.(next);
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
  const hold = (name: string, from: string | null): Hold & { onContextMenu?: (e: React.MouseEvent) => void } => (readOnly || !name || list ? {} : {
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
  const dropped = () => { const was = dragged.current; dragged.current = false; return was; };
  useEffect(() => { if (grab) grab.current = { stage: () => root.current, put, hold: (name) => hold(name, null), dropped }; });
  const chosen = readOnly ? undefined : spots.find((s) => s.id === pick);
  // La tecla d'esborrar treu qui hi ha a la plaça triada, com «Buida la plaça». Mai
  // mentre s'escriu, ni amb una altra finestra a sobre.
  const erase = useRef<(() => void) | null>(null);
  erase.current = chosen?.person ? () => { empty(chosen.id); onPick(null); } : null;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.key !== "Backspace" && e.key !== "Delete") || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !erase.current) return;
      const at = e.target as HTMLElement, me = root.current;
      if (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName)) return;
      if (!me || [...document.querySelectorAll(':is(.route-modal-overlay, .modal-overlay):not([data-leaving]), [aria-modal="true"]')].some((d) => me.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
      e.preventDefault();
      erase.current();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  // Els suplents surten sols quan del grup ja no queda ningú que el toqui.
  const subs = !!chosen && noOneLeft({ members }, chosen.what, slots, assignments, attendance);
  const picture = (s: Spot, px: number, disc = false) => <InstrumentIcon name={s.what} icon={instrumentIconKey(s.what)} size={px} disc={disc} />;
  const tapSpot = (s: Spot) => { if (!readOnly) onPick(pick === s.id ? null : s.id); };
  const Tap = readOnly ? "div" : "button", isMe = (s: Spot) => !!me && s.state !== "free" && (same(s.name, me) || same(s.person, me));
  const aria = (s: Spot) => `${s.label}: ${s.state === "free" ? SAYS.free : `${s.name}, ${SAYS[s.state]}`}`;

  return (
    <div className={"fc" + (settled ? "" : " fresh")} ref={root} data-help={tapEdit && onEdit ? "bolo-formacio-edita" : undefined}>
      {!readOnly && <div className="fc-head">
        {head}
        {onEdit && <button type="button" className={tapEdit ? "es-key" : "fm-rb"} aria-label={`Edita la formació ${formation.name}`} title="Edita la formació" data-help={tapEdit ? undefined : "bolo-formacio-edita"} onClick={onEdit}>{tapEdit ? "Edita la formació" : <Icon name="pencil" size={18} />}</button>}
        <button type="button" className="fm-pill" aria-pressed="true" title="Omple les places buides amb qui ha dit que sí" onClick={() => { onPick(null); const n = onFill?.() || 0; setNote(n ? `${n} ${n === 1 ? "plaça omplerta" : "places omplertes"}` : "No hi ha ningú confirmat per a les places buides"); }}><Icon name="sparkles" size={16} />Omple</button>
      </div>}
      <div className="fc-bar">
        <div className="fc-legend">
          {LEGEND.map(([k, one, more]) => { const all = spots.filter((s) => s.state === k), n = k === "free" ? all.length : new Set(all.map((s) => normalize(s.name))).size; return n > 0 && <span key={k} className={"st-" + k}><Icon name={k === "wait" ? "clock" : MARK[k]} size={k === "wait" ? 14 : 13} />{n} {n === 1 ? one : more}</span>; })}
        </div>
        <div className="fm-seg icons" role="group" aria-label="Com es veu">
          <button type="button" aria-pressed={!list} aria-label="A l'escenari" title="A l'escenari" onClick={() => setList(false)}><Icon name="rows" size={18} /></button>
          <button type="button" aria-pressed={list} aria-label="En una llista" title="En una llista" onClick={() => setList(true)}><Icon name="list" size={18} /></button>
        </div>
      </div>

      {list ? (
        <div className="fc-list">
          {spots.map((s) => (
            <Tap key={s.id} {...(readOnly ? {} : { type: "button" as const, "aria-pressed": pick === s.id })} className={`fc-line st-${s.state}${isMe(s) ? " me" : ""}${pick === s.id ? " on" : ""}`} aria-label={aria(s)} onClick={() => tapSpot(s)}>
              {picture(s, 26)}<span>{s.label}</span><b>{s.name}</b><i className="fc-dot"><Icon name={MARK[s.state]} size={10} /></i>
            </Tap>
          ))}
        </div>
      ) : (
        <div className="fc-wide" ref={wide}>
          <div className={"fm-stage" + (lay.deep === 1 ? " low" : "")} ref={stage} data-nohint={pick ? "" : undefined} style={{ minWidth: need || undefined, minHeight: lay.need.h || undefined }} onClick={(e) => { if (e.target === e.currentTarget) onPick(null); }}>
            {lay.lines && <svg className="fm-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={lay.lines} vectorEffect="non-scaling-stroke" /></svg>}
            <span className="fm-public">PÚBLIC</span>
            {spots.map((s) => {
              const p = lay.at[s.id];
              if (!p) return null;
              const off = !!live && !can(live.name, s.what);
              return (
                <Tap key={s.id} {...(readOnly ? { role: "img" } : { type: "button" as const, "aria-pressed": pick === s.id })} className={`fm-slot fc-slot st-${s.state}${isMe(s) ? " me" : ""}${pick === s.id || live?.over === s.id ? " sel" : ""}${off ? " off" : ""}`} aria-label={aria(s)} title={aria(s)}
                  style={{ left: p.x + "%", top: p.y + "%", width: lay.size, height: lay.size }} onClick={() => { if (!dropped()) tapSpot(s); }} {...hold(s.person, s.id)}>
                  <span className="fm-disc">{picture(s, Math.round(lay.size * 0.66), true)}</span>
                  <i className="fc-dot"><Icon name={MARK[s.state]} size={10} /></i>
                  <span className="fc-tag" style={{ marginLeft: lay.tags[s.id].shift }}>{lay.tags[s.id].lines.map((l, i) => <span key={i}>{l}</span>)}<b>{lay.tags[s.id].name}</b></span>
                </Tap>
              );
            })}
          </div>
        </div>
      )}

      {/* La plaça triada. Sempre hi és, encara que no n'hi hagi cap: que el que ve a sota no es mogui. */}
      {!readOnly && <div className="fc-now">
        {chosen ? (<>
          {picture(chosen, 26)}
          <p><b>{chosen.label}</b> <span>{chosen.person ? shortName(chosen.name) : "lliure"}</span></p>
          {chosen.person && <button type="button" className="fm-pill" title="També amb la tecla d'esborrar" onClick={() => { empty(chosen.id); onPick(null); }}>Buida la plaça</button>}
          <OtherName key={chosen.id} backups={backups} suggest={subs} onCommit={(v) => put(chosen.id, v)} />
        </>) : <p role="status" className={note ? "on" : undefined}>{note || (slots.length ? "Toca una plaça per triar qui hi va" : "Aquesta formació encara no té places")}</p>}
      </div>}
      {chosen?.person && cover?.(chosen.person)}
      {live && createPortal(<span className="fc-ghost" style={{ left: live.x, top: live.y }}>{first(live.name)}</span>, document.body)}
    </div>
  );
}
