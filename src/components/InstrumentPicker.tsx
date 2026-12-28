"use client";

import { useState } from "react";
import Icon from "@/components/Icon";
import InstrumentSheet from "@/components/InstrumentSheet";
import { InstrumentSvg, instrumentIconKey } from "@/lib/instruments";
import { instrumentIconFit, instrumentIconFor } from "@/lib/tags";
import { normalize } from "@/lib/text";

// Per als instruments amb una imatge (public/instruments/), es mostra
// aquesta abans que la icona vectorial genèrica. Amb `disc`, omple la rodona
// d'una formació (.fm-disc): el cos s'hi talla i la punta en surt una mica.
export function InstrumentIcon({ name, icon, size = 15, disc = false }: { name: string; icon: Parameters<typeof InstrumentSvg>[0]["icon"]; size?: number; disc?: boolean }) {
  const photo = instrumentIconFor(name);
  if (photo && disc) return <img className={"fm-pic " + instrumentIconFit(photo)} src={photo} alt="" />;
  if (photo) return <img className="instr-photo-icon" src={photo} alt="" style={{ width: size, height: size }} />;
  return <InstrumentSvg icon={icon} size={size} />;
}

type Props = { value: string[]; onChange: (next: string[]) => void };

const without = (list: string[], name: string) => list.filter((v) => normalize(v) !== normalize(name));

// La finestra per triar-ne més d'un: tocar una fitxa la marca o la desmarca.
export function InstrumentsSheet({ value, onChange, title = "Instruments", onClose }: Props & { title?: string; onClose: () => void }) {
  return (
    <InstrumentSheet title={title} picked={value} onClose={onClose}
      onPick={(name) => { const rest = without(value, name); onChange(rest.length < value.length ? rest : [...value, name]); }} />
  );
}

// Els instruments d'algú: els triats, amb la icona i el nom, i un botó que obre la finestra.
export default function InstrumentPicker({ value, onChange, title }: Props & { title?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="chip-row ins-row">
      {value.map((name) => (
        <span className="instrument-chip" key={name}>
          <InstrumentIcon name={name} icon={instrumentIconKey(name)} />
          {name}
          <button type="button" onClick={() => onChange(without(value, name))} aria-label={`Treu ${name}`} title={`Treu ${name}`}>✕</button>
        </span>
      ))}
      <button type="button" className="ins-add" aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon name="plus" size={16} />Instrument</button>
      {open && <InstrumentsSheet value={value} onChange={onChange} title={title} onClose={() => setOpen(false)} />}
    </div>
  );
}
