"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";

// Què hi ha plegat, mentre l'app és oberta: en canviar de pestanya de la fitxa
// i tornar-hi, cada apartat queda com l'has deixat.
const folded = new Set<string>();

/** Si l'apartat «name» d'aquesta pàgina està plegat. Només al navegador (en un efecte o un clic). */
export function isFolded(name: string): boolean {
  return folded.has(window.location.pathname + name);
}

// Quan s'hi ha entrat pel llapis d'un apartat: els que són desplegats. Al principi
// només aquell; els altres s'obren i es pleguen com sempre, i no se'n recorda res
// quan se surt.
export const OnlyOpen = createContext<Set<string> | null>(null);

function useFold(name: string, onToggle?: (open: boolean) => void): [boolean, () => void] {
  const only = useContext(OnlyOpen);
  const [open, setOpen] = useState(!only || only.has(name));
  useIsomorphicLayoutEffect(() => { setOpen(only ? only.has(name) : !isFolded(name)); }, [name, only]);
  return [open, () => {
    if (only) { if (open) only.delete(name); else only.add(name); }
    else { const key = window.location.pathname + name; if (open) folded.add(key); else folded.delete(key); }
    setOpen(!open);
    onToggle?.(!open);
  }];
}

export const Chevron = () => (
  <svg className="cd-fold-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
);

// Títol d'un apartat de la fitxa (.cd-fsec) que el plega i el desplega.
// Amagar-ne el contingut ho fa el CSS a partir d'aria-expanded; onToggle, per a
// qui no vol ni crear el contingut mentre és plegat (el mapa dels Desplaçaments).
export default function FoldTitle({ children, onToggle }: { children: ReactNode; onToggle?: (open: boolean) => void }) {
  const [open, toggle] = useFold(typeof children === "string" ? children : "", onToggle);
  return (
    <h2 className="cd-fsec-title">
      <button type="button" className="cd-fold-btn" aria-expanded={open} onClick={toggle}>
        <Chevron />
        {children}
      </button>
    </h2>
  );
}

// La barra d'una secció del Full de ruta: es plega prement a qualsevol punt. El
// botó del títol s'estén per tota la barra, i les eines («children») hi van a sobre.
export function FoldBar({ title, icon, count, children }: { title: string; icon: ReactNode; count?: ReactNode; children?: ReactNode }) {
  const [open, toggle] = useFold(title);
  return (
    <div className="cd-fsec-head cd-fold-bar">
      <h2 className="cd-fsec-title">
        <button type="button" className="cd-fold-btn" aria-expanded={open} onClick={toggle}>{icon}<span>{title}</span></button>
      </h2>
      {count}
      <div className="cd-fsec-tools">{children}</div>
      <Chevron />
    </div>
  );
}
