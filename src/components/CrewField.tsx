"use client";

import { useState } from "react";
import CrewSheet from "@/components/CrewSheet";
import Icon from "@/components/Icon";
import { CrewRoleSvg, crewRoleIconKey } from "@/lib/crewRoles";

/** Les funcions de crew d'algú: les triades i un botó que obre la finestra, com els instruments (InstrumentPicker). */
export default function CrewField({ value, onChange, title, help }: { value: string[]; onChange: (next: string[]) => void; title?: string; help?: string }) {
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
      <button type="button" className="ins-add" aria-haspopup="dialog" onClick={() => setOpen(true)} data-help={help}><Icon name="plus" size={16} />Funció</button>
      {open && <CrewSheet title={title} value={value} onChange={onChange} onClose={() => setOpen(false)} />}
    </div>
  );
}
