"use client";

import { useEffect, useRef, useState } from "react";
import { XIcon } from "@/components/RouteSheetFields";

export type ParamItem = {
  label: string;
  locked: boolean; // nom que l'app necessita tal com és
  note?: string; // què més porta aquest camp
};
type Drag = { from: number; to: number; dy: number; shift: number; slotTop: number; height: number };
type Live = { from: number; to: number; tops: number[]; heights: number[]; y: number; startY: number; scroller: Element; raf: number };

const EDGE = 70; // a prop de dalt o de baix de la pantalla, la llista corre sola

function scrollerOf(el: Element): Element {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement || document.documentElement;
}

// El mode d'edició (el llapis) de Lloc, Hospitalitat i Detalls tècnics: els
// noms dels camps, l'ordre i treure'n. El valor no s'hi toca. S'ordenen
// arrossegant les tres ratlles, amb el ratolí o amb el dit: la fila segueix el
// punter, les altres s'aparten i un requadre marca on caurà. L'ordre no canvia
// fins que es deixa anar.
export default function ParamList({ items, onLabel, onMove, onRemove }: {
  items: ParamItem[];
  onLabel: (index: number, label: string) => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const live = useRef<Live | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  useEffect(() => () => { if (live.current) cancelAnimationFrame(live.current.raf); }, []);

  function update() {
    const l = live.current;
    if (!l) return;
    const { from, tops, heights } = l, last = tops.length - 1;
    const bottom = tops[last] + heights[last];
    const dy = Math.max(-tops[from], Math.min(bottom - heights[from] - tops[from], l.y + l.scroller.scrollTop - l.startY));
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
    const over = l.y < EDGE ? l.y - EDGE : l.y > window.innerHeight - EDGE ? l.y - window.innerHeight + EDGE : 0;
    if (over) {
      const before = l.scroller.scrollTop;
      l.scroller.scrollTop += Math.max(-12, Math.min(12, over / 5));
      if (l.scroller.scrollTop !== before) update();
    }
    l.raf = requestAnimationFrame(autoScroll);
  }
  function start(e: React.PointerEvent<HTMLButtonElement>, from: number) {
    if (e.button !== 0 || live.current || !list.current) return;
    const rows = [...list.current.querySelectorAll<HTMLElement>(".rs-param-row")];
    const scroller = scrollerOf(list.current);
    e.currentTarget.setPointerCapture(e.pointerId);
    live.current = {
      from, to: from, tops: rows.map((r) => r.offsetTop), heights: rows.map((r) => r.offsetHeight),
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
    if (drop && l.to !== l.from) onMove(l.from, l.to);
  }
  // Amb el teclat, les fletxes sobre les tres ratlles.
  function key(e: React.KeyboardEvent, i: number) {
    const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : -1;
    if (live.current || to < 0 || to >= items.length) return;
    e.preventDefault();
    onMove(i, to);
    list.current?.querySelectorAll<HTMLElement>(".rs-param-grip")[to]?.focus();
  }
  function offset(i: number): number {
    if (!drag) return 0;
    if (i === drag.from) return drag.dy;
    if (i > drag.from && i <= drag.to) return -drag.shift;
    if (i < drag.from && i >= drag.to) return drag.shift;
    return 0;
  }

  return (
    <div ref={list} className={"rs-param-list" + (drag ? " dragging" : "")}>
      {drag && <div className="rs-param-slot" style={{ top: drag.slotTop, height: drag.height }} aria-hidden="true" />}
      {items.map((it, i) => {
        const name = it.label.trim() || "aquest camp";
        return (
          <div key={i} className={"rs-param-row" + (drag?.from === i ? " lifted" : "")} style={drag ? { transform: `translateY(${offset(i)}px)` } : undefined}>
            <div className="rs-param-box">
              <button type="button" className="rs-param-grip" aria-label={`Mou ${name}: arrossega o fes servir les fletxes amunt i avall`} title="Arrossega per canviar l'ordre"
                onPointerDown={(e) => start(e, i)}
                onPointerMove={(e) => { if (live.current) { live.current.y = e.clientY; update(); } }}
                onPointerUp={() => end(true)} onPointerCancel={() => end(false)} onLostPointerCapture={() => end(false)}
                onContextMenu={(e) => { if (live.current) e.preventDefault(); }}
                onKeyDown={(e) => key(e, i)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
              </button>
              {it.locked ? <span className="rs-param-fixed">{it.label}</span> : (
                <span className="rs-param-name">
                  <input className="field-input" type="text" placeholder="Nom del camp" aria-label="Nom del camp" value={it.label} autoFocus={!it.label}
                    onChange={(e) => onLabel(i, e.target.value)} />
                  {it.note && <small>{it.note}</small>}
                </span>
              )}
            </div>
            <button type="button" className="rs-param-btn danger" aria-label={`Elimina ${name}`} title="Elimina" onClick={() => onRemove(i)}><XIcon /></button>
          </div>
        );
      })}
    </div>
  );
}
