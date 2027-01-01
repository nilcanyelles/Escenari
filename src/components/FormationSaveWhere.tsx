"use client";

import { useState } from "react";
import Icon from "@/components/Icon";

type Point = { x: number; y: number };
type Page = { at: Point[] | null; on: boolean; day?: string };

// Un full de calendari amb la distribució a dins: encès, el bolo que canvia; apagat, el que es queda com estava.
function Sheet({ page: { at, on, day }, side }: { page: Page; side: "left" | "right" | "front" }) {
  const xs = (at || []).map((p) => p.x), ys = (at || []).map((p) => p.y), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const sx = Math.min(0.55, 40 / (w || 1)), sy = Math.min(0.9, 30 / (h || 1)), mx = Math.min(...xs) + w / 2, my = Math.min(...ys) + h / 2, r = xs.length > 14 ? 1.9 : 2.9;
  return (
    <g className={`fw-page ${side}${on ? " on" : ""}`}>
      <rect className="paper" x="39" y="12" width="54" height="68" rx="10" />
      <path className="top" d="M39 27V22a10 10 0 0 1 10-10h34a10 10 0 0 1 10 10v5z" />
      {day ? <text x="66" y="23" textAnchor="middle">{day}</text> : <><circle className="ring" cx="56" cy="19.5" r="2" /><circle className="ring" cx="76" cy="19.5" r="2" /></>}
      {(at || []).map((p, i) => <circle key={i} className="dot" cx={66 + (p.x - mx) * sx} cy={53.5 + (p.y - my) * sy} r={r} />)}
    </g>
  );
}

// On es desa una formació canviada des d'un bolo: a tots els que la fan servir, o només en aquest.
// Es diu amb el dibuix (els fulls encesos són els que canvien) i dues paraules.
export default function FormationSaveWhere({ now, was, day, busy, onSave }: {
  now: Point[]; was: Point[] | null; day: string; busy: boolean; // «was»: com era; null, si és nova
  onSave: (only: boolean) => void;
}) {
  const [picked, setPicked] = useState<boolean | null>(null), lit = { at: now, on: true }, dim = { at: was, on: false };
  const tile = (only: boolean, text: string, says: string) => (
    <button type="button" className="fw-tile" disabled={busy} aria-label={says} title={says} data-help={only ? "desar-aqui" : "desar-si"} onClick={() => { setPicked(only); onSave(only); }}>
      <svg viewBox="0 0 132 88" aria-hidden="true"><Sheet side="left" page={only ? dim : lit} /><Sheet side="right" page={only ? dim : lit} /><Sheet side="front" page={{ ...lit, day: only ? day : undefined }} /></svg>
      <b>{busy && picked === only ? <><Icon name="loader" size={15} />Desant…</> : text}</b>
    </button>
  );
  return (
    <div className="fw">
      {tile(false, "Tots els bolos", was ? "Tots els bolos que la fan servir" : "Per a tots els bolos: la podreu triar a qualsevol")}
      {tile(true, "Només aquest", was ? "Només aquest bolo: la del grup es queda com estava" : "Només aquest bolo: no sortirà a la llista del grup")}
    </div>
  );
}
