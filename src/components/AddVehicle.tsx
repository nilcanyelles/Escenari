"use client";

import Icon from "@/components/Icon";
import { useState } from "react";
import { TRANSPORT_MODES, type TransportMode } from "@/lib/trips";

// Botó per afegir un vehicle: primer es clica i després es tria de quin tipus.
export default function AddVehicle({ first, onAdd }: { first: boolean; onAdd: (mode: TransportMode) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" className={"trip-add-vehicle" + (first ? " big" : "")} onClick={() => setOpen(true)}>
        <span aria-hidden="true">+</span> {first ? "Afegeix un vehicle" : "Afegeix un altre vehicle"}
      </button>
    );
  }
  return (
    <div className="trip-pick-vehicle" role="group" aria-label="Quin vehicle vols afegir?">
      <div className="trip-place-label">Quin vehicle vols afegir?</div>
      <div className="trip-pick-grid">
        {TRANSPORT_MODES.map((m, i) => (
          <button key={m.mode} type="button" autoFocus={i === 0} className="btn-outline" onClick={() => { setOpen(false); onAdd(m.mode); }}><Icon name={m.icon} /> {m.label}</button>
        ))}
      </div>
      <button type="button" className="trip-link" onClick={() => setOpen(false)}>Cancel·la</button>
    </div>
  );
}
