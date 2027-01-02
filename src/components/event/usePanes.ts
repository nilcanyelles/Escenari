"use client";

import { startTransition, useEffect, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";
import { calm, listenSwipes, wide } from "@/components/shell/swipe";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import type { EventTab } from "@/lib/event-screen";
import { Pager, SLIDE_MS, type Seen } from "@/lib/pager";

// Passar d'una pestanya de l'esdeveniment a una altra, amb el dit, amb dos dits al trackpad, tocant
// la pestanya o arrossegant la ratlla de sota. El moviment és el de les pestanyes de l'app
// (lib/pager.ts), però aquí totes les dades ja hi són: les dues que es veuen són les de debò,
// posades de costat, i la que marxa es treu quan s'atura. La que només es veu de passada no
// demana res (EventCtx.away).

type Options = {
  tabs: EventTab[]; tab: EventTab;
  root: RefObject<HTMLElement | null>;   // la pantalla
  mark: RefObject<HTMLElement | null>;   // on s'enganxen les pestanyes en baixar
  onTab: (t: EventTab) => void;
  stay: () => ((go: () => void) => void) | null; // hi ha un text a mig escriure: qui ho pregunta abans de canviar
};
type Live = { pager: Pager | null; at: Map<EventTab, number>; left: Map<EventTab, number>; line: number | null };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** «wrap», on van les pestanyes obertes (una per «data-pane»); «bar», les icones; «shown», les que
 * hi ha posades; «moving», si s'estan movent; «go», anar a una. */
export function usePanes(o: Options) {
  const wrap = useRef<HTMLDivElement>(null), bar = useRef<HTMLDivElement>(null);
  const [beside, setBeside] = useState<EventTab[]>([]);
  const now = useRef({ ...o, beside });
  useIsomorphicLayoutEffect(() => { now.current = { ...o, beside }; }); // el que hi ha posat de debò, no el que s'està preparant
  // «at»: a quina alçada de la pàgina es veu cada una mentre es mouen; «left», on s'era en marxar-ne.
  const live = useRef<Live>({ pager: null, at: new Map(), left: new Map(), line: null }).current;

  const [move] = useState(() => {
    const paneOf = (t: EventTab) => wrap.current!.querySelector<HTMLElement>(`:scope > [data-pane="${t}"]`)!;
    const page = () => wrap.current!.closest<HTMLElement>(".route-modal-overlay") || (document.scrollingElement as HTMLElement);
    const line = (x: number) => {
      const el = bar.current;
      if (!el) return;
      el.style.setProperty("--at", String(x));
      [...el.querySelectorAll<HTMLElement>("[role=tab]")].forEach((b, i) => b.style.setProperty("--a", String(clamp(1 - Math.abs(i - x), 0, 1))));
    };
    // On començarà una pestanya. Amb la capçalera gran a la vista, la pàgina no es mou; si no, on
    // s'havia deixat o, el primer cop, pel principi.
    const startOf = (t: EventTab) => {
      const p = page(), y = p.scrollTop, { mark, root } = now.current, m = mark.current!, box = wrap.current!.getBoundingClientRect(), top = p === document.scrollingElement ? 0 : p.getBoundingClientRect().top;
      const stuck = m.getBoundingClientRect().top - top + y - parseFloat(getComputedStyle(m).scrollMarginTop || "0");
      const end = y + box.top - top + paneOf(t).offsetHeight + root.current!.getBoundingClientRect().bottom - box.bottom - p.clientHeight;
      return Math.max(0, Math.min(y < stuck - 1 ? y : Math.max(stuck, live.left.get(t) ?? 0), end));
    };
    const need = (list: EventTab[]) => {
      const { tab, beside } = now.current, more = list.filter((t) => t !== tab && !beside.includes(t));
      if (more.length) flushSync(() => setBeside([...beside, ...more]));
      list.forEach((t) => { if (t !== tab && !live.at.has(t)) live.at.set(t, startOf(t)); });
    };
    const draw = (seen: Seen[], L: number, R: number, f: number) => {
      const { tabs } = now.current, p = live.pager!, scroll = page(), w = scroll.clientWidth;
      need(seen.map((s) => tabs[s.i]));
      const { tab, beside } = now.current, y = scroll.scrollTop, fade = seen.length > 1 && !p.held && (calm() || p.short);
      for (const t of [tab, ...beside]) {
        const el = paneOf(t), s = seen.find((q) => tabs[q.i] === t), dy = t === tab ? 0 : y - live.at.get(t)!;
        el.style.visibility = s ? "visible" : "hidden";
        if (!s) continue;
        const dx = fade ? (calm() ? 0 : s.at * 28) : Math.round(s.at * w * 2) / 2;
        el.style.transform = `translate3d(${dx}px,${dy}px,0)`;
        el.style.opacity = fade ? String(Math.max(0, 1 - Math.abs(s.at) * 1.6)) : "";
        // El botó que és fix a baix de la pantalla es mou amb la seva pestanya, sense canviar d'alçada.
        const fab = el.querySelector<HTMLElement>(".es-fab");
        if (fab) el.style.setProperty("--under", Math.round(wrap.current!.getBoundingClientRect().top + dy + el.offsetHeight - window.innerHeight) + "px");
      }
      if (live.line === null) line(L === R ? L + f : L + (R - L) * f);
    };
    const clean = () => {
      live.pager = null;
      live.at.clear();
      const el = wrap.current;
      if (!el) return;
      delete el.dataset.moving;
      const own = paneOf(now.current.tab);
      own.style.visibility = own.style.transform = own.style.opacity = "";
      own.style.removeProperty("--under");
      flushSync(() => setBeside([])); // també si encara se n'estava preparant alguna
    };
    const goal = (i: number) => {
      const { tabs, tab, stay } = now.current, t = tabs[i], p = live.pager!;
      if (t === tab) return;
      const ask = stay();
      // Un cop desat hi va directament: l'historial i les dades s'estan movent, i la pestanya del costat podria no ser-hi a temps.
      if (ask) { queueMicrotask(() => { p.go(tabs.indexOf(tab)); ask(() => now.current.onTab(t)); }); return; }
      need([t]);
      const scroll = page(), y = scroll.scrollTop, to = live.at.get(t)!;
      live.at.set(tab, y); live.left.set(tab, y);
      flushSync(() => { setBeside([...now.current.beside.filter((x) => x !== t), tab]); now.current.onTab(t); });
      scroll.scrollTo(0, to);
      p.draw();
    };
    const begin = () => {
      if (live.pager) return live.pager;
      const { tabs, tab } = now.current;
      wrap.current!.dataset.moving = "";
      live.pager = new Pager(tabs.length, tabs.indexOf(tab), { calm, draw, goal, rest: () => { const p = live.pager; if (p && !p.held && !p.anim) clean(); } });
      return live.pager;
    };
    const go = (t: EventTab) => begin().go(now.current.tabs.indexOf(t), wide());
    const cancel = () => { if (live.pager) { live.pager.stop(); clean(); } };
    return { begin, go, cancel, line, page };
  });

  // Si la pestanya canvia per una altra banda (en tornar del formulari), hi va directament.
  useIsomorphicLayoutEffect(() => {
    const p = live.pager;
    if (p && o.tabs[p.goal] !== o.tab) queueMicrotask(move.cancel);
    if (!p && live.line === null) move.line(o.tabs.indexOf(o.tab));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.tab]);
  useEffect(() => {
    const el = wrap.current!, off = listenSwipes(el, {
      box: el, width: () => move.page().clientWidth, begin: move.begin, pager: () => live.pager,
      ready: () => now.current.tabs.length > 1,
    });
    // Tan bon punt es posa el dit, les del costat es van preparant, sense aturar res; si no era per
    // lliscar, es treuen. També a mig moviment, per si se'n passen dues de seguides.
    const ready = () => {
      const { tabs, tab } = now.current, i = live.pager ? live.pager.goal : tabs.indexOf(tab);
      startTransition(() => setBeside((b) => tabs.filter((t, k) => t !== tab && (Math.abs(k - i) === 1 || b.includes(t)))));
    };
    const drop = () => { if (!live.pager) startTransition(() => setBeside((b) => (b.length ? [] : b))); };
    el.addEventListener("touchstart", ready, { passive: true });
    el.addEventListener("touchend", drop); el.addEventListener("touchcancel", drop);
    return () => {
      off(); live.pager?.stop(); live.pager = null;
      el.removeEventListener("touchstart", ready); el.removeEventListener("touchend", drop); el.removeEventListener("touchcancel", drop);
    };
  }, [move, live]);

  // Arrossegar el dit per sobre de les icones: la ratlla el segueix i s'obre la pestanya on es deixa.
  useEffect(() => {
    const el = bar.current!;
    let id = -1, x0 = 0, side = false, raf = 0;
    const down = (e: PointerEvent) => { if (e.button || id >= 0 || wide()) return; id = e.pointerId; x0 = e.clientX; side = false; };
    const drag = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      if (!side) {
        if (Math.abs(e.clientX - x0) < 7) return;
        side = true;
        cancelAnimationFrame(raf);
        el.setPointerCapture(id);
      }
      const r = el.getBoundingClientRect(), n = now.current.tabs.length;
      live.line = clamp(((e.clientX - r.left) / r.width) * n - 0.5, 0, n - 1);
      move.line(live.line);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      if (!side || live.line === null) return;
      const { tabs, tab, stay } = now.current, i = e.type === "pointercancel" ? tabs.indexOf(tab) : Math.round(live.line), ask = stay();
      const from = live.line, to = ask ? tabs.indexOf(tab) : i, t0 = performance.now(), ms = calm() ? 1 : SLIDE_MS;
      const settle = (n: number) => {
        if (side && id >= 0) return; // l'han tornada a agafar
        const s = clamp((n - t0) / ms, 0, 1);
        move.line(live.line = from + (to - from) * (1 - (1 - s) ** 3));
        if (s < 1) raf = requestAnimationFrame(settle); else live.line = null;
      };
      raf = requestAnimationFrame(settle);
      if (tabs[i] === tab) return;
      if (ask) ask(() => move.go(tabs[i])); else move.go(tabs[i]);
    };
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", drag);
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    return () => {
      cancelAnimationFrame(raf);
      live.line = null;
      el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", drag);
      el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
    };
  }, [move, live]);

  return { wrap, bar, shown: o.tabs.filter((t) => t === o.tab || beside.includes(t)), moving: beside.length > 0, go: move.go };
}
