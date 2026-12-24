"use client";

import { useEffect, useState, type ReactNode } from "react";

// Què hi ha plegat, mentre l'app és oberta: en canviar de pestanya de la fitxa
// i tornar-hi, cada apartat queda com l'has deixat.
const folded = new Set<string>();

function useFold(name: string): [boolean, () => void] {
  const [open, setOpen] = useState(true);
  useEffect(() => { setOpen(!folded.has(window.location.pathname + name)); }, [name]);
  return [open, () => {
    const key = window.location.pathname + name;
    if (open) folded.add(key); else folded.delete(key);
    setOpen(!open);
  }];
}

const Chevron = () => (
  <svg className="cd-fold-chevron" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
);

// Títol d'un apartat de la fitxa (.cd-fsec) que el plega i el desplega. Al
// mòbil, tots; a l'escriptori, només els que porten «desktop».
// Amagar-ne el contingut ho fa el CSS a partir d'aria-expanded.
export default function FoldTitle({ children, desktop = false }: { children: ReactNode; desktop?: boolean }) {
  const [phone, setPhone] = useState(false);
  const [open, toggle] = useFold(typeof children === "string" ? children : "");
  useEffect(() => {
    const m = window.matchMedia("(max-width: 640px)");
    const update = () => setPhone(m.matches);
    update();
    m.addEventListener("change", update);
    return () => m.removeEventListener("change", update);
  }, []);

  if (!phone && !desktop) return <h2 className="cd-fsec-title">{children}</h2>;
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
