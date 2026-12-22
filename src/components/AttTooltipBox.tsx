"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// Tooltip d'assistència (qui ha dit sí/no/pendent), via portal a <body>.
// Es mesura a si mateix abans de mostrar-se i es col·loca sempre dins la
// pantalla: centrat sota la barra si hi cap, si no arrambat a la vora, i
// a sobre de la barra quan a sota no hi ha prou espai. Si té massa noms
// per a l'espai que queda, fa scroll per dins. Es tanca en fer scroll,
// en girar o redimensionar la pantalla, o en tocar fora (al mòbil, on no
// hi ha "treure el cursor").
export type AttTooltipState = {
  anchor: HTMLElement;
  content: React.ReactNode;
  interactive?: boolean;
  onClosed?: () => void;
} | null;

const GAP = 8;
const EDGE = 8;

export default function AttTooltipBox({ state, onClose, className }: { state: NonNullable<AttTooltipState>; onClose: () => void; className?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; maxH: number } | null>(null);
  const { anchor, content, interactive } = state;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = anchor.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(el.offsetWidth, vw - EDGE * 2);
    const h = el.scrollHeight;
    const below = vh - rect.bottom - GAP - EDGE;
    const above = rect.top - GAP - EDGE;
    const down = h <= below || below >= above;
    const maxH = Math.max(80, down ? below : above);
    const top = down ? rect.bottom + GAP : rect.top - GAP - Math.min(h, maxH);
    const left = Math.max(EDGE, Math.min(rect.left + rect.width / 2 - w / 2, vw - w - EDGE));
    setPos({ top, left, maxH });
  }, [anchor, content]);

  useEffect(() => {
    const close = () => onClose();
    // L'scroll de dins el mateix tooltip (llistes llargues) no el tanca.
    const scrolled = (e: Event) => {
      const t = e.target as Node | null;
      if (t && t instanceof Node && ref.current?.contains(t)) return;
      onClose();
    };
    const outside = (e: PointerEvent) => {
      const t = e.target as Node | null;
      if (t && (ref.current?.contains(t) || anchor.contains(t))) return;
      onClose();
    };
    window.addEventListener("scroll", scrolled, true);
    window.addEventListener("resize", close);
    document.addEventListener("pointerdown", outside, true);
    return () => {
      window.removeEventListener("scroll", scrolled, true);
      window.removeEventListener("resize", close);
      document.removeEventListener("pointerdown", outside, true);
    };
  }, [anchor, onClose]);

  if (typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={ref}
      className={"cc-att-tooltip cc-att-tooltip-portal" + (interactive ? " interactive" : "") + (className ? " " + className : "")}
      style={pos ? { top: pos.top, left: pos.left, maxHeight: pos.maxH } : { visibility: "hidden" }}
      // Un portal fa arribar els clics a qui l'ha obert dins l'arbre de
      // React: tocar dins el tooltip no ha de comptar com a tocar la barra.
      onClick={(e) => e.stopPropagation()}
    >
      {content}
    </div>,
    document.body
  );
}
