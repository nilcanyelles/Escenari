"use client";

import { useEffect, useRef, type RefObject } from "react";

// Mantenir premut un bloc de la pantalla (o, amb el ratolí, també el botó dret) per editar-lo.
// Cada bloc que es pot editar porta data-hold amb què s'edita; un de dins d'un altre mana. Els
// botons i els enllaços continuen fent el seu, tret dels que porten data-through, que es poden
// tocar i també mantenir. Lliscar, seleccionar text amb el ratolí o moure el mapa no compta.

const OWN = "a, button, input, textarea, select, label, [contenteditable], [role='button']";
const NEVER = ".trip-map-box, .cd-dropdown, .modal-overlay, .te-scrim, [data-nohold]";
export const HELD = "escenari:held";
const WAIT = 450, SHOW = 110;

const zoneOf = (target: EventTarget | null): HTMLElement | null => {
  const el = target instanceof Element ? target : null, own = el?.closest(OWN);
  if (!el || el.closest(NEVER) || (own && !own.matches("[data-through]"))) return null;
  return el.closest<HTMLElement>("[data-hold]");
};
const picked = () => { const s = window.getSelection(); return !!s && !s.isCollapsed && !!s.toString().trim(); };

// En aixecar el dit, el que hi hagi a sota (el formulari ja és obert) no s'ha de prémer.
function swallowClick() {
  const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); };
  const end = () => { window.removeEventListener("click", stop, true); window.removeEventListener("pointerdown", end, true); window.removeEventListener("pointerup", soon, true); window.removeEventListener("pointercancel", soon, true); };
  const soon = () => window.setTimeout(end, 350);
  window.addEventListener("click", stop, true);
  window.addEventListener("pointerdown", end, true);
  window.addEventListener("pointerup", soon, true);
  window.addEventListener("pointercancel", soon, true);
}

/** «edit»: què s'ha mantingut premut (data-hold). «hint»: s'ha tocat un bloc que no fa res més. */
export function useHoldEdit(ref: RefObject<HTMLElement | null>, edit: (what: string) => void, hint: () => void) {
  const now = useRef({ edit, hint });
  now.current = { edit, hint };
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let zone: HTMLElement | null = null, x = 0, y = 0, far = 10, wait = 0, show = 0;
    const stop = () => { window.clearTimeout(wait); window.clearTimeout(show); zone?.removeAttribute("data-pressing"); zone = null; };
    const fire = (el: HTMLElement) => {
      stop();
      el.dispatchEvent(new CustomEvent(HELD, { bubbles: true })); // la guia de l'ajuda hi avança
      now.current.edit(el.dataset.hold!);
    };
    const down = (e: PointerEvent) => {
      stop();
      if (!e.isPrimary || e.button || e.ctrlKey) { if (!e.isPrimary) stop(); return; }
      const el = zoneOf(e.target);
      if (!el) return;
      zone = el; x = e.clientX; y = e.clientY; far = e.pointerType === "mouse" ? 4 : 10;
      show = window.setTimeout(() => el.setAttribute("data-pressing", ""), SHOW);
      wait = window.setTimeout(() => {
        if (e.pointerType === "mouse" && picked()) { stop(); return; }
        root.setAttribute("data-held", "");
        swallowClick();
        navigator.vibrate?.(12);
        fire(el);
      }, WAIT);
    };
    const move = (e: PointerEvent) => { if (zone && Math.hypot(e.clientX - x, e.clientY - y) > far) stop(); };
    const up = () => { stop(); root.removeAttribute("data-held"); };
    const menu = (e: MouseEvent) => {
      const el = zoneOf(e.target), touch = (e as PointerEvent).pointerType === "touch";
      if (!el) { if (root.hasAttribute("data-held")) e.preventDefault(); return; }
      // Sobre un text seleccionat, el menú del navegador, per copiar-lo.
      if (!touch && picked()) return;
      e.preventDefault();
      if (!touch) fire(el);
    };
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented || !(e.target instanceof Element) || e.target.closest(`${OWN}, summary, [data-nohint]`) || !zoneOf(e.target) || picked()) return;
      now.current.hint();
    };
    root.addEventListener("pointerdown", down);
    root.addEventListener("contextmenu", menu);
    root.addEventListener("click", click);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("scroll", stop, { capture: true, passive: true });
    return () => {
      stop();
      root.removeEventListener("pointerdown", down); root.removeEventListener("contextmenu", menu); root.removeEventListener("click", click);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up);
      window.removeEventListener("scroll", stop, { capture: true });
    };
  }, [ref]);
}
