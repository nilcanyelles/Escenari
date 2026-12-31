"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type CSSProperties, type RefObject } from "react";

// El botó d'afegir d'una llista («+ Nou» a Esdeveniments, «+ Afegir membre» a Equip).
// Un sol botó que no salta: viu en una columna invisible que comença al seu lloc i
// arriba fins al final de la pàgina, i és «sticky»: puja amb la llista i es queda a
// la cantonada, just sota la capçalera, sense que calgui moure'l a cada desplaçament.
// A l'ordinador és rodó. Al mòbil porta la paraula; mentre s'acosta a la cantonada es
// va arrodonint al ritme del dit (--t, de 0 a 1), i en tornar enrere, al revés.
// «slotRef» és el forat que li guarda el lloc; «line», si n'hi ha, el del mòbil. El
// pare que el conté ha de ser «position: relative» i fer tota l'alçada de la llista.
const MORPH_PX = 130; // el tros de pantalla on canvia de forma
export default function AddButton({ slotRef, line = null, word, wordWidth, label, help, onClick }: {
  slotRef: RefObject<HTMLSpanElement>; line?: HTMLElement | null; word: string; wordWidth: number; label: string; help: string; onClick: () => void;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  const t = useRef<number | null>(null); // la forma que es veu ara
  const place = useCallback((ms: number) => {
    const rail = railRef.current, root = rail?.offsetParent, phone = window.matchMedia("(max-width: 640px)").matches, slot = (phone && line) || slotRef.current;
    if (!rail || !root || !slot) return;
    const r = slot.getBoundingClientRect(), box = root.getBoundingClientRect();
    if (!r.width) return;
    const corner = (document.querySelector(".app-head")?.getBoundingClientRect().bottom || 0) + 12, left = r.top - corner; // el que li falta per arribar a la cantonada
    const set = (k: string, v: string) => { if (rail.style.getPropertyValue(k) !== v) rail.style.setProperty(k, v); };
    set("top", Math.round((r.top - box.top) * 2) / 2 + "px");
    set("right", Math.round((box.right - r.right) * 2) / 2 + "px");
    set("--w", Math.round(r.width) + "px");
    set("--corner", Math.round(corner) + "px");
    rail.classList.add("on");
    // A dalt de tot de la pàgina ha de ser sencer, encara que hi hagi poc tros.
    const to = !phone ? 0 : left <= 0 ? 1 : Math.max(0, 1 - left / Math.min(MORPH_PX, Math.max(1, left + window.scrollY)));
    // Segueix el dit amb una mica d'inèrcia, perquè una rodeta a batzegades no es noti.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches, goal = still ? Math.round(to) : to;
    const now = !ms || still || t.current === null ? goal : t.current + (goal - t.current) * (1 - Math.exp(-ms / 50));
    t.current = Math.abs(goal - now) < 0.004 ? goal : now;
    // Arrenca i s'atura a poc a poc.
    set("--t", (t.current * t.current * (3 - 2 * t.current)).toFixed(4));
    return t.current !== goal;
  }, [slotRef, line]);
  // També després de cada canvi de la llista (filtres, més files…).
  useLayoutEffect(() => { place(0); });
  useEffect(() => {
    let raf = 0, last = 0;
    const step = (now: number) => {
      const more = place(last ? Math.min(50, now - last) : 16);
      last = more ? now : 0;
      raf = more ? requestAnimationFrame(step) : 0;
    };
    const go = () => { if (!raf) raf = requestAnimationFrame(step); };
    window.addEventListener("scroll", go, { passive: true });
    window.addEventListener("resize", go);
    const ro = new ResizeObserver(go), root = railRef.current?.offsetParent;
    if (root) ro.observe(root);
    if (slotRef.current?.parentElement) ro.observe(slotRef.current.parentElement);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", go);
      window.removeEventListener("resize", go);
      ro.disconnect();
    };
  }, [place, slotRef]);
  return (
    <div ref={railRef} className="ev-new-rail" style={{ "--word-w": wordWidth + "px" } as CSSProperties}>
      <button type="button" className="glow-cta ev-new" aria-label={label} title={label} onClick={onClick} data-help={help}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        <span>{word}</span>
      </button>
    </div>
  );
}
