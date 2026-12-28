"use client";

import { XIcon } from "@/components/RouteSheetFields";
import { useReorder } from "@/components/useReorder";

export type ParamItem = {
  label: string;
  locked: boolean; // nom que l'app necessita tal com és
  note?: string; // què més porta aquest camp
};

export function GripIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
}

// El mode d'edició (el llapis) de Lloc, Hospitalitat i Detalls tècnics: els
// noms dels camps, l'ordre i treure'n. El valor no s'hi toca. S'ordenen
// arrossegant les tres ratlles.
export default function ParamList({ items, onLabel, onMove, onRemove }: {
  items: ParamItem[];
  onLabel: (index: number, label: string) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
}) {
  const order = useReorder<HTMLDivElement>(".rs-param-row", onMove);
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
            <button type="button" className="rs-param-btn danger" aria-label={`Elimina ${name}`} title="Elimina" onClick={() => onRemove(i)}><XIcon /></button>
          </div>
        );
      })}
    </div>
  );
}
