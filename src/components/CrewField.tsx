"use client";

import { useState } from "react";
import CrewRolePicker from "@/components/CrewRolePicker";
import Icon from "@/components/Icon";
import Sheet from "@/components/Sheet";
import { CrewRoleSvg, crewRoleIconKey } from "@/lib/crewRoles";

/** Les funcions de crew d'algú: les triades i un botó que obre la finestra, com els instruments (InstrumentPicker). */
export default function CrewField({ value, onChange }: { value: string[]; onChange: (next: string[]) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="chip-row ins-row">
      {value.map((name) => (
        <span className="instrument-chip" key={name}>
          <CrewRoleSvg icon={crewRoleIconKey(name)} />
          {name}
          <button type="button" onClick={() => onChange(value.filter((v) => v !== name))} aria-label={`Treu ${name}`} title={`Treu ${name}`}>✕</button>
        </span>
      ))}
      <button type="button" className="ins-add" aria-haspopup="dialog" onClick={() => setOpen(true)} data-help="perfil-crew"><Icon name="plus" size={16} />Funció</button>
      {open && <Sheet alone title="Funcions de crew" onClose={() => setOpen(false)}><CrewRolePicker value={value} onChange={onChange} /></Sheet>}
    </div>
  );
}
