"use client";

import { useEffect, useRef, type RefObject } from "react";

// Al mòbil, lliscar el dit de costat sobre el contingut passa a la pestanya del costat:
// el contingut segueix el dit i, si no s'arriba prou lluny, torna al seu lloc. No toca
// res del que ja es mou amb el dit (el mapa, arrossegar algú, el que es desplaça de
// costat), ni la vora esquerra, que al telèfon és tornar enrere.
const EDGE = 26, NARROW = "(max-width: 899px)";

function taken(from: EventTarget | null, box: HTMLElement): boolean {
  for (let el = from instanceof Element ? from : null; el && el !== box; el = el.parentElement) {
    if (el.matches("input, textarea, select, .trip-map-box, .modal-overlay, .route-modal-overlay, .te-scrim")) return true;
    const s = getComputedStyle(el);
    if (s.touchAction === "none" || (/auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1)) return true;
  }
  return false;
}

/** «can»: si hi ha pestanya cap a aquell costat (1, la següent). «go»: anar-hi; si
 * torna una promesa, el contingut no torna a sortir fins que s'hi ha arribat.
 * «media»: a quines pantalles. */
export function useSwipeTabs(ref: RefObject<HTMLElement | null>, can: (by: 1 | -1) => boolean, go: (by: 1 | -1) => void | Promise<void>, media = NARROW) {
  const now = useRef({ can, go });
  now.current = { can, go };
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let x0 = 0, y0 = 0, t0 = 0, dx = 0, on: "" | "wait" | "side" = "", timer = 0, gone = false;
    const put = (x: number, ms: number, opacity = 1) => {
      el.style.transition = ms ? `transform ${ms}ms ease-out, opacity ${ms}ms ease-out` : "none";
      el.style.transform = x ? `translateX(${x}px)` : "none";
      el.style.opacity = String(opacity);
    };
    const clean = () => { el.classList.remove("sliding"); el.style.transition = el.style.transform = el.style.opacity = ""; };
    const settle = () => { put(0, 180); timer = window.setTimeout(clean, 200); };
    const start = (e: TouchEvent) => {
      on = "";
      const t = e.touches[0];
      if (el.classList.contains("sliding") || e.touches.length !== 1 || t.clientX < EDGE || !window.matchMedia(media).matches || taken(e.target, el)) return;
      x0 = t.clientX; y0 = t.clientY; t0 = Date.now(); dx = 0; on = "wait";
    };
    const move = (e: TouchEvent) => {
      if (!on) return;
      // S'està mantenint premut un bloc per editar-lo (useHoldEdit): ja no és lliscar.
      if (on === "wait" && el.closest("[data-held]")) { on = ""; return; }
      const t = e.touches[0], dy = t.clientY - y0;
      if (e.touches.length !== 1) { if (on === "side") settle(); on = ""; return; }
      dx = t.clientX - x0;
      if (on === "wait") {
        if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return;
        // Si algú altre ja se n'ocupa (arrossegar una persona a la seva plaça), no.
        if (Math.abs(dx) < Math.abs(dy) * 1.5 || !e.cancelable || e.defaultPrevented) { on = ""; return; }
        on = "side"; el.classList.add("sliding");
      }
      if (e.cancelable) e.preventDefault();
      put(now.current.can(dx < 0 ? 1 : -1) ? dx : dx / 6, 0);
    };
    const end = () => {
      const was = on, by = dx < 0 ? 1 : -1, far = Math.abs(dx) > el.clientWidth * 0.28 || (Math.abs(dx) > 34 && Math.abs(dx) / Math.max(1, Date.now() - t0) > 0.45);
      on = "";
      if (was !== "side") return;
      if (!far || !now.current.can(by)) { settle(); return; }
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { clean(); void now.current.go(by); return; }
      put(-by * el.clientWidth * 0.6, 120, 0);
      timer = window.setTimeout(() => {
        const there = now.current.go(by), show = () => { if (!gone) requestAnimationFrame(() => requestAnimationFrame(() => { if (!gone) settle(); })); };
        put(by * el.clientWidth * 0.3, 0, 0);
        if (there) void there.then(show); else show();
      }, 120);
    };
    const cancel = () => { if (on === "side") settle(); on = ""; };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", cancel);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      clean();
      el.removeEventListener("touchstart", start); el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end); el.removeEventListener("touchcancel", cancel);
    };
  }, [ref, media]);
}
