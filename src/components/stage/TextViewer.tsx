"use client";

// La lletra, o la fitxa d'una cançó sense partitura, amb els mateixos gestos que la partitura:
// tocar els costats passa, el mig ensenya els controls i dos dits canvien la mida de la lletra.

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { SCROLL_SPEEDS, type Area, type StageLook, type StageViewer } from "@/components/ScoreViewer";
import { windowFor } from "@/lib/score-layout";

export const TEXT_SIZES = [14, 44] as const;
const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function TextViewer({ song, from, size, custom, speed, onSize, dismiss, onMiddle, onEdge, onLook, onSay, children, ref }: {
  song: number; from: 1 | -1;
  // La mida de la lletra, i si se n'ha triat una que no és la de sempre. Sense `onSize`, no canvia.
  size?: number; custom?: boolean; onSize?: (n: number) => void;
  speed: number;
  dismiss: () => boolean; onMiddle: () => void; onEdge: (dir: 1 | -1) => boolean;
  onLook: (look: StageLook) => void; onSay: (text: string) => void;
  children: ReactNode;
  ref?: Ref<StageViewer>;
}) {
  const scroller = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null);
  const [auto, setAuto] = useState(false), [end, setEnd] = useState(false);
  // Les línies que quedarien a mitges a dalt i a baix es tapen: surten senceres al pas següent.
  const [covers, setCovers] = useState<{ top: number; bottom: number }>({ top: 0, bottom: 0 });
  const raf = useRef(0), going = useRef<number | null>(null), landing = useRef(0), still = useRef(0);
  const keep = useRef<{ line: number; off: number }>({ line: 0, off: 0 });
  const now = useRef({ size, custom, speed, onSize, dismiss, onMiddle, onEdge, onSay, auto });
  Object.assign(now.current, { size, custom, speed, onSize, dismiss, onMiddle, onEdge, onSay, auto });

  const lines = useCallback(() => {
    const el = scroller.current!, top = el.getBoundingClientRect().top - el.scrollTop;
    return Array.from(el.querySelectorAll("[data-row], .lyrics-line")).map((r) => r.getBoundingClientRect()).filter((r) => r.height > 0).map((r, i) => ({ a: i ? r.top - top : 0, b: r.bottom - top }));
  }, []);
  const settle = useCallback(() => {
    const el = scroller.current!, y = el.scrollTop, first = lines().findIndex((l) => l.b > y + 1);
    keep.current = first < 0 ? { line: 0, off: 0 } : { line: first, off: y - lines()[first].a };
    setEnd(y >= el.scrollHeight - el.clientHeight - 4);
  }, [lines]);
  const cover = useCallback(() => {
    const el = scroller.current!, y = el.scrollTop, H = el.clientHeight, all = lines(), whole = all.filter((l) => l.a >= y - 1 && l.b <= y + H + 1);
    if (!whole.length) return setCovers({ top: 0, bottom: 0 });
    const cutTop = all.some((l) => l.a < y - 1 && l.b > y + 1), cutEnd = all.some((l) => l.a < y + H - 1 && l.b > y + H + 1);
    setCovers({ top: cutTop ? Math.max(0, whole[0].a - y) : 0, bottom: cutEnd ? Math.max(0, y + H - whole[whole.length - 1].b) : 0 });
  }, [lines]);
  const bare = useCallback(() => setCovers((c) => (c.top || c.bottom ? { top: 0, bottom: 0 } : c)), []);
  const land = useCallback(() => {
    window.clearTimeout(landing.current);
    const el = scroller.current;
    if (going.current === null || !el) return;
    if (Math.abs(el.scrollTop - going.current) > 1.5) { still.current = performance.now() + 300; el.scrollTo({ top: going.current, behavior: "instant" }); }
    going.current = null;
    settle();
    if (!now.current.auto) cover();
  }, [settle, cover]);

  // S'entra pel començament o, tornant enrere, pel final.
  useLayoutEffect(() => {
    const el = scroller.current!;
    going.current = null; window.clearTimeout(landing.current);
    setAuto(false);
    el.scrollTo({ top: from < 0 ? Math.max(0, Math.min(windowFor(-1, lines(), el.scrollHeight, el.clientHeight) ?? 0, el.scrollHeight - el.clientHeight)) : 0, behavior: "instant" });
    settle(); bare();
    if (from < 0 && el.scrollHeight > el.clientHeight + 4) cover();
    if (!isStill()) sheet.current!.animate([{ transform: `translateX(${from * 34}px)`, opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 170, easing: "ease-out" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song]);

  // En canviar la mida de la lletra o girar l'aparell, es queda a la mateixa línia.
  const stay = useCallback(() => {
    const l = lines()[keep.current.line];
    if (l) scroller.current!.scrollTo({ top: l.a + Math.min(keep.current.off, l.b - l.a), behavior: "instant" });
    bare();
  }, [lines, bare]);
  const was = useRef(size);
  useLayoutEffect(() => { if (was.current !== size) stay(); was.current = size; }, [size, stay]);
  useEffect(() => {
    let w = 0;
    const ro = new ResizeObserver(() => { const c = scroller.current!.clientWidth; if (w && c !== w) stay(); w = c; });
    ro.observe(scroller.current!);
    return () => ro.disconnect();
  }, [stay]);

  useEffect(() => { onLook({ ready: true, auto, end }); }, [auto, end, onLook]);

  function step(dir: 1 | -1) {
    const el = scroller.current!, to = windowFor(dir, lines(), going.current ?? el.scrollTop, el.clientHeight);
    if (to === null) return edge(dir);
    const y = Math.max(0, Math.min(to, el.scrollHeight - el.clientHeight));
    if (Math.abs(y - el.scrollTop) < 1.5) return edge(dir);
    bare();
    if (auto || isStill()) { el.scrollTo({ top: y, behavior: "instant" }); settle(); if (!auto) cover(); return; }
    going.current = y;
    window.clearTimeout(landing.current); landing.current = window.setTimeout(land, 1200);
    el.scrollTo({ top: y, behavior: "smooth" });
  }
  function edge(dir: 1 | -1) {
    if (!onEdge(dir)) onSay(dir > 0 ? "És l'última cançó" : "És la primera cançó");
  }

  // El scroll que baixa sol. Un comptador propi: el navegador arrodoneix `scrollTop` i amb els
  // ritmes lents no s'arribaria a moure mai.
  useEffect(() => {
    if (!auto) return;
    const el = scroller.current!;
    let before = performance.now(), pos = el.scrollTop;
    const frame = (t: number) => {
      if (Math.abs(el.scrollTop - pos) > 3) pos = el.scrollTop; // l'han mogut amb el dit o el pedal
      pos += (SCROLL_SPEEDS[now.current.speed] * Math.min(100, t - before)) / 1000; before = t;
      el.scrollTop = pos;
      if (pos >= el.scrollHeight - el.clientHeight - 1) { setAuto(false); return; }
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf.current);
  }, [auto]);
  function toggleScroll(loud: boolean) {
    const el = scroller.current!;
    if (auto) { setAuto(false); if (loud) onSay("Scroll aturat"); return; }
    if (el.scrollHeight - el.clientHeight - el.scrollTop < 2) return onSay(el.scrollHeight <= el.clientHeight + 4 ? "Ja es veu sencera" : "Ja ets al final");
    land(); bare(); setAuto(true);
    if (loud) onSay(`Scroll: velocitat ${speed + 1} de ${SCROLL_SPEEDS.length}`);
  }
  function hides(r: Area): boolean {
    const text = document.createRange();
    return [...sheet.current!.querySelectorAll("[data-row], .lyrics-line")].some((row) => {
      text.selectNodeContents(row);
      return [...text.getClientRects()].some((q) => q.width > 0 && q.bottom > r.top + 2 && q.top < r.bottom - 2 && q.right > r.left && q.left < r.right);
    });
  }
  useImperativeHandle(ref, () => ({ step, toggleScroll, hides, speedText: (n) => `${auto ? "Scroll" : "Scroll aturat"}: velocitat ${n + 1} de ${SCROLL_SPEEDS.length}` }));

  const steps = useRef(step);
  steps.current = step;
  useEffect(() => {
    const el = scroller.current!, body = sheet.current!;
    let g: { x: number; y: number; dx: number; kind: "" | "swipe" | "move" | "pinch"; d: number; size: number } | null = null, pinched = 0, tapping = 0;
    const gap = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const loose = () => { going.current = null; window.clearTimeout(landing.current); still.current = 0; };
    const start = (e: TouchEvent) => {
      const t = e.touches;
      if (t.length === 2 && now.current.onSize) { body.style.transform = ""; g = { x: 0, y: 0, dx: 0, kind: "pinch", d: gap(t), size: now.current.size || 18 }; } else if (t.length === 1) g = { x: t[0].clientX, y: t[0].clientY, dx: 0, kind: "", d: 0, size: 0 };
    };
    const move = (e: TouchEvent) => {
      const t = e.touches;
      if (!g) return;
      if (g.kind === "pinch") {
        if (t.length < 2) return;
        if (e.cancelable) e.preventDefault();
        now.current.onSize?.(Math.max(TEXT_SIZES[0], Math.min(TEXT_SIZES[1], Math.round((g.size * gap(t)) / g.d))));
        return;
      }
      const dx = t[0].clientX - g.x, dy = t[0].clientY - g.y;
      if (!g.kind && Math.hypot(dx, dy) > 9) { g.kind = Math.abs(dx) > Math.abs(dy) * 1.4 ? "swipe" : "move"; if (g.kind === "move") { loose(); bare(); } }
      if (g.kind === "swipe") { if (e.cancelable) e.preventDefault(); g.dx = dx; body.style.transform = `translateX(${dx * 0.7}px)`; }
    };
    const finish = (e: TouchEvent) => {
      const q = g;
      if (!q) return;
      if (q.kind === "pinch") { if (e.touches.length < 2) { g = null; pinched = Date.now(); } return; }
      g = null; body.style.transform = "";
      if (e.type === "touchend" && q.kind === "swipe" && Math.abs(q.dx) > 45) steps.current(q.dx < 0 ? 1 : -1);
    };
    const tap = (e: MouseEvent) => {
      if (Date.now() - pinched < 350 || (e.target as Element).closest("a, button")) return;
      if (now.current.dismiss()) return;
      const r = el.getBoundingClientRect(), part = (e.clientX - r.left) / r.width;
      if (part < 0.3) return steps.current(-1);
      if (part > 0.7) return steps.current(1);
      if (!now.current.custom) return now.current.onMiddle();
      // Amb la lletra ampliada, dos tocs seguits al mig la tornen a la mida de sempre.
      if (tapping) { window.clearTimeout(tapping); tapping = 0; now.current.onSize?.(0); return; }
      tapping = window.setTimeout(() => { tapping = 0; now.current.onMiddle(); }, 250);
    };
    const wheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !now.current.onSize) { loose(); bare(); return; }
      e.preventDefault();
      now.current.onSize(Math.max(TEXT_SIZES[0], Math.min(TEXT_SIZES[1], (now.current.size || 18) - Math.sign(e.deltaY))));
    };
    const scroll = () => {
      if (going.current !== null) { if (Math.abs(el.scrollTop - going.current) < 1.5) land(); return; }
      if (performance.now() < still.current) return;
      settle();
    };
    el.addEventListener("touchstart", start, { passive: true }); el.addEventListener("touchmove", move, { passive: false });
    el.addEventListener("touchend", finish); el.addEventListener("touchcancel", finish);
    el.addEventListener("click", tap); el.addEventListener("wheel", wheel, { passive: false }); el.addEventListener("scroll", scroll, { passive: true });
    return () => {
      window.clearTimeout(tapping); window.clearTimeout(landing.current);
      el.removeEventListener("touchstart", start); el.removeEventListener("touchmove", move); el.removeEventListener("touchend", finish); el.removeEventListener("touchcancel", finish);
      el.removeEventListener("click", tap); el.removeEventListener("wheel", wheel); el.removeEventListener("scroll", scroll);
    };
  }, [bare, land, settle]);

  return (
    <>
      <div ref={scroller} className="sv-scroll sv-text" tabIndex={-1} style={{ touchAction: "pan-y" }}>
        <div ref={sheet} className="sv-text-in" style={size ? { fontSize: size } : undefined}>{children}</div>
      </div>
      {covers.top > 0 && <i className="sv-shade" style={{ top: 0, height: covers.top }} />}
      {covers.bottom > 0 && <i className="sv-shade" style={{ bottom: 0, height: covers.bottom }} />}
    </>
  );
}
