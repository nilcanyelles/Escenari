"use client";

import { useEffect, useRef, useState } from "react";

type Drag = { from: number; to: number; dy: number; shift: number; slotTop: number; height: number };
type Live = { from: number; to: number; tops: number[]; heights: number[]; y: number; startY: number; scroller: Element; raf: number };

const EDGE = 70; // a prop de dalt o de baix de la llista, corre sola

function scrollerOf(el: Element): Element {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement || document.documentElement;
}

// Ordenar una llista arrossegant la nansa de cada fila, amb el ratolí o amb el dit, o amb les
// fletxes del teclat: la fila segueix el punter, les altres s'aparten i un requadre marca on
// caurà (`slot`). L'ordre no canvia fins que es deixa anar.
// `list` va a la llista (amb position: relative) i `row` diu quines en són les files.
export function useReorder<L extends HTMLElement>(row: string, onMove: (from: number, to: number) => void) {
  const list = useRef<L>(null);
  const live = useRef<Live | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const move = useRef(onMove);
  move.current = onMove;
  useEffect(() => () => { if (live.current) cancelAnimationFrame(live.current.raf); }, []);
  const rows = () => [...(list.current?.querySelectorAll<HTMLElement>(row) || [])];

  function update() {
    const l = live.current;
    if (!l) return;
    const { from, tops, heights } = l, last = tops.length - 1;
    const bottom = tops[last] + heights[last];
    const dy = Math.max(tops[0] - tops[from], Math.min(bottom - heights[from] - tops[from], l.y + l.scroller.scrollTop - l.startY));
    const top = tops[from] + dy, end = top + heights[from];
    const mid = (i: number) => tops[i] + heights[i] / 2;
    let to = from;
    for (let i = from + 1; i <= last && end > mid(i); i++) to = i;
    for (let i = from - 1; i >= 0 && top < mid(i); i--) to = i;
    l.to = to;
    const gap = last > 0 ? tops[1] - tops[0] - heights[0] : 0;
    setDrag({
      from, to, dy, shift: heights[from] + gap, height: heights[from],
      slotTop: to > from ? tops[to] + heights[to] - heights[from] : tops[to],
    });
  }
  function autoScroll() {
    const l = live.current;
    if (!l) return;
    const r = l.scroller.getBoundingClientRect(), a = Math.max(0, r.top) + EDGE, b = Math.min(window.innerHeight, r.bottom) - EDGE;
    const over = l.y < a ? l.y - a : l.y > b ? l.y - b : 0;
    if (over) {
      const before = l.scroller.scrollTop;
      l.scroller.scrollTop += Math.max(-12, Math.min(12, over / 5));
      if (l.scroller.scrollTop !== before) update();
    }
    l.raf = requestAnimationFrame(autoScroll);
  }
  function start(e: React.PointerEvent<HTMLElement>, from: number) {
    if (e.button !== 0 || live.current || !list.current) return;
    const all = rows(), scroller = scrollerOf(list.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    live.current = {
      from, to: from, tops: all.map((r) => r.offsetTop), heights: all.map((r) => r.offsetHeight),
      y: e.clientY, startY: e.clientY + scroller.scrollTop, scroller, raf: requestAnimationFrame(autoScroll),
    };
    update();
  }
  function end(drop: boolean) {
    const l = live.current;
    if (!l) return;
    cancelAnimationFrame(l.raf);
    live.current = null;
    setDrag(null);
    if (drop && l.to !== l.from) move.current(l.from, l.to);
  }
  function key(e: React.KeyboardEvent, i: number) {
    const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : -1;
    if (live.current || to < 0 || to >= rows().length) return;
    e.preventDefault();
    move.current(i, to);
    requestAnimationFrame(() => rows()[to]?.querySelector<HTMLElement>("[data-grip]")?.focus());
  }
  function offset(i: number): number {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (i > drag.from && i <= drag.to) return -drag.shift;
    if (i < drag.from && i >= drag.to) return drag.shift;
    return 0;
  }

  return {
    list,
    dragging: !!drag,
    slot: drag ? { top: drag.slotTop, height: drag.height } : null,
    lifted: (i: number) => drag?.from === i,
    style: (i: number) => (drag ? { transform: `translateY(${offset(i)}px)` } : undefined),
    grip: (i: number, name: string) => ({
      "data-grip": "",
      "aria-label": `Mou ${name}: arrossega o fes servir les fletxes amunt i avall`, title: "Arrossega per canviar l'ordre",
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => start(e, i),
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => { if (live.current) { live.current.y = e.clientY; update(); } },
      onPointerUp: () => end(true), onPointerCancel: () => end(false), onLostPointerCapture: () => end(false),
      onContextMenu: (e: React.MouseEvent) => { if (live.current) e.preventDefault(); },
      onKeyDown: (e: React.KeyboardEvent) => key(e, i),
    }),
  };
}

export function moved<T>(list: T[], from: number, to: number): T[] {
  const next = list.slice();
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
