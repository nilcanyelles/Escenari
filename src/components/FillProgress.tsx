"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Quant n'hi ha d'emplenat, amb una barra; en clicar-la, un requadre amb el que
// falta, per apartats (els que ja estan complets no hi surten).
export default function FillProgress({ percent, missing }: { percent: number; missing: { title: string; items: string[] }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const left = missing.filter((g) => g.items.length);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    // Dins de la finestra d'un bolo, Esc només tanca el requadre.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); setOpen(false); } };
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("pointerdown", away); window.removeEventListener("keydown", onKey, true); };
  }, [open]);
  // Sempre dins de la pantalla, sigui on sigui la barra.
  useLayoutEffect(() => {
    const el = tip.current;
    if (!open || !el) return;
    const r = el.getBoundingClientRect(), wide = document.documentElement.clientWidth;
    el.style.transform = `translateX(${Math.max(12 - r.left, Math.min(0, wide - 12 - r.right))}px)`;
  }, [open]);
  return (
    <div className="cd-fill" ref={box}>
      <button type="button" className="cd-fill-btn" aria-expanded={open} aria-label={`${percent}% emplenat. ${open ? "Amaga" : "Mira"} què falta`} onClick={() => setOpen((o) => !o)}>
        <span className="pf-progress-track" aria-hidden="true"><span className="pf-progress-fill" style={{ width: percent + "%" }} /></span>
        <span>{percent}%</span>
      </button>
      {open && (
        <div ref={tip} className="cd-fill-tip" role="dialog" aria-label="Què falta">
          <b>{left.length ? "Falta per emplenar" : "Ja hi és tot"}</b>
          {left.map((g) => <div key={g.title}><h4>{g.title}</h4><p>{g.items.join(", ")}</p></div>)}
          {!left.length && <p>No falta cap dada d&apos;aquest bolo.</p>}
        </div>
      )}
    </div>
  );
}
