"use client";

import type { ReactNode } from "react";
import { NOT_GOING, ON_OWN } from "@/lib/trips";

function Chip({ name, label, onRemove }: { name: string; label: string; onRemove: () => void }) {
  return <span className="trip-person">{name} <button type="button" className="trip-person-x" title={label} aria-label={label} onClick={onRemove}>✕</button></span>;
}

export type VehicleChoice = { id: string; label: ReactNode; full: boolean; assign: (name: string) => void };

// Qui encara no va enlloc. Els que van pel seu compte o no fan el viatge
// queden a sota, per poder-ho desfer.
export function TripUnassigned({ people, choices, placeOf, onAssign }: {
  people: string[]; choices: VehicleChoice[]; placeOf: (name: string) => string; onAssign: (name: string, value: string) => void;
}) {
  const pending = people.filter((n) => !placeOf(n));
  const groups = [[ON_OWN, "Pel seu compte"], [NOT_GOING, "No fan aquest viatge"]].map(([id, label]) => ({ id, label, names: people.filter((n) => placeOf(n) === id) }));
  return (
    <>
      {people.length === 0 && <div className="t-dim">No hi ha ningú convocat a aquest viatge.</div>}
      {pending.length > 0 && (
        <>
          <div className="cd-subtitle trip-section">Persones sense assignar</div>
          <div className="trip-unassigned-list">
            {pending.map((n) => (
              <div key={n} className="trip-unassigned-row">
                <span>{n}</span>
                <div className="trip-unassigned-actions">
                  {choices.map((c) => <button key={c.id} type="button" className="btn-outline trip-btn trip-to-vehicle" disabled={c.full} onClick={() => c.assign(n)}>{c.label}{c.full ? " (ple)" : ""}</button>)}
                  <button type="button" className="btn-outline trip-btn" onClick={() => onAssign(n, ON_OWN)}>Pel seu compte</button>
                  <button type="button" className="btn-outline trip-btn" onClick={() => onAssign(n, NOT_GOING)}>No fa aquest viatge</button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      {groups.filter((g) => g.names.length > 0).map((g) => (
        <div key={g.id} className="trip-people">
          <span className="t-dim">{g.label}:</span>
          {g.names.map((n) => <Chip key={n} name={n} label={`Torna ${n} a sense assignar`} onRemove={() => onAssign(n, "")} />)}
        </div>
      ))}
    </>
  );
}
