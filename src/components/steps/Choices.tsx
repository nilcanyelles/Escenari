"use client";

import { useState, type ReactNode } from "react";
import CrewSheet from "@/components/CrewSheet";
import Icon from "@/components/Icon";
import { InstrumentsSheet } from "@/components/InstrumentPicker";
import { CrewRoleSvg, crewRoleIconKey } from "@/lib/crewRoles";
import { instrumentIconFor } from "@/lib/tags";
import { normalize } from "@/lib/text";
import { JOBS } from "./Face";

const MUSIC = ["Veu", "Guitarra", "Baix elèctric", "Bateria", "Piano", "Trompeta", "Saxofon alto", "Trombó"];
const CREW = ["Tècnic de FOH", "Tècnic de monitors", "Tècnic de llums", "Backliner", "Mànager", "Road mànager"];
const has = (list: string[], name: string) => list.some((x) => normalize(x) === normalize(name));

const Chip = ({ on, icon, onClick, children }: { on?: boolean; icon: ReactNode; onClick: () => void; children: ReactNode }) => (
  <button type="button" className="stp-chip" aria-pressed={on} onClick={onClick}>{icon}{children}</button>
);

/** Què fa algú: primer, el que ja fa algú altre del grup i el més habitual; la resta, a «Més», amb tot el catàleg. */
export function DoesChips({ crew, value, used = [], title, onChange }: { crew: boolean; value: string[]; used?: string[]; title?: string; onChange: (next: string[]) => void }) {
  const [more, setMore] = useState(false);
  const [base] = useState(() => ({ music: [...used, ...MUSIC], crew: [...used, ...CREW] })), common = (crew ? base.crew : base.music).filter((x, i, all) => all.findIndex((y) => normalize(y) === normalize(x)) === i).slice(0, 8);
  const shown = [...value.filter((v) => !has(common, v)), ...common];
  const flip = (name: string) => onChange(has(value, name) ? value.filter((v) => normalize(v) !== normalize(name)) : [...value, name]);
  return (
    <div className="stp-chips" role="group" aria-label={crew ? "Funcions" : "Instruments"}>
      {shown.map((name) => <Chip key={name} on={has(value, name)} onClick={() => flip(name)} icon={crew ? <CrewRoleSvg icon={crewRoleIconKey(name)} size={20} /> : <img src={instrumentIconFor(name)} alt="" />}>{name}</Chip>)}
      <button type="button" className="stp-chip more" aria-haspopup="dialog" onClick={() => setMore(true)}><Icon name="search" size={18} />Més</button>
      {more && (crew ? <CrewSheet title={title} value={value} onChange={onChange} onClose={() => setMore(false)} /> : <InstrumentsSheet title={title} value={value} onChange={onChange} onClose={() => setMore(false)} />)}
    </div>
  );
}

/** El càrrec a l'agència, en text: un dels de sempre o el que s'escrigui. */
export function JobChips({ value, onChange, help }: { value: string; onChange: (next: string) => void; help?: string }) {
  const known = JOBS.some(([name]) => name === value), [other, setOther] = useState(!!value && !known);
  return (
    <>
      <div className="stp-chips" role="group" aria-label="Càrrec" data-help={help}>
        {JOBS.map(([name, icon]) => <Chip key={name} on={!other && value === name} icon={<Icon name={icon} size={20} />} onClick={() => { setOther(false); onChange(name); }}>{name}</Chip>)}
        <Chip on={other} icon={<Icon name="pencil" size={19} />} onClick={() => { if (!other) { setOther(true); onChange(""); } }}>Un altre</Chip>
      </div>
      {other && <label className="stp-field"><input aria-label="Escriu el càrrec" placeholder="Quin càrrec?" value={value} autoFocus maxLength={60} onChange={(e) => onChange(e.target.value)} /></label>}
    </>
  );
}
