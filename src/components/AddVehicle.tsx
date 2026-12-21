"use client";

import Icon from "@/components/Icon";
import { useState } from "react";
import { TRANSPORT_MODES, type TransportMode } from "@/lib/trips";

// Botó per afegir un vehicle: es clica i es tria de quin tipus. En un viatge
// sense cap vehicle, la tria ja surt oberta.
export default function AddVehicle({ first, onAdd }: { first: boolean; onAdd: (mode: TransportMode) => void }) {
  const [open, setOpen] = useState(first);
  const [clicked, setClicked] = useState(false); // obert amb un clic: el focus va a la primera opció
  if (!open) {
    return (
      <button type="button" className={"trip-add-vehicle" + (first ? " big" : "")} onClick={() => { setOpen(true); setClicked(true); }}>
        <span aria-hidden="true">+</span> {first ? "Afegeix un vehicle" : "Afegeix un altre vehicle"}
      </button>
    );
  }
  return (
    <div className="trip-pick-vehicle" role="group" aria-label="Quin vehicle vols afegir?">
      <div className="trip-pick-head">
        <div className="trip-place-label">Quin vehicle vols afegir?</div>
        <button type="button" className="cf-head-close" title="Tanca" aria-label="Tanca la tria de vehicle" onClick={() => setOpen(false)}>✕</button>
      </div>
      <div className="trip-pick-grid">
        {TRANSPORT_MODES.map((m, i) => (
          <button key={m.mode} type="button" autoFocus={clicked && i === 0} className="btn-outline" onClick={() => { setOpen(false); onAdd(m.mode); }}><Icon name={m.icon} /> {m.label}</button>
        ))}
      </div>
    </div>
  );
}
