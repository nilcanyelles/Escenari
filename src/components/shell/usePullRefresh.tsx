"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import Icon from "@/components/Icon";

// Lliscar per pujar quan ja s'és a dalt de tot, amb el dit o amb dos dits al trackpad, actualitza
// la pàgina. Mentre arriba, el que hi havia es continua veient. Només compta un gest que comença
// a dalt (la inèrcia d'haver pujat, no), i no fa res si hi ha alguna cosa a mig escriure.
const FULL = 56, RING = 57;
const pullOf = (d: number, soft: number) => 100 * (1 - Math.exp(-d / soft));

export function usePullRefresh(main: RefObject<HTMLElement | null>, { can, refresh, done, busy }: {
  can: () => boolean; refresh: () => void; done: () => void; busy: boolean;
}) {
  const box = useRef<HTMLDivElement>(null), now = useRef({ can, refresh });
  now.current = { can, refresh };
  const [state, setState] = useState<"" | "load" | "done" | "off">("");
  const load = useRef(false), put = useRef((_v: number, _ms: number) => {});

  useEffect(() => {
    const el = main.current, ptr = box.current;
    if (!el || !ptr) return;
    const ring = ptr.querySelector("circle")!;
    let d = 0, typed: Element | null = null;
    put.current = (v, ms) => {
      d = v;
      el.classList.toggle("pulled", v > 0 || ms > 0);
      el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.22,.8,.3,1)` : "none";
      el.style.transform = v ? `translateY(${v}px)` : ms ? "translateY(0)" : "";
      if (!v && ms) window.setTimeout(() => { if (!d) { el.style.transform = el.style.transition = ""; el.classList.remove("pulled"); } }, ms + 20);
      ptr.style.transition = ms ? `opacity ${ms}ms` : "none";
      ptr.style.opacity = load.current ? "1" : String(Math.min(1, Math.max(0, (v - 12) / 36)));
      ring.style.strokeDashoffset = String(load.current ? 16 : RING - 52 * Math.min(1, v / FULL));
    };
    const free = () => !load.current && window.scrollY <= 0 && !typed?.isConnected && now.current.can();
    const go = () => {
      if (!navigator.onLine) { setState("off"); put.current(0, 180); window.setTimeout(() => setState(""), 1800); return; }
      load.current = true;
      setState("load");
      put.current(FULL, 180);
      now.current.refresh();
    };
    const input = (e: Event) => { const t = e.target as HTMLInputElement; if (t.type !== "search") typed = t; };

    let y0: number | null = null, x0 = 0, on = false;
    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      on = false;
      y0 = e.touches.length === 1 && free() && !(t.target as Element).closest("input, textarea, select, .modal-overlay, .route-modal-overlay, .te-scrim, .trip-map-box") ? t.clientY : null;
      x0 = t.clientX;
    };
    const move = (e: TouchEvent) => {
      if (y0 === null) return;
      const t = e.touches[0], dy = t.clientY - y0, dx = Math.abs(t.clientX - x0);
      if (!on) {
        if (Math.abs(dy) < 4 && dx < 4) return;
        if (dy <= dx * 1.2 || window.scrollY > 0 || !e.cancelable || e.defaultPrevented) { y0 = null; return; }
        on = true;
      }
      e.preventDefault();
      put.current(dy > 0 ? pullOf(dy, 160) : 0, 0);
    };
    const end = (e: TouchEvent) => { const was = on; y0 = null; on = false; if (was) { if (d >= FULL && e.type === "touchend") go(); else put.current(0, 180); } };

    let live = false, ok = false, sum = 0, still = 0;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      if (!live) { live = true; sum = 0; ok = free() && !(e.target as Element).closest(".modal-overlay, .route-modal-overlay, .te-scrim, .trip-map-box"); }
      window.clearTimeout(still);
      still = window.setTimeout(() => { live = false; if (ok && d && !load.current) put.current(0, 180); }, 150);
      if (!ok || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const y = -e.deltaY * (e.deltaMode ? 16 : 1);
      if (!sum && y <= 0) { ok = false; return; }
      if (sum) e.preventDefault();
      sum = Math.max(0, sum + y);
      put.current(pullOf(sum, 300), 0);
      if (d >= FULL) { ok = false; go(); }
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", end); el.addEventListener("touchcancel", end);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("input", input);
    return () => {
      window.clearTimeout(still);
      el.removeEventListener("touchstart", start); el.removeEventListener("touchmove", move);
      el.removeEventListener("touchend", end); el.removeEventListener("touchcancel", end);
      el.removeEventListener("wheel", wheel); el.removeEventListener("input", input);
    };
  }, [main]);

  // Ja ha arribat: la pàgina torna al seu lloc, nova.
  const was = useRef(false), end = useRef(done);
  end.current = done;
  useEffect(() => {
    if (was.current && !busy) {
      load.current = false;
      end.current();
      put.current(0, 220);
      setState("done");
      const t = window.setTimeout(() => setState(""), 1400);
      was.current = false;
      return () => window.clearTimeout(t);
    }
    was.current = busy;
  }, [busy]);

  return (
    <>
      <div ref={box} className={"ptr" + (state === "load" ? " on" : "")} aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><circle cx="12" cy="12" r="9" /></svg>
      </div>
      <div className="ptr-say" role="status">{state === "done" ? <span><Icon name="check" size={15} />Actualitzat</span> : state === "off" ? <span>Sense connexió</span> : state === "load" ? <span className="sr-only">S&apos;està actualitzant</span> : null}</div>
    </>
  );
}
