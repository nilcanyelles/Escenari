"use client";

import { useState, type ReactNode } from "react";
import CrewSheet from "@/components/CrewSheet";
import Icon from "@/components/Icon";
import { InstrumentsSheet } from "@/components/InstrumentPicker";
import { normalize } from "@/lib/text";
import Face from "./Face";

const without = (list: string[], name: string) => list.filter((v) => normalize(v) !== normalize(name));

/** Què fa algú: el que ja hi té (tocant-ho, es treu) i, a sota, «Afegeix instrument» i «Afegeix funció», que obren tot el
 * catàleg. Sense «onMusic», només funcions: a una agència no s'hi toca. */
export function Does({ music = [], roles, title, help, onMusic, onRoles }: {
  music?: string[]; roles: string[]; title?: string; help?: string; onMusic?: (next: string[]) => void; onRoles: (next: string[]) => void;
}) {
  const [open, setOpen] = useState<"" | "music" | "crew">(""), close = () => setOpen("");
  const has = (name: string, crew: boolean, out: () => void): ReactNode => (
    <button key={name + crew} type="button" className="stp-chip on" title={`Treu ${name}`} aria-label={`Treu ${name}`} onClick={out}><Face what={name} crew={crew} />{name}<Icon name="x" size={15} /></button>
  );
  return (
    <div className="stp-does" role="group" aria-label="Què hi fa" data-help={help}>
      {music.length + roles.length > 0 && <div className="stp-chips">
        {music.map((x) => has(x, false, () => onMusic?.(without(music, x))))}
        {roles.map((x) => has(x, true, () => onRoles(without(roles, x))))}
      </div>}
      <div className="stp-chips add">
        {onMusic && <button type="button" className="stp-chip more" aria-haspopup="dialog" onClick={() => setOpen("music")}><Icon name="plus" size={17} />Afegeix instrument</button>}
        <button type="button" className="stp-chip more" aria-haspopup="dialog" onClick={() => setOpen("crew")}><Icon name="plus" size={17} />Afegeix funció</button>
      </div>
      {open === "music" && onMusic && <InstrumentsSheet title={title} value={music} onChange={onMusic} onClose={close} />}
      {open === "crew" && <CrewSheet title={title} value={roles} onChange={onRoles} onClose={close} />}
    </div>
  );
}
