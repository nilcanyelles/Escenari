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

// Els instruments, en una sola línia: amb nom si hi caben tots; si no, només la
// icona, i els que encara no hi caben, «+2». El de la plaça que ocupa va davant
// de tot i sempre porta nom. "tail": el que va al final, sencer (qui el cobreix).
export function InstrumentLine({ items, onPick, tail }: { items: PersonInstrument[]; onPick?: (instrument: string) => void; tail?: ReactNode }) {
  const list = [...items].sort((a, b) => Number(b.slot === "mine") - Number(a.slot === "mine"));
  const [named, setNamed] = useState(false), [more, setMore] = useState(0), [spare, setSpare] = useState(0);
  const line = useRef<HTMLSpanElement>(null), probe = useRef<HTMLSpanElement>(null), icons = useRef<HTMLSpanElement>(null), end = useRef<HTMLSpanElement>(null);
  const key = list.map((x) => x.name + x.slot).join("|");
  useLayoutEffect(() => {
    const el = line.current;
    if (!el) return;
    const measure = () => {
      const fit = !!probe.current && probe.current.offsetWidth <= el.clientWidth - (end.current ? end.current.offsetWidth + 4 : 0);
      const kids = icons.current ? ([...icons.current.children] as HTMLElement[]) : [];
      setNamed(fit);
      const seenKids = kids.filter((k) => k.offsetTop <= kids[0].offsetTop + 4), last = seenKids[seenKids.length - 1], box = icons.current;
      setMore(fit ? 0 : kids.length - seenKids.length);
      // El que sobra fins al final de la línia: el «+2» s'hi arrima sense moure res.
      setSpare(last && box ? Math.max(0, box.offsetLeft + box.offsetWidth - last.offsetLeft - last.offsetWidth) : 0);
    };
    measure();
    const seen = new ResizeObserver(measure); // també quan es fa visible
    seen.observe(el);
    return () => seen.disconnect();
  }, [key, named, more, !!tail]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span ref={line} className="cv-line">
      <span className="cv-probe" aria-hidden="true"><span ref={probe}>{list.map((x) => <Chip key={x.name} x={x} named />)}</span></span>
      <span ref={icons} className="cv-icons">{list.map((x) => <Chip key={x.name} x={x} named={named || x.slot === "mine"} onPick={onPick} />)}</span>
      {more > 0 && <span className="cv-more" style={{ left: -spare }}>+{more}</span>}
      {tail && <span ref={end} className="cv-tail" style={{ left: -spare }}>{tail}</span>}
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
