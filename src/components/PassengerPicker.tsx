"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { isTyped, useTypeAhead } from "@/lib/use-type-ahead";

// "Passatgers" de qualsevol vehicle: es veuen els noms i, en clicar, s'obre la
// llista per triar-ne uns quants de cop. Va dins d'una graella .trip-car-people.
export default function PassengerPicker({ id, passengers, candidates, free, where, onChange }: {
  id: string; passengers: string[]; candidates: string[];
  free: number; // places que queden (Infinity si no se'n compten)
  where: (name: string) => string; // on va ara qui no és passatger d'aquest vehicle, o ""
  onChange: (names: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const waiting = candidates.filter((n) => !passengers.includes(n) && !where(n));
  const toggle = (n: string) => onChange(passengers.includes(n) ? passengers.filter((p) => p !== n) : [...passengers, n]);

  // Amb la llista oberta, escriure el començament d'un nom el tria si és
  // l'únic que hi encaixa; si n'hi ha més, hi va i Retorn el tria.
  const listRef = useRef<HTMLDivElement>(null);
  const typeAhead = useTypeAhead();
  useEffect(() => { if (open) listRef.current?.focus({ preventScroll: true }); }, [open]);
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const hit = isTyped(e) ? typeAhead(e.key, candidates) : null;
    if (!hit) return;
    e.preventDefault();
    const n = candidates[hit.index];
    e.currentTarget.querySelectorAll<HTMLButtonElement>("[aria-pressed]")[hit.index]?.focus();
    if (hit.only && !passengers.includes(n) && free > 0) toggle(n);
  }

  return (
    <>
      <span id={id + "-p"}>Passatgers</span>
      <button type="button" className={"field-input compact-field form-field trip-passengers" + (open ? " open" : "")} aria-expanded={open} aria-labelledby={id + "-p"} aria-describedby={id + "-n"} onClick={() => setOpen((o) => !o)}>
        <span id={id + "-n"}>{passengers.length === 1 ? "1 passatger" : passengers.length ? `${passengers.length} passatgers` : "Tria els passatgers"}</span><span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div ref={listRef} tabIndex={-1} onKeyDown={onKeyDown} className="trip-passenger-list" role="group" aria-label="Passatgers">
          <div className="trip-passenger-all">
            {waiting.length > 0 && free > 0 && <button type="button" className="trip-link" onClick={() => onChange([...passengers, ...waiting])}>Marca&apos;ls tots</button>}
            {passengers.length > 0 && <button type="button" className="trip-link" onClick={() => onChange([])}>Desmarca&apos;ls tots</button>}
            <button type="button" className="btn-outline trip-btn trip-seat-picker-close" onClick={() => setOpen(false)}>Fet</button>
          </div>
          {candidates.map((n) => {
            const on = passengers.includes(n), w = on ? "" : where(n);
            return <button key={n} type="button" aria-pressed={on} disabled={!on && free <= 0} className={"cd-dropdown-item" + (on ? " active" : "")} onClick={() => toggle(n)}>{n}{w && <span className="t-dim"> · {w}</span>}</button>;
          })}
          {free <= 0 && <div className="t-dim trip-road-note">No queden places de passatger.</div>}
        </div>
      )}
    </>
  );
}
