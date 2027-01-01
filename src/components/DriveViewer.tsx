"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "@/components/Icon";
import { clock, isClear, megas, type DriveFile } from "@/lib/drive";

// Una foto o un vídeo, gran. Es passa a l'altre amb les fletxes, el teclat o lliscant el dit.
// El vídeo no es comença a baixar fins que es toca.
export default function DriveViewer({ files, at, onMove, onClose, onEdit }: { files: DriveFile[]; at: DriveFile; onMove: (f: DriveFile) => void; onClose: () => void; onEdit: (f: DriveFile) => void }) {
  const i = files.findIndex((f) => f.id === at.id), prev = files[i - 1], next = files[i + 1];
  const box = useRef<HTMLDivElement>(null), from = useRef<{ x: number; y: number } | null>(null);
  const [broken, setBroken] = useState(""); // l'id del que aquest navegador no sap obrir
  const go = useRef({ prev, next, onMove, onClose });
  go.current = { prev, next, onMove, onClose };
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null, scroll = document.body.style.overflow;
    box.current?.focus();
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      const g = go.current;
      if (document.querySelector(".te-scrim.alone:not([data-leaving]), .cf-confirm-overlay:not([data-leaving])")) return; // el que hi ha a sobre va primer
      if (e.key === "Escape") { e.stopImmediatePropagation(); g.onClose(); }
      else if (e.key === "ArrowLeft" && g.prev) g.onMove(g.prev);
      else if (e.key === "ArrowRight" && g.next) g.onMove(g.next);
      else if (e.key === "Tab") { // el focus no surt del visor
        const all = [...box.current!.querySelectorAll<HTMLElement>("button, a, video")], first = all[0], last = all[all.length - 1], on = document.activeElement;
        if (e.shiftKey ? on === first || on === box.current : on === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
      }
    };
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); document.body.style.overflow = scroll; back?.focus({ preventScroll: true }); };
  }, []);
  const swipe = (x: number, y: number) => {
    const a = from.current;
    from.current = null;
    if (!a || Math.abs(x - a.x) < 50 || Math.abs(x - a.x) < Math.abs(y - a.y) * 1.5) return;
    const to = x < a.x ? next : prev;
    if (to) onMove(to);
  };
  return createPortal(
    <div ref={box} className="dv-view" role="dialog" aria-modal="true" aria-label={at.name} tabIndex={-1}>
      <header>
        <button type="button" aria-label="Tanca" title="Tanca" onClick={onClose}><Icon name="x" size={20} /></button>
        <div><b>{at.name}</b><small>{[at.by && `De ${at.by}`, at.seconds && clock(at.seconds), megas(at.size)].filter(Boolean).join(" · ")}</small></div>
        {at.mine && <button type="button" aria-label="Edita" title="Edita" onClick={() => onEdit(at)}><Icon name="edit" size={19} /></button>}
        <a href={at.url.startsWith("/") ? at.url + "?baixa" : at.url} download={at.name} aria-label="Descarrega" title="Descarrega"><Icon name="download" size={20} /></a>
      </header>
      <div className={"dv-big" + (isClear(at.name) ? " clear" : "")} onTouchStart={(e) => { const t = e.touches; from.current = t.length === 1 ? { x: t[0].clientX, y: t[0].clientY } : null; }} onTouchEnd={(e) => swipe(e.changedTouches[0].clientX, e.changedTouches[0].clientY)}>
        {broken === at.id ? <p>Aquest navegador no el pot obrir. Descarrega&apos;l per veure&apos;l.</p>
          : at.kind === "video" ? <video key={at.id} onError={() => setBroken(at.id)} src={at.url} poster={at.thumb} controls playsInline preload="none" /> : <img key={at.id} onError={() => setBroken(at.id)} src={at.url} alt={at.name} />}
        {prev && <button type="button" className="prev" aria-label="Anterior" onClick={() => onMove(prev)}><Icon name="prev" size={22} /></button>}
        {next && <button type="button" className="next" aria-label="Següent" onClick={() => onMove(next)}><Icon name="next" size={22} /></button>}
      </div>
    </div>, document.body);
}
