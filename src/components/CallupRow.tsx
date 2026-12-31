"use client";

import type { ReactNode } from "react";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import { instrumentIconFor } from "@/lib/tags";
import { CrewRoleSvg, crewRoleIconKey } from "@/lib/crewRoles";

// "mine": la plaça que ocupa · "open": n'hi ha una de lliure · "": la té algú altre (by, amb el nom sencer).
// mark: no és cap plaça, només es marca si ho farà ("mine") o no ("open"). role: és una funció de la crew.
// Se'n pot tenir més d'un de "mine".
export type PersonInstrument = { name: string; slot: "mine" | "open" | ""; by?: string; mark?: boolean; role?: boolean };
const Pic = ({ x, alt = "" }: { x: PersonInstrument; alt?: string }) =>
  x.role ? <><CrewRoleSvg icon={crewRoleIconKey(x.name)} size={16} />{alt && <span className="sr-only">{alt}</span>}</> : <img src={instrumentIconFor(x.name)} alt={alt} />;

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
