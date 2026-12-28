"use client";

// El visor de partitures: la música sola a la pantalla. Tocar a la dreta avança, a
// l'esquerra torna enrere i al mig ensenya o amaga els controls; amb dos dits s'amplia.
// On va cada pàgina i què toca després ho diu score-layout.ts; aquí hi ha els gestos,
// el dibuix i el scroll que baixa sol.

import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { useAuth } from "@clerk/nextjs";
import Icon from "@/components/Icon";
import { drawnPage, drawPage, openedScore, openScore, pixelsFor, type ScoreDoc, type ScoreFile } from "@/lib/score-docs";
import {
  canChoose, coversAt, enter, isEnd, lookOf, MAX_ZOOM, readingAt, readingTop, readOn, readShare, resettle, stackUp, START, step, swipe, zoomAt, zoomStep,
  type Box, type Cover, type Score, type Screen, type Spot,
} from "@/lib/score-layout";

export type ScoreViewerHandle = { step: (dir: 1 | -1) => void; toggleScroll: () => void; speed: (by: 1 | -1) => void };

// Ritmes del scroll, en píxels per segon.
const SPEEDS = [1.5, 3, 5, 8, 12, 17, 23, 30, 38, 48, 58, 70];
const PREFS = "escenari.visor";
type Prefs = { format: 0 | 1 | 2; speed: number; seen: boolean };
function readPrefs(): Prefs {
  try { return { format: 0, speed: 3, seen: false, ...JSON.parse(localStorage.getItem(PREFS) || "{}") }; } catch { return { format: 0, speed: 3, seen: false }; }
}
function keepPrefs(p: Partial<Prefs>) {
  try { localStorage.setItem(PREFS, JSON.stringify({ ...readPrefs(), ...p })); } catch { /* sense memòria al navegador */ }
}
const isMouse = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches;
const isStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const measure = (el: HTMLElement): Screen => ({ w: el.clientWidth, h: el.clientHeight, phone: (isMouse() ? el.clientWidth : Math.min(el.clientWidth, el.clientHeight)) < 600 });

// Una pàgina. Mentre es torna a dibuixar més gran, s'hi queda el dibuix d'abans estirat.
function Sheet({ doc, box, near, covers }: { doc: ScoreDoc; box: Box; near: boolean; covers: Cover[] }) {
  const ink = useRef<HTMLDivElement>(null), px = pixelsFor(box.w, box.h);
  useLayoutEffect(() => {
    const el = ink.current!;
    if (!near) { el.replaceChildren(); return; }
    const have = drawnPage(doc, box.p, px);
    if (have) { if (el.firstChild !== have) el.replaceChildren(have); return; }
    let on = true;
    const t = window.setTimeout(() => {
      drawPage(doc, box.p, px).then((c) => { if (on) el.replaceChildren(c); }).catch((e) => { if (on) console.error("No s'ha pogut dibuixar la pàgina", e); });
    }, el.firstChild ? 160 : 0);
    return () => { on = false; window.clearTimeout(t); };
  }, [doc, box.p, px, near]);
  return (
    <div className="sv-page" data-page={box.p + 1} style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
      <div ref={ink} className="sv-ink" />
      {covers.map((c) => <i key={c.top} className="sv-cover" style={{ top: c.top, height: c.height }} />)}
    </div>
  );
}

type View = { doc: ScoreDoc | null; score: Score; at: Spot; moving: boolean };
const EMPTY: Score = { pages: [], screen: { w: 0, h: 0, phone: false }, format: 0 };

export default function ScoreViewer({ file, song, from, ahead, dark, bars, onBars, onEdge, next, head, foot, ref }: {
  file: ScoreFile;
  // La cançó que es veu: en canviar, es torna a començar (o s'hi entra pel final, si `from` és -1).
  song: number; from: 1 | -1;
  // Les que venen, perquè ja estiguin a punt.
  ahead: ScoreFile[];
  dark: boolean;
  bars: boolean; onBars: (on: boolean) => void;
  onEdge: (dir: 1 | -1) => boolean;
  next: string;
  head: ReactNode; foot?: ReactNode;
  ref?: Ref<ScoreViewerHandle>;
}) {
  const { getToken } = useAuth();
  const scroller = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), progress = useRef<HTMLElement>(null);
  const [view, setView] = useState<View>({ doc: null, score: EMPTY, at: START, moving: false });
  const [error, setError] = useState(false), [tries, setTries] = useState(0);
  const [auto, setAuto] = useState(false), [speed, setSpeed] = useState(3);
  const [end, setEnd] = useState(false);
  const [say, setSay] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const [mouse, setMouse] = useState(false);
  // El que hi ha ara mateix, sense esperar que es torni a pintar: els gestos i el scroll en depenen.
  const now = useRef(view), place = useRef(false), entry = useRef<"" | "next" | "prev" | "down" | "up">("");
  const zooms = useRef<Record<number, number>>({}), shown = useRef<{ song: number; view: View | null }>({ song: -1, view: null });
  const arriving = useRef(0), saying = useRef(0), raf = useRef(0), running = useRef(false), read = useRef(0), pace = useRef(3), top = useRef(0), firm = useRef(0);
  const props = useRef({ bars, onBars, onEdge, from, song });
  props.current = { bars, onBars, onEdge, from, song };

  const tell = useCallback((text: string) => {
    window.clearTimeout(saying.current); setSay(text);
    saying.current = window.setTimeout(() => setSay(null), 1500);
  }, []);
  const put = useCallback((v: Partial<View>) => { now.current = { ...now.current, ...v }; setView(now.current); }, []);
  // Es posa de cop en un altre lloc; `how`, per on entra.
  const show = useCallback((at: Spot, how: typeof entry.current = "", more: Partial<View> = {}) => {
    window.clearTimeout(arriving.current);
    place.current = true; entry.current = how; top.current = at.y;
    put({ at, moving: false, ...more });
    setEnd(isEnd(more.score || now.current.score, at));
  }, [put]);

  useLayoutEffect(() => {
    if (!place.current) return;
    place.current = false;
    const sc = scroller.current!, el = sheet.current!, how = entry.current;
    entry.current = ""; el.style.transform = "";
    sc.scrollTo({ top: view.at.y, left: view.at.x, behavior: "instant" });
    if (how && !isStill()) {
      const away = { next: "translateX(34px)", prev: "translateX(-34px)", down: "translateY(40px)", up: "translateY(-40px)" }[how];
      el.animate([{ transform: away, opacity: 0.2 }, { transform: "none", opacity: 1 }], { duration: 170, easing: "ease-out" });
    }
  }, [view]);

  // ---- El scroll que baixa sol. No canvia mai el format i, en parar, tot es queda on és ----
  const stopAuto = useCallback(() => {
    if (!running.current) return;
    running.current = false; cancelAnimationFrame(raf.current); setAuto(false);
    const { score, at } = now.current;
    setEnd(isEnd(score, at));
  }, []);
  function startAuto() {
    const { score, moving } = now.current, sc = scroller.current!;
    let { at } = now.current;
    if (!score.pages.length) return;
    if (moving) { window.clearTimeout(arriving.current); at = { ...at, y: sc.scrollTop, x: sc.scrollLeft }; }
    const two = lookOf(score, at).kind === "two";
    if (isEnd(score, at)) return tell(sc.scrollHeight <= sc.clientHeight + 4 ? "Ja es veu sencera" : "Ja ets al final");
    at = two ? { ...at, clean: false } : stackUp(score, at);
    show(at);
    const g = lookOf(score, at).boxes.find((b) => b.p === at.reading);
    // Si s'havia parat aquí mateix, continua d'on era; si no, del que es veu ara.
    if (two && g && g.h > score.screen.h + 2 && Math.abs(readingTop(score, at, read.current) - at.y) > 3) read.current = at.y - g.y + score.screen.h * 0.4;
    running.current = true; setAuto(true); setEnd(false);
    let before = performance.now(), pos = at.y;
    const frame = (t: number) => {
      if (!running.current) return;
      const add = (SPEEDS[pace.current] * Math.min(100, t - before)) / 1000, { score: s, at: a } = now.current, k = lookOf(s, a);
      before = t;
      if (k.kind === "two") {
        // Es llegeix l'esquerra, després la dreta, i llavors passa sola.
        const b = k.boxes.find((q) => q.p === a.reading) || k.boxes[0], big = b.h > s.screen.h + 2;
        if (big && !place.current && Math.abs(sc.scrollTop - pos) > 3) read.current = sc.scrollTop - b.y + s.screen.h * 0.4; // l'han mogut amb el dit
        read.current += add;
        if (read.current >= b.h) {
          const to = readOn(s, a);
          if (!to) return stopAuto();
          read.current = 0; show({ ...to, clean: false }, to.turn === a.turn ? "" : "next"); pos = to.y;
        } else if (big) { pos = readingTop(s, a, read.current); sc.scrollTop = pos; }
        if (progress.current) progress.current.style.width = `${(readShare(s, now.current.at, read.current) * 100).toFixed(2)}%`;
      } else if (!place.current) {
        if (Math.abs(sc.scrollTop - pos) > 3) pos = sc.scrollTop;
        pos += add; sc.scrollTop = pos;
        if (pos >= k.height - s.screen.h - 1) return stopAuto();
      }
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  }
  const speedText = (n: number) => {
    const { score, at } = now.current, k = lookOf(score, at), alone = running.current && k.kind === "two" && k.boxes.every((b) => b.h <= score.screen.h + 2);
    return `${alone ? "Passarà de pàgina sola" : running.current ? "Scroll" : "Scroll aturat"}: velocitat ${n + 1} de ${SPEEDS.length}`;
  };
  function toggleAuto(loud: boolean) {
    if (running.current) { stopAuto(); if (loud) tell("Scroll aturat"); return; }
    startAuto();
    if (running.current && loud) tell(speedText(pace.current));
  }
  function changeSpeed(by: 1 | -1, loud: boolean) {
    const n = Math.max(0, Math.min(SPEEDS.length - 1, pace.current + by));
    pace.current = n; setSpeed(n); keepPrefs({ speed: n });
    if (loud) tell(speedText(n));
  }

  // ---- Avançar i tornar enrere ----
  function edge(dir: 1 | -1, vertical = false) {
    entry.current = dir > 0 ? (vertical ? "down" : "next") : vertical ? "up" : "prev";
    if (props.current.onEdge(dir)) return;
    entry.current = "";
    tell(dir > 0 ? "És l'última cançó" : "És la primera cançó");
  }
  function follow(to: Spot | null, dir: 1 | -1, vertical = false) {
    const { at, score, doc } = now.current;
    if (!doc || !to) return edge(dir, vertical);
    read.current = 0;
    if (to.turn !== at.turn || to.stacked !== at.stacked) return show(running.current ? { ...to, clean: false } : to, vertical || to.stacked !== at.stacked ? (dir > 0 ? "down" : "up") : dir > 0 ? "next" : "prev");
    const sc = scroller.current!;
    if (running.current) return show({ ...to, clean: false });
    if (isStill()) return show(to);
    window.clearTimeout(arriving.current);
    put({ at: to, moving: true });
    setEnd(isEnd(score, to));
    arriving.current = window.setTimeout(arrive, 1200); // si l'animació es queda a mitges
    sc.scrollTo({ top: to.y, left: to.x, behavior: "smooth" });
    if (there()) arrive();
  }
  const there = () => { const sc = scroller.current!, { at } = now.current; return Math.abs(sc.scrollTop - at.y) < 1.5 && Math.abs(sc.scrollLeft - at.x) < 1.5; };
  function arrive() {
    window.clearTimeout(arriving.current);
    if (!now.current.moving || !scroller.current) return;
    if (there()) { top.current = now.current.at.y; put({ moving: false }); return; }
    // L'animació s'ha quedat a mitges (la pestanya no es veia): s'hi posa de cop, i si després
    // el navegador la vol acabar, s'hi torna.
    firm.current = performance.now() + 300;
    show(now.current.at);
  }
  const go = (dir: 1 | -1) => follow(now.current.doc ? step(now.current.score, now.current.at, dir) : null, dir);

  // Moguda amb el dit o la roda: es veu tot, i se sap quina pàgina es llegeix.
  function scrolled() {
    const v = now.current, sc = scroller.current!;
    if (place.current || !v.doc) return;
    if (v.moving) { if (there()) arrive(); return; }
    if (performance.now() < firm.current) { if (!there()) sc.scrollTo({ top: v.at.y, left: v.at.x, behavior: "instant" }); return; }
    const at = { ...v.at, x: sc.scrollLeft, y: sc.scrollTop };
    if (at.clean && Math.abs(at.y - top.current) > 3) at.clean = false;
    at.reading = readingAt(v.score, at, !running.current);
    const changed = at.clean !== v.at.clean || at.reading !== v.at.reading;
    if (changed) put({ at }); else now.current = { ...v, at };
    if (!running.current) setEnd(isEnd(v.score, at));
  }
  function letGo() {
    firm.current = 0;
    if (!now.current.moving) return;
    window.clearTimeout(arriving.current);
    const sc = scroller.current!;
    sc.scrollTo({ top: sc.scrollTop, left: sc.scrollLeft, behavior: "instant" });
    put({ moving: false, at: { ...now.current.at, clean: false, x: sc.scrollLeft, y: sc.scrollTop } });
  }

  useImperativeHandle(ref, () => ({ step: go, toggleScroll: () => toggleAuto(true), speed: (by) => changeSpeed(by, true) }));

  // ---- Obrir la partitura ----
  useEffect(() => {
    const p = readPrefs();
    pace.current = p.speed; setSpeed(p.speed); setHint(!p.seen); setMouse(isMouse());
    now.current = { ...now.current, score: { ...now.current.score, format: p.format } };
    return () => { running.current = false; cancelAnimationFrame(raf.current); window.clearTimeout(arriving.current); window.clearTimeout(saying.current); };
  }, []);

  const { url, photo } = file;
  useLayoutEffect(() => {
    let on = true;
    if (now.current.doc) shown.current = { ...shown.current, view: now.current };
    const old = shown.current.song === song ? shown.current.view : null;
    if (!old) stopAuto();
    setError(false);
    const open = (doc: ScoreDoc) => {
      const score: Score = { ...now.current.score, pages: doc.pages, screen: measure(scroller.current!) };
      // Una altra veu de la mateixa cançó es queda al mateix lloc.
      const at = old ? resettle(old.score, old.at, score) : enter(score, zooms.current[song] || 1, props.current.from);
      if (!old) read.current = 0;
      show(running.current ? { ...at, clean: false } : at, old ? "" : entry.current, { doc, score });
      shown.current = { song, view: now.current };
    };
    const ready = openedScore(url);
    if (ready) open(ready);
    else {
      // Mai la partitura d'abans amb el nom d'ara: fins que arriba, el full en blanc.
      window.clearTimeout(arriving.current);
      put({ doc: null, moving: false });
      openScore({ url, photo }, getToken).then((d) => { if (on) open(d); }).catch((e) => {
        if (!on) return;
        console.error("No s'ha pogut obrir la partitura", e);
        setError(true);
      });
    }
    return () => { on = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, photo, song, tries]);

  // Han arribat els pentagrames de més pàgines.
  const { doc } = view;
  useEffect(() => {
    if (!doc) return;
    const more = () => { const v = now.current; if (v.doc === doc) put({ score: { ...v.score, pages: doc.pages } }); };
    doc.listeners.add(more); more();
    return () => { doc.listeners.delete(more); };
  }, [doc, put]);

  // Les cançons del costat ja estan a punt quan s'hi arriba, amb la primera pàgina dibuixada.
  const waiting = ahead.map((f) => f.url).join();
  useEffect(() => {
    if (!doc) return;
    let on = true;
    const t = window.setTimeout(async () => {
      const { at, score } = now.current;
      for (const p of [at.turn + 1, at.turn + 2, at.turn + 3]) {
        const b = lookOf(score, { ...at, turn: p }).boxes.find((q) => q.p === p);
        if (on && b && p < score.pages.length) await drawPage(doc, p, pixelsFor(b.w, b.h)).catch(() => null);
      }
      for (const f of ahead) {
        if (!on) return;
        const d = await openScore(f, getToken).catch(() => null);
        if (!d || !on) continue;
        const b = lookOf({ ...score, pages: d.pages }, START).boxes[0];
        await drawPage(d, b.p, pixelsFor(b.w, b.h)).catch(() => null);
      }
    }, 350);
    return () => { on = false; window.clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, view.at.turn, waiting]);

  // En girar l'aparell o canviar la finestra, es queda al mateix pentagrama.
  useEffect(() => {
    const el = scroller.current!;
    const ro = new ResizeObserver(() => {
      const v = now.current, screen = measure(el);
      setMouse(isMouse());
      if (screen.w === v.score.screen.w && screen.h === v.score.screen.h && screen.phone === v.score.screen.phone) return;
      const score = { ...v.score, screen };
      if (!v.doc) { put({ score }); return; }
      show(v.score.screen.w ? resettle(v.score, v.at, score) : enter(score, v.at.zoom), "", { score });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [put, show]);

  // ---- Mida i format ----
  function setZoom(at: Spot) {
    zooms.current[props.current.song] = at.zoom; read.current = 0;
    show(running.current ? { ...at, clean: false } : at);
  }
  const zoomBy = (k: number) => { const { score, at } = now.current; setZoom(zoomStep(score, at, k ? Math.min(MAX_ZOOM, at.zoom * k) : 1)); };
  function setFormat(format: 1 | 2) {
    const v = now.current, score = { ...v.score, format };
    keepPrefs({ format }); zooms.current[props.current.song] = 1; read.current = 0;
    show(resettle(v.score, { ...v.at, stacked: false }, score, 1), "", { score });
  }

  // ---- Gestos: ampliar amb dos dits, moure's amb un, tocar els costats i lliscar ----
  const acts = useRef({ go, follow, letGo, setZoom, zoomBy, scrolled });
  acts.current = { go, follow, letGo, setZoom, zoomBy, scrolled };
  useEffect(() => {
    const sc = scroller.current!, el = sheet.current!;
    type Gesture = { kind: "" | "pinch" | "swipe" | "move"; x: number; y: number; dx: number; dy: number; d: number; k: number; tx: number; ty: number; free: boolean; atTop: boolean; atEnd: boolean };
    let g: Gesture | null = null, pinched = 0, tapping = 0;
    const mid = (t: TouchList) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2], gap = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const inside = (x: number, y: number) => { const r = sc.getBoundingClientRect(); return [x - r.left, y - r.top]; };
    const pageAtATime = () => { const { score, at } = now.current, k = lookOf(score, at); return score.screen.phone && at.zoom === 1 && k.kind !== "two" && (k.kind === "one" || k.boxes.every((b) => b.h <= score.screen.h + 2)); };
    const start = (e: TouchEvent) => {
      const t = e.touches;
      if (!now.current.doc) return;
      if (t.length === 2) {
        const [x, y] = mid(t), r = el.getBoundingClientRect();
        acts.current.letGo();
        g = { kind: "pinch", x, y, dx: 0, dy: 0, d: gap(t), k: 1, tx: x, ty: y, free: false, atTop: false, atEnd: false };
        el.style.transform = ""; el.style.transformOrigin = `${x - r.left}px ${y - r.top}px`;
      } else if (t.length === 1) g = { kind: "", x: t[0].clientX, y: t[0].clientY, dx: 0, dy: 0, d: 0, k: 1, tx: 0, ty: 0, free: sc.scrollWidth <= sc.clientWidth + 2, atTop: sc.scrollTop <= 2, atEnd: sc.scrollTop >= sc.scrollHeight - sc.clientHeight - 2 };
    };
    const move = (e: TouchEvent) => {
      const t = e.touches;
      if (!g) return;
      if (g.kind === "pinch") {
        if (t.length < 2) return;
        if (e.cancelable) e.preventDefault();
        const z = now.current.at.zoom;
        [g.tx, g.ty] = mid(t); g.k = Math.max(0.85 / z, Math.min(MAX_ZOOM / z, gap(t) / g.d));
        el.style.transform = `translate(${g.tx - g.x}px, ${g.ty - g.y}px) scale(${g.k})`;
        return;
      }
      const dx = t[0].clientX - g.x, dy = t[0].clientY - g.y;
      if (!g.kind && Math.hypot(dx, dy) > 9) {
        g.kind = g.free && Math.abs(dx) > Math.abs(dy) * 1.4 ? "swipe" : "move";
        if (g.kind === "move") acts.current.letGo();
      }
      g.dy = dy;
      if (g.kind === "move" && sc.scrollHeight <= sc.clientHeight + 2 && pageAtATime()) el.style.transform = `translateY(${dy * 0.5}px)`;
      if (g.kind === "swipe") { if (e.cancelable) e.preventDefault(); g.dx = dx; el.style.transform = `translateX(${dx * 0.7}px)`; }
    };
    const finish = (e: TouchEvent) => {
      const q = g;
      if (!q) return;
      const { score, at } = now.current;
      if (q.kind === "pinch") {
        if (e.touches.length > 1) return;
        g = null; pinched = Date.now();
        const [x, y] = inside(q.x, q.y), [tx, ty] = inside(q.tx, q.ty);
        acts.current.setZoom(zoomAt(score, { ...at, x: sc.scrollLeft, y: sc.scrollTop }, at.zoom * q.k, x, y, tx, ty));
        return;
      }
      g = null;
      if (!q.kind) return;
      el.style.transform = "";
      if (e.type !== "touchend") return;
      if (q.kind === "swipe" && Math.abs(q.dx) > 45) { const d = q.dx < 0 ? 1 : -1; return acts.current.follow(now.current.doc ? swipe(score, at, d) : null, d); }
      // Al mòbil, si ja s'és al capdavall de la pàgina, continuar baixant porta a la següent.
      if (q.kind === "move" && Math.abs(q.dy) > 60 && (q.dy < 0 ? q.atEnd : q.atTop) && pageAtATime()) { const d = q.dy < 0 ? 1 : -1; acts.current.follow(swipe(score, at, d, true), d, true); }
    };
    const tap = (e: MouseEvent) => {
      if (Date.now() - pinched < 350) return;
      const [x, y] = inside(e.clientX, e.clientY), part = x / sc.clientWidth, { score, at } = now.current;
      const act = () => { if (part < 0.3) acts.current.go(-1); else if (part > 0.7) acts.current.go(1); else props.current.onBars(!props.current.bars); };
      if (at.zoom === 1) return act();
      // Ampliada, dos tocs seguits tornen a la mida justa.
      if (tapping) { window.clearTimeout(tapping); tapping = 0; return acts.current.setZoom(zoomAt(score, { ...at, x: sc.scrollLeft, y: sc.scrollTop }, 1, x, y)); }
      tapping = window.setTimeout(() => { tapping = 0; act(); }, 250);
    };
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return acts.current.letGo();
      e.preventDefault();
      const [x, y] = inside(e.clientX, e.clientY), { score, at, doc: d } = now.current;
      if (d) acts.current.setZoom(zoomAt(score, at, at.zoom * Math.exp(-e.deltaY * 0.008), x, y));
    };
    const scroll = () => acts.current.scrolled();
    sc.addEventListener("touchstart", start, { passive: true }); sc.addEventListener("touchmove", move, { passive: false });
    sc.addEventListener("touchend", finish); sc.addEventListener("touchcancel", finish);
    sc.addEventListener("click", tap); sc.addEventListener("wheel", wheel, { passive: false }); sc.addEventListener("scroll", scroll, { passive: true });
    return () => {
      window.clearTimeout(tapping);
      sc.removeEventListener("touchstart", start); sc.removeEventListener("touchmove", move); sc.removeEventListener("touchend", finish); sc.removeEventListener("touchcancel", finish);
      sc.removeEventListener("click", tap); sc.removeEventListener("wheel", wheel); sc.removeEventListener("scroll", scroll);
    };
  }, []);

  const { score, at } = view, look = lookOf(score, at), covers = doc && !auto && !view.moving ? coversAt(score, at) : [];
  const wide = look.width > score.screen.w + 2, high = look.height > score.screen.h + 2;
  const count = score.pages.length, two = look.kind === "two", pages = two ? look.boxes.map((b) => b.p + 1).join("-") : at.reading + 1;
  const said = say || (end && doc ? next : ""), lastSaid = useRef("");
  if (said) lastSaid.current = said; // el text no canvia mentre s'esvaeix
  const near = (b: Box) => Math.abs(b.p - at.reading) <= (b.h < score.screen.h * 0.7 ? 2 : 1);

  return (
    <div className={"sv" + (dark ? " dark" : "") + (bars ? " with-bars" : "")}>
      {/* El navegador només mou allò que no hi cap; la resta de moviments són per passar pàgina. */}
      <div ref={scroller} className="sv-scroll" tabIndex={-1} style={{ touchAction: wide ? "pan-x pan-y" : high ? "pan-y" : "none" }}>
        <div ref={sheet} className="sv-sheet" style={doc ? { width: look.width, height: look.height } : undefined}>
          {doc && look.boxes.map((b) => <Sheet key={doc.url + b.p} doc={doc} box={b} near={near(b)} covers={covers.filter((c) => c.p === b.p)} />)}
        </div>
      </div>
      {!doc && !error && <div className="sv-wait" role="status" aria-label="Carregant la partitura"><i /></div>}
      {error && (
        <div className="sv-error" role="alert">
          <p>No s&apos;ha pogut carregar la partitura</p>
          <button type="button" className="sv-again" onClick={() => setTries((n) => n + 1)}><Icon name="refresh" />Torna-ho a provar</button>
        </div>
      )}
      <i ref={progress} className={"sv-progress" + (auto && two ? " on" : "")} />
      {count > 1 && <span className="sv-count">Pàgina {pages} de {count}</span>}
      <div className={"sv-pill" + (said ? " on" : "")} aria-live="polite">{lastSaid.current}</div>

      <div className="sv-top" inert={!bars}>{head}</div>
      <div className="sv-bottom" inert={!bars}>
        <div className="sv-tools">
          <div className={"sv-speed" + (auto ? " on" : "")}>
            {auto && <button type="button" title="Més lent" aria-label="Scroll més lent" disabled={speed === 0} onClick={() => changeSpeed(-1, false)}><Icon name="minus" /></button>}
            <button type="button" className="sv-tool" aria-pressed={auto} disabled={!doc} title="Espai: comença o atura. Amunt i avall: velocitat" onClick={() => toggleAuto(false)}>
              <Icon name="autoscroll" /><span>{auto ? `Velocitat ${speed + 1}` : "Scroll"}</span>
            </button>
            {auto && <button type="button" title="Més ràpid" aria-label="Scroll més ràpid" disabled={speed === SPEEDS.length - 1} onClick={() => changeSpeed(1, false)}><Icon name="plus" /></button>}
          </div>
          {doc && !auto && canChoose(score) && (
            <button type="button" className="sv-tool" onClick={() => setFormat(two ? 1 : 2)}>
              <Icon name={two ? "one-page" : "two-pages"} /><span>{two ? "Una pàgina" : "Dues pàgines"}</span>
            </button>
          )}
          {mouse && (
            <div className="sv-zoom">
              <button type="button" title="Redueix" aria-label="Redueix" disabled={!doc || at.zoom <= 1} onClick={() => zoomBy(0.8)}><Icon name="minus" /></button>
              <button type="button" className="sv-zoom-now" title="Mida justa" aria-label={`Ampliació ${Math.round(at.zoom * 100)}%. Torna a la mida justa`} onClick={() => zoomBy(0)}>{Math.round(at.zoom * 100)}%</button>
              <button type="button" title="Amplia" aria-label="Amplia" disabled={!doc || at.zoom >= MAX_ZOOM} onClick={() => zoomBy(1.25)}><Icon name="plus" /></button>
            </div>
          )}
        </div>
        {foot}
      </div>

      {hint && doc && (
        <button type="button" className="sv-hint" aria-label="D'acord. Tocant a l'esquerra es torna enrere, al mig surten els controls i a la dreta s'avança" onClick={() => { setHint(false); keepPrefs({ seen: true }); onBars(true); }}>
          <span><Icon name="prev" size={34} /><b>Enrere</b></span><span><Icon name="tap" size={34} /><b>Controls</b></span><span><Icon name="next" size={34} /><b>Avança</b></span>
        </button>
      )}
    </div>
  );
}
