"use client";

import { useState, type ReactNode } from "react";
import PlaceDot from "@/components/PlaceDot";
import { LLOC_ICONS, type LlocIcon } from "@/lib/route-sheet";
import { XIcon } from "@/components/RouteSheetFields";
import { useReorder } from "@/components/useReorder";

export type ParamItem = {
  label: string;
  locked: boolean; // nom que l'app necessita tal com és
  note?: string; // què més porta aquest camp
  icon?: LlocIcon; // només als llocs: es pot canviar
  gig?: boolean; // el lloc de l'esdeveniment, en lila
  extra?: ReactNode; // el que va a sota del nom
};

export function GripIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
}

// El mode d'edició (el llapis) de Lloc, Hospitalitat i Detalls tècnics: els
// noms dels camps, l'ordre i treure'n. El valor no s'hi toca. S'ordenen
// arrossegant les tres ratlles.
export default function ParamList({ items, onLabel, onMove, onRemove, onIcon }: {
  items: ParamItem[];
  onLabel: (index: number, label: string) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  onIcon?: (index: number, icon: LlocIcon) => void;
}) {
  const [picking, setPicking] = useState(-1); // de quin lloc es tria la icona
  const order = useReorder<HTMLDivElement>(".rs-param-row", (from, to) => { setPicking(-1); onMove(from, to); });
  return (
    <div ref={order.list} className={"rs-param-list" + (order.dragging ? " dragging" : "")}>
      {order.slot && <div className="rs-param-slot" style={order.slot} aria-hidden="true" />}
      {items.map((it, i) => {
        const name = it.label.trim() || "aquest camp";
        return (
          <div key={i} className={"rs-param-row" + (order.lifted(i) ? " lifted" : "")} style={order.style(i)}>
            <div className="rs-param-box">
              <button type="button" className="rs-param-grip" {...order.grip(i, name)}><GripIcon /></button>
              {it.locked ? <span className="rs-param-fixed">{it.label}</span> : (
                <span className="rs-param-name">
                  <input className="field-input" type="text" placeholder="Nom del camp" aria-label="Nom del camp" value={it.label} autoFocus={!it.label}
                    onChange={(e) => onLabel(i, e.target.value)} />
                  {it.note && <small>{it.note}</small>}
                </span>
              )}
            </div>
            {it.icon && onIcon && (
              <button type="button" className="rs-param-icon" aria-label={`Canvia la icona: ${name}`} title="Canvia la icona" aria-expanded={picking === i} onClick={() => setPicking(picking === i ? -1 : i)}>
                <PlaceDot icon={it.icon} gig={!!it.gig} />
              </button>
            )}
            <button type="button" className="rs-param-btn danger" aria-label={`Elimina ${name}`} title="Elimina" onClick={() => { setPicking(-1); onRemove(i); }}><XIcon /></button>
            {picking === i && it.icon && onIcon && (
              <div className="rs-param-icons" role="group" aria-label={`Icona de ${name}`}>
                {(Object.keys(LLOC_ICONS) as LlocIcon[]).filter((k) => !it.gig || k !== "dot").map((k) => (
                  <button key={k} type="button" aria-pressed={it.icon === k} aria-label={LLOC_ICONS[k]} title={LLOC_ICONS[k]} onClick={() => { onIcon(i, k); setPicking(-1); }}><PlaceDot icon={k} gig={!!it.gig} /></button>
                ))}
              </div>
            )}
            {it.extra}
          </div>
        );
      })}
    </div>
  );
}
