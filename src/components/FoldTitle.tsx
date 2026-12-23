"use client";

import { useEffect, useState, type ReactNode } from "react";

// Què hi ha plegat, mentre l'app és oberta: en canviar de pestanya de la fitxa
// i tornar-hi, cada apartat queda com l'has deixat.
const folded = new Set<string>();

// Títol d'un apartat de la fitxa (.cd-fsec) que el plega i el desplega. Al
// mòbil, tots; a l'escriptori, només els que porten «desktop» (Full de ruta).
// Amagar-ne el contingut ho fa el CSS a partir d'aria-expanded.
export default function FoldTitle({ children, desktop = false }: { children: ReactNode; desktop?: boolean }) {
  const [phone, setPhone] = useState(false);
  const [open, setOpen] = useState(true);
  const name = typeof children === "string" ? children : "";
  useEffect(() => {
    const m = window.matchMedia("(max-width: 640px)");
    const update = () => setPhone(m.matches);
    update();
    setOpen(!folded.has(window.location.pathname + name));
    m.addEventListener("change", update);
    return () => m.removeEventListener("change", update);
  }, [name]);

  if (!phone && !desktop) return <h2 className="cd-fsec-title">{children}</h2>;
  function toggle() {
    const key = window.location.pathname + name;
    if (open) folded.add(key); else folded.delete(key);
    setOpen(!open);
  }
  return (
    <h2 className="cd-fsec-title">
      <button type="button" className="cd-fold-btn" aria-expanded={open} onClick={toggle}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>
        {children}
      </button>
    </h2>
  );
}
