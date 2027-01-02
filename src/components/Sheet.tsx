"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Com una persiana: arrossegant-la cap avall (des de dalt de tot del seu
// contingut) es tanca. Si no s'arrossega prou, torna al seu lloc. Les rodes,
// els camps i els botons de més i menys no l'arrosseguen.
export function useDragToClose(onClose?: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let y0 = -1, t0 = 0, dy = 0;
    const reset = (animate: boolean) => {
      el.style.transition = animate ? "transform 0.18s ease-out" : "";
      el.style.transform = "";
      y0 = -1; dy = 0;
    };
    const start = (e: TouchEvent) => {
      const target = e.target as HTMLElement;
      if (!close.current) return;
      if (e.touches.length !== 1 || el.scrollTop > 0 || target.closest("input, textarea, select, .te-roll-col, .te-stepper")) { y0 = -1; return; }
      y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0;
      el.style.transition = "";
    };
    const move = (e: TouchEvent) => {
      if (y0 < 0) return;
      const d = e.touches[0].clientY - y0;
      if (d <= 0 || el.scrollTop > 0) { if (dy) { el.style.transform = ""; dy = 0; } return; }
      e.preventDefault(); // no fa scroll: arrossega la persiana
      dy = d;
      el.style.transform = `translateY(${d}px)`;
    };
    const end = () => {
      if (y0 < 0) return;
      const fast = dy > 40 && dy / Math.max(1, Date.now() - t0) > 0.6;
      if (dy > Math.min(140, el.offsetHeight * 0.3) || fast) {
        // Es tanca i, des d'on és, acaba de baixar (lib/motion.ts). Si en lloc de tancar-se pregunta alguna cosa, torna al seu lloc.
        y0 = -1;
        close.current?.();
        window.setTimeout(() => { if (el.isConnected && !el.closest("[data-leaving]")) reset(true); }, 60);
      } else reset(true);
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", () => reset(true));
    return () => {
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end);
    };
  }, []);
  return ref;
}

// Un panell que puja des de baix (al mòbil; a l'ordinador, una caixa al centre)
// amb una sola cosa per fer o per llegir. "alone": quan no s'obre des de dins
// d'un altre editor, va per sobre de tota la pàgina i es tanca amb Esc.
export default function Sheet({ title, sub, step, tall, alone, action, onClose, children }: {
  title: string; sub?: ReactNode; step?: ReactNode; tall?: boolean; alone?: boolean; action?: ReactNode; onClose: () => void; children: ReactNode;
}) {
  const drag = useDragToClose(onClose);
  const scrim = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // Qui toca dos cops de pressa el que l'obre no hi prem res ni el tanca.
  const since = useRef(0);
  useEffect(() => { since.current = performance.now(); }, []);
  useEffect(() => {
    if (!alone) return;
    // Amb un panell obert des d'un altre, Esc tanca només el de sobre.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || [...document.querySelectorAll(".te-scrim.alone:not([data-leaving])")].pop() !== scrim.current) return;
      e.stopImmediatePropagation();
      close.current();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [alone]);
  const panel = (
    <div ref={scrim} className={"te-scrim" + (alone ? " alone" : "")} onClickCapture={(e) => { if (e.detail && performance.now() - since.current < 350) { e.preventDefault(); e.stopPropagation(); } }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={drag} className={"te-sheet" + (tall ? " tall" : "")} role="dialog" aria-modal="true" aria-label={title}>
        <div className="te-grab" aria-hidden="true" />
        {step}
        <div className={"te-sheet-head" + (action && !sub ? " one" : "")}>
          <div><h3>{title}</h3>{sub && <p className="te-sub">{sub}</p>}</div>
          {action ? <div className="te-sheet-act">{action}<button type="button" className="cf-head-close" aria-label="Tanca" onClick={onClose}>✕</button></div>
            : <button type="button" className="cf-head-close" aria-label="Tanca" onClick={onClose}>✕</button>}
        </div>
        {children}
      </div>
    </div>
  );
  return alone ? createPortal(panel, document.body) : panel;
}
