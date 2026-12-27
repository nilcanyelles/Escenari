"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import { instrumentIconFor } from "@/lib/tags";
import { CrewRoleSvg, crewRoleIconKey } from "@/lib/crewRoles";

// La fila de cada persona de la convocatòria: els instruments en una sola línia
// (al costat del nom; al mòbil, a sota) i, en prémer-la, el panell amb la resta.

// "mine": la plaça que ocupa · "open": n'hi ha una de lliure · "": la té algú altre (by, amb el nom sencer).
// mark: no és cap plaça, només es marca si ho farà ("mine") o no ("open"). role: és una funció de la crew.
// Se'n pot tenir més d'un de "mine".
export type PersonInstrument = { name: string; slot: "mine" | "open" | ""; by?: string; mark?: boolean; role?: boolean };
const Pic = ({ x, alt = "" }: { x: PersonInstrument; alt?: string }) =>
  x.role ? <><CrewRoleSvg icon={crewRoleIconKey(x.name)} size={16} />{alt && <span className="sr-only">{alt}</span>}</> : <img src={instrumentIconFor(x.name)} alt={alt} />;

// Amb "onPick", les places lliures i la que ocupa es trien prement l'instrument
// a la fila mateixa; la resta de la fila obre el panell.
function Chip({ x, named, onPick }: { x: PersonInstrument; named: boolean; onPick?: (instrument: string) => void }) {
  const cls = "cv-chip" + (x.slot ? " " + x.slot : "") + (named ? " named" : "");
  const body = <><Pic x={x} alt={named ? "" : x.name} />{named && <span>{x.name}</span>}</>;
  if (!onPick || !x.slot) return <span className={cls} title={x.name}>{body}</span>;
  return <button type="button" className={cls} aria-pressed={x.slot === "mine"} title={`${x.name}: ${x.mark ? (x.slot === "mine" ? "desmarca-ho" : "marca que ho farà en aquest bolo") : x.slot === "mine" ? "treu-la d'aquesta plaça" : "assigna-la a aquesta plaça"}`} onClick={() => onPick(x.name)}>{body}</button>;
}

// Els instruments, en una sola línia i amb el nom sencer: els que hi caben i, al
// final, quants en queden («+5»; prement la fila surten tots). Primer el de la
// plaça que ocupa i després els de places lliures. Si no hi cap ni un nom, la
// icona del primer. "tail": el que va al final, sencer (qui el cobreix).
const FIRST: Record<PersonInstrument["slot"], number> = { mine: 0, open: 1, "": 2 };
export function InstrumentLine({ items, onPick, tail }: { items: PersonInstrument[]; onPick?: (instrument: string) => void; tail?: ReactNode }) {
  const list = [...items].sort((a, b) => FIRST[a.slot] - FIRST[b.slot]);
  const [fit, setFit] = useState(list.length); // quants hi caben amb nom
  const line = useRef<HTMLSpanElement>(null), probe = useRef<HTMLSpanElement>(null), plus = useRef<HTMLSpanElement>(null), end = useRef<HTMLSpanElement>(null);
  const key = list.map((x) => x.name + x.slot).join("|");
  useLayoutEffect(() => {
    const el = line.current;
    if (!el) return;
    const w = (x: Element | null) => x?.getBoundingClientRect().width || 0;
    const measure = () => {
      if (!w(el)) return; // plegat: es tornarà a mesurar quan es vegi
      const room = w(el) - (end.current ? w(end.current) + 4 : 0), chips = [...(probe.current?.children || [])];
      let n = 0;
      for (let i = 0, used = 0; i < chips.length; i++) {
        used += w(chips[i]) + (i ? 4 : 0);
        if (used + (i < chips.length - 1 ? w(plus.current) + 4 : 0) <= room + 0.5) n = i + 1;
      }
      setFit(n);
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    if (end.current) seen.observe(end.current);
    return () => seen.disconnect();
  }, [key, !!tail]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = list.slice(0, Math.max(1, fit)), more = list.length - shown.length;
  return (
    <span ref={line} className="cv-line">
      <span className="cv-probe" aria-hidden="true"><span ref={probe}>{list.map((x) => <Chip key={x.name} x={x} named />)}</span><span ref={plus} className="cv-more">+{list.length}</span></span>
      <span className="cv-icons">{shown.map((x) => <Chip key={x.name} x={x} named={fit > 0} onPick={onPick} />)}</span>
      {more > 0 && <span className="cv-more">+{more}</span>}
      {tail && <span ref={end} className="cv-tail">{tail}</span>}
    </span>
  );
}

// El panell de la persona: a quines places va (o què hi farà) i treure-la de la
// convocatòria. Si pot triar més d'una cosa, queda obert per marcar-ne més.
export function PersonSheet({ name, role, instruments, formation, out, onInstrument, onToggleOut, onClose, children }: {
  name: string; role?: string; instruments: PersonInstrument[]; formation?: string; out: boolean;
  onInstrument: (instrument: string) => void; onToggleOut: () => void; onClose: () => void; children?: ReactNode;
}) {
  const marks = instruments.some((x) => x.mark);
  return (
    <Sheet alone title={name} sub={marks ? "Marca què hi farà. Pot ser més d'una cosa." : role || formation} onClose={onClose}>
      {formation || marks ? (
        <div className="cv-places">
          {instruments.map((x) => (
            <button key={x.name} type="button" className="te-opt" aria-pressed={x.slot === "mine"} disabled={!x.slot} onClick={() => { onInstrument(x.name); if (instruments.length < 2) onClose(); }}>
              <span className="te-car-ic"><Pic x={x} /></span>
              <span><b>{x.name}</b>{x.slot !== "mine" && !x.mark && <small>{x.slot === "open" ? "Plaça lliure" : `Assignat a ${x.by}`}</small>}</span>
              {x.slot === "mine" ? <Icon name="check" /> : x.slot === "open" && <span className="cv-plus" aria-hidden="true">+</span>}
            </button>
          ))}
          {instruments.length === 0 && <p className="t-dim">No toca cap instrument d'aquesta formació.</p>}
        </div>
      ) : instruments.length > 0 && (
        <div className="cv-names">{instruments.map((x) => <span key={x.name} className="cv-chip named"><Pic x={x} /><span>{x.name}</span></span>)}</div>
      )}
      {children}
      <button type="button" className={"cv-out" + (out ? " back" : "")} onClick={() => { onToggleOut(); onClose(); }}>
        <Icon name={out ? "refresh" : "trash"} />{out ? "Tornar a la convocatòria" : "Treure de la convocatòria"}
      </button>
    </Sheet>
  );
}
