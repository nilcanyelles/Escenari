"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { headHeight, lastTail } from "@/components/GroupCover";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { coverFocus, coverMotion, coverRoom, framing, type Framing } from "@/lib/cover";

// La portada a «Dades del grup»: la mateixa peça que l'Inici (GroupCover), quieta i amb el
// mateix retall que hi queda. Enquadrant («frame») s'arrossega per triar què se'n veu, i la foto
// continua per sota fins on arriba a l'Inici, amb l'ombra de la primera fitxa. «onCan» diu si hi ha res per enquadrar.
const CARD = 250; // si encara no s'ha vist l'Inici, el que deu fer la primera fitxa

export default function GroupCoverEdit({ src, pos, frame, onPos, onCan, children }: {
  src: string; pos: string; frame: boolean; onPos: (pos: string) => void; onCan: (can: boolean) => void;
  children: ReactNode; // el logo, el nom i les etiquetes, que hi van a sobre
}) {
  const hero = useRef<HTMLDivElement>(null), cover = useRef<HTMLDivElement>(null);
  const [nat, setNat] = useState<{ src: string; ratio: number } | null>(null), [size, setSize] = useState<{ width: number; closed: number; room: number; name: number } | null>(null);
  const [pulling, setPulling] = useState(false), pull = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const ratio = nat?.src === src ? nat.ratio : 0;

  useEffect(() => {
    const im = new Image();
    im.onload = () => { if (im.naturalWidth) setNat({ src, ratio: im.naturalHeight / im.naturalWidth }); };
    im.src = src;
    return () => { im.onload = null; };
  }, [src]);
  useIsomorphicLayoutEffect(() => {
    const box = cover.current!, top = hero.current!, next = top.nextElementSibling;
    let key = "";
    const measure = () => {
      const width = box.clientWidth, foot = box.getBoundingClientRect().bottom, name = Math.round(top.getBoundingClientRect().bottom - foot);
      // La barra d'adreces del mòbil canvia l'alçada a mig lliscar: no compta.
      const now = [width, name, window.matchMedia("(hover: hover)").matches ? window.innerHeight : 0].join();
      if (!width || now === key) return;
      key = now;
      setSize({ width, name, closed: parseFloat(getComputedStyle(box).getPropertyValue("--shut")) || box.clientHeight,
        room: coverRoom({ screen: window.innerHeight, head: headHeight(), name, card: next ? next.getBoundingClientRect().top - foot : undefined }) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box); ro.observe(top);
    window.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); };
  }, []);

  const m = ratio && size ? coverMotion({ ...size, ratio, focus: coverFocus(pos) }) : null;
  const can: Framing | null = ratio && size ? framing({ ...size, ratio, open: m?.open || 0 }) : null;
  const some = !!can, tell = useRef(onCan);
  tell.current = onCan;
  useEffect(() => tell.current(some), [some]);

  const [x0, y0] = pos.split(" ").map((v) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : 50));
  function move(e: React.PointerEvent) {
    const d = pull.current;
    if (!d || !can) return;
    const by = ((can.axis === "y" ? e.clientY - d.y : e.clientX - d.x) / can.spare) * 100, at = Math.min(can.max, Math.max(can.min, (can.axis === "y" ? d.py : d.px) - by));
    onPos(can.axis === "y" ? `${d.px}% ${at.toFixed(1)}%` : `${at.toFixed(1)}% ${d.py}%`);
  }
  const drop = () => { pull.current = null; setPulling(false); };
  const on = frame && some, shut = m ? m.steps[m.steps.length - 1].y - m.open : 0; // l'últim pas és amb la pàgina baixada el tros que s'obre
  const own = (size?.name || 0) + (size?.closed || 0) * 0.14, home = size && lastTail.width === size.width ? lastTail.px : own + CARD;
  const tail = Math.round(Math.min(on ? Math.max(own, home) : own, m?.tall || size?.closed || 0));
  return (
    <header ref={hero} className={"gr-hero gr-photo-on gd-hero" + (on ? " framing" : "") + (pulling ? " pulling" : "")}>
      <div ref={cover} className="gr-cover" style={{ "--tail": tail + "px" } as CSSProperties}
        onPointerDown={on ? (e) => { pull.current = { x: e.clientX, y: e.clientY, px: x0, py: can!.axis === "y" ? Math.min(can!.max, Math.max(can!.min, y0)) : y0 }; setPulling(true); e.currentTarget.setPointerCapture(e.pointerId); } : undefined}
        onPointerMove={on ? move : undefined} onPointerUp={drop} onPointerCancel={drop}>
        <div className="gr-view"><div className="gr-photo" style={{ backgroundImage: `url(${src})`, backgroundPosition: pos, ...(m ? { height: m.tall, transform: `translateY(${shut}px)` } : {}) }} /></div>
      </div>
      {children}
      {on && <i className="gd-ghost" aria-hidden="true" style={{ height: Math.max(0, home - own) }} />}
    </header>
  );
}
