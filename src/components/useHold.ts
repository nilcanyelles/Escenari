"use client";

import { useEffect, useRef, type MouseEvent, type PointerEvent } from "react";

// Mantenir premut (o, amb el ratolí, el botó dret; o, amb el teclat, la fletxa avall) fa «onHold».
// El toc que ve després, en aixecar el dit, no compta. Moure el dit per lliscar ho deixa estar.
export function useHold(onHold: (() => void) | null) {
  const p = useRef({ timer: 0, held: false, x: 0, y: 0 }), run = useRef(onHold);
  run.current = onHold;
  useEffect(() => () => window.clearTimeout(p.current.timer), []);
  if (!onHold) return {};
  const stop = () => window.clearTimeout(p.current.timer);
  const go = () => { stop(); if (p.current.held) return; p.current.held = true; run.current?.(); };
  return {
    onPointerDown: (e: PointerEvent) => { stop(); Object.assign(p.current, { held: false, x: e.clientX, y: e.clientY }); if (e.button === 0) p.current.timer = window.setTimeout(go, 450); },
    onPointerMove: (e: PointerEvent) => { if (Math.hypot(e.clientX - p.current.x, e.clientY - p.current.y) > 10) stop(); },
    onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
    onContextMenu: (e: MouseEvent) => { e.preventDefault(); go(); if (e.button === 2) p.current.held = false; },
    onClickCapture: (e: MouseEvent) => { if (!p.current.held) return; p.current.held = false; if (e.detail) { e.preventDefault(); e.stopPropagation(); } },
  };
}
