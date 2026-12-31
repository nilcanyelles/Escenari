"use client";

import { useState, type ReactNode } from "react";
import PlaceDot from "@/components/PlaceDot";
import { LLOC_COLORS, LLOC_ICONS, type LlocColor, type LlocIcon } from "@/lib/route-sheet";
import { XIcon } from "@/components/RouteSheetFields";
import { useReorder } from "@/components/useReorder";

export type ParamItem = {
  label: string;
  locked: boolean; // nom que l'app necessita tal com és
  note?: string; // què més porta aquest camp
  icon?: LlocIcon; // només als llocs: es pot canviar
  color?: LlocColor; // el del punt, si se n'ha triat un
  gig?: boolean; // el lloc de l'esdeveniment, en lila
  extra?: ReactNode; // el que va a sota del nom
};

// El color que es veu: el triat o el de sempre.
const shade = (it: ParamItem): LlocColor => it.color || (it.gig ? "lila" : "groc");

export function GripIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>;
}

// El mode d'edició (el llapis) de Lloc, Hospitalitat i Detalls tècnics: els
// noms dels camps, l'ordre i treure'n. El valor no s'hi toca. S'ordenen
// arrossegant les tres ratlles.
export default function ParamList({ items, onLabel, onMove, onRemove, onLook }: {
  items: ParamItem[];
  onLabel: (index: number, label: string) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  onLook?: (index: number, look: { icon?: LlocIcon; color?: LlocColor }) => void;
}) {
  const [picking, setPicking] = useState(-1); // de quin lloc es trien la icona i el color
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
            {it.icon && onLook && (
              <button type="button" className="rs-param-icon" aria-label={`Canvia la icona i el color: ${name}`} title="Canvia la icona i el color" aria-expanded={picking === i} onClick={() => setPicking(picking === i ? -1 : i)}>
                <PlaceDot icon={it.icon} gig={!!it.gig} color={it.color} />
              </button>
            )}
            <button type="button" className="rs-param-btn danger" aria-label={`Elimina ${name}`} title="Elimina" onClick={() => { setPicking(-1); onRemove(i); }}><XIcon /></button>
            {/* No es tanca en triar: així es canvien la icona i el color seguits. */}
            {picking === i && it.icon && onLook && (
              <div className="rs-param-icons">
                <p className="rs-look-now" aria-live="polite"><b>{LLOC_ICONS[it.icon]}</b><span>{LLOC_COLORS[shade(it)].name}</span></p>
                <div className="rs-look-colors" role="group" aria-label={`Color de ${name}`}>
                  {(Object.keys(LLOC_COLORS) as LlocColor[]).map((k) => (
                    <button key={k} type="button" aria-pressed={shade(it) === k} aria-label={LLOC_COLORS[k].name} title={LLOC_COLORS[k].name} onClick={() => onLook(i, { color: k })}><i style={{ background: LLOC_COLORS[k].hex }} /></button>
                  ))}
                </div>
                <div className="rs-look-icons" role="group" aria-label={`Icona de ${name}`}>
                  {(Object.keys(LLOC_ICONS) as LlocIcon[]).filter((k) => !it.gig || k !== "dot").map((k) => (
                    <button key={k} type="button" aria-pressed={it.icon === k} aria-label={LLOC_ICONS[k]} title={LLOC_ICONS[k]} onClick={() => onLook(i, { icon: k })}><PlaceDot icon={k} gig={!!it.gig} color={it.color} /></button>
                  ))}
                </div>
              </div>
            )}
            {it.extra}
          </div>
        );
      })}
    </div>
  );
}
