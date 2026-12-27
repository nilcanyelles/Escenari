"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import { instrumentIconFor } from "@/lib/tags";

// La fila de cada persona de la convocatòria: els instruments en una sola línia
// (al costat del nom; al mòbil, a sota) i, en prémer-la, el panell amb la resta.

// "mine": la plaça que ocupa · "open": n'hi ha una de lliure · "": la té algú altre (by, amb el nom sencer).
export type PersonInstrument = { name: string; slot: "mine" | "open" | ""; by?: string };

// Amb "onPick", les places lliures i la que ocupa es trien prement l'instrument
// a la fila mateixa; la resta de la fila obre el panell.
function Chip({ x, named, onPick }: { x: PersonInstrument; named: boolean; onPick?: (instrument: string) => void }) {
  const cls = "cv-chip" + (x.slot ? " " + x.slot : "") + (named ? " named" : "");
  const body = <><img src={instrumentIconFor(x.name)} alt={named ? "" : x.name} />{named && <span>{x.name}</span>}</>;
  if (!onPick || !x.slot) return <span className={cls} title={x.name}>{body}</span>;
  return <button type="button" className={cls} aria-pressed={x.slot === "mine"} title={`${x.name}: ${x.slot === "mine" ? "treu-la d'aquesta plaça" : "assigna-la a aquesta plaça"}`} onClick={() => onPick(x.name)}>{body}</button>;
}

// Els instruments, en una sola línia: amb nom si hi caben tots; si no, només la
// icona, i els que encara no hi caben, «+2». El de la plaça que ocupa va davant
// de tot i sempre porta nom.
export function InstrumentLine({ items, onPick }: { items: PersonInstrument[]; onPick?: (instrument: string) => void }) {
  const list = [...items].sort((a, b) => Number(b.slot === "mine") - Number(a.slot === "mine"));
  const [named, setNamed] = useState(false), [more, setMore] = useState(0), [spare, setSpare] = useState(0);
  const line = useRef<HTMLSpanElement>(null), probe = useRef<HTMLSpanElement>(null), icons = useRef<HTMLSpanElement>(null);
  const key = list.map((x) => x.name + x.slot).join("|");
  useLayoutEffect(() => {
    const el = line.current;
    if (!el) return;
    const measure = () => {
      const fit = !!probe.current && probe.current.offsetWidth <= el.clientWidth;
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
  }, [key, named, more]);
  return (
    <span ref={line} className="cv-line">
      <span className="cv-probe" aria-hidden="true"><span ref={probe}>{list.map((x) => <Chip key={x.name} x={x} named />)}</span></span>
      <span ref={icons} className="cv-icons">{list.map((x) => <Chip key={x.name} x={x} named={named || x.slot === "mine"} onPick={onPick} />)}</span>
      {more > 0 && <span className="cv-more" style={{ left: -spare }}>+{more}</span>}
    </span>
  );
}

// El panell de la persona: a quina plaça va i treure-la de la convocatòria.
export function PersonSheet({ name, role, instruments, formation, out, onInstrument, onToggleOut, onClose }: {
  name: string; role?: string; instruments: PersonInstrument[]; formation?: string; out: boolean;
  onInstrument: (instrument: string) => void; onToggleOut: () => void; onClose: () => void;
}) {
  const pick = (run: () => void) => () => { run(); onClose(); };
  return (
    <Sheet alone title={name} sub={role || formation} onClose={onClose}>
      {formation ? (
        <div className="cv-places">
          {instruments.map((x) => (
            <button key={x.name} type="button" className="te-opt" aria-pressed={x.slot === "mine"} disabled={!x.slot} onClick={pick(() => onInstrument(x.name))}>
              <span className="te-car-ic"><img src={instrumentIconFor(x.name)} alt="" /></span>
              <span><b>{x.name}</b>{x.slot !== "mine" && <small>{x.slot === "open" ? "Plaça lliure" : `Assignat a ${x.by}`}</small>}</span>
              {x.slot === "mine" ? <Icon name="check" /> : x.slot === "open" && <span className="cv-plus" aria-hidden="true">+</span>}
            </button>
          ))}
          {instruments.length === 0 && <p className="t-dim">No toca cap instrument d'aquesta formació.</p>}
        </div>
      ) : instruments.length > 0 && (
        <div className="cv-names">{instruments.map((x) => <span key={x.name} className="cv-chip named"><img src={instrumentIconFor(x.name)} alt="" /><span>{x.name}</span></span>)}</div>
      )}
      <button type="button" className={"cv-out" + (out ? " back" : "")} onClick={pick(onToggleOut)}>
        <Icon name={out ? "refresh" : "trash"} />{out ? "Tornar a la convocatòria" : "Treure de la convocatòria"}
      </button>
    </Sheet>
  );
}
