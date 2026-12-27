"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { gigOf } from "@/lib/formations";
import type { Formation } from "@/lib/types";

// Desplegable propi (no un <select> natiu) perquè el menú surti sempre just
// a sota de la casella i amb la seva mateixa amplada — el navegador decideix
// això tot sol en un <select> natiu i no es pot forçar amb CSS.
export default function FormationSelect({ value, formations, onChange, onNew }: { value: string; formations: Formation[]; onChange: (id: string) => void; onNew?: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onDocClick(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);
  const current = formations.find((f) => f.id === value);
  const name = (f: Formation) => <>{f.preferred ? "★ " : ""}{f.name}{gigOf(f.id) && <>{" "}<small className="cd-only">només aquí</small></>}</>;
  return (
    <div ref={ref} className="cd-dropdown">
      <button type="button" className="field-input form-field cd-dropdown-trigger" onClick={() => setOpen((v) => !v)}>
        <span>{current ? name(current) : "Sense formació (convocatòria lliure)"}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
      </button>
      {open && (
        <div className="cd-dropdown-menu">
          <button type="button" className="cd-dropdown-item" onClick={() => { onChange(""); setOpen(false); }}>Sense formació (convocatòria lliure)</button>
          {formations.map((f) => (
            <button key={f.id} type="button" className="cd-dropdown-item" onClick={() => { onChange(f.id); setOpen(false); }}>
              {name(f)}
            </button>
          ))}
          {onNew && <button type="button" className="cd-dropdown-item new" onClick={() => { setOpen(false); onNew(); }}><Icon name="plus" size={15} />Nova formació</button>}
        </div>
      )}
    </div>
  );
}
