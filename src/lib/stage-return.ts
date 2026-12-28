"use client";

import { useEffect } from "react";

// D'on s'ha obert el mode escenari, per tornar-hi: la mateixa pantalla, amb la mateixa pestanya i
// filtres, i a l'altura de la setlist o la cançó que s'havia tocat (l'element amb data-stage).
export type StageReturn = { to: string; from: string; id: string; keep?: Record<string, string>; fresh?: boolean; left?: number };
const KEY = "escenari-torna", SOON = 8000;

function read(): StageReturn | null {
  try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch { return null; }
}
function write(r: StageReturn | null) {
  try { if (r) sessionStorage.setItem(KEY, JSON.stringify(r)); else sessionStorage.removeItem(KEY); } catch { /* sense memòria: es torna on sempre */ }
}
const here = () => window.location.pathname + window.location.search;

/** S'obre `to` des d'aquí. `fresh`: en tornar cal demanar la pantalla de nou, no la que hi havia. */
export function markStage(to: string, id = "", more: Pick<StageReturn, "keep" | "fresh"> = {}): string {
  write({ to, from: here() + window.location.hash, id, ...more });
  return to;
}
/** Per on s'ha entrat al mode escenari que hi ha obert, si se sap. */
export function stageFrom(): StageReturn | null {
  const r = read();
  return r && r.to === here() ? r : null;
}
/** Se surt del mode escenari, amb el botó de l'app o amb el d'enrere del mòbil. */
export function stageLeft() {
  const r = read();
  if (r) write({ ...r, left: Date.now() });
}
/** D'on es torna, si s'acaba de sortir del mode escenari. */
export function cameBack(): StageReturn | null {
  const r = read();
  return r?.left && Date.now() - r.left < SOON ? r : null;
}

/** En tornar, la setlist o la cançó que s'havia obert queda a la vista. */
export function useStageReturn() {
  useEffect(() => {
    const r = cameBack();
    if (!r?.id) return;
    const wait = window.setTimeout(() => {
      const el = document.querySelector(`[data-stage="${CSS.escape(r.id)}"]`);
      if (!el) return;
      write(null);
      const b = el.getBoundingClientRect();
      if (b.top < 70 || b.bottom > window.innerHeight - 90) el.scrollIntoView({ block: "center" });
    }, 150);
    return () => window.clearTimeout(wait);
  }, []);
}
