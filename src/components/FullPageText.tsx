"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal, flushSync } from "react-dom";
import Icon from "@/components/Icon";
import { useVisibleHeight } from "@/components/useVisibleHeight";

// Un text llarg d'un formulari: s'hi veu sencer i, en tocar-lo, s'obre per escriure-hi a
// tota la pàgina. El que s'hi escriu queda al formulari a l'instant.
export default function FullPageText({ title, placeholder, value, onChange }: { title: string; placeholder: string; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLButtonElement>(null), text = useRef<HTMLTextAreaElement>(null);
  function start() {
    // Tot dins del mateix toc: si no, l'iPhone no obre el teclat.
    flushSync(() => setOpen(true));
    const el = text.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
    el.scrollTop = el.scrollHeight;
  }
  function close() {
    flushSync(() => setOpen(false));
    field.current?.focus({ preventScroll: true });
  }
  return (<>
    <button ref={field} type="button" className={"field-input fpt-field" + (value.trim() ? "" : " empty")} aria-label={`${title}: ${value.trim() || "sense text"}. Edita`} title="Edita a tota la pàgina" onClick={start}>
      <span>{value.trim() ? value : placeholder}</span><Icon name="pencil" size={16} />
    </button>
    {open && createPortal(<Page title={title} placeholder={placeholder} value={value} onChange={onChange} text={text} onClose={close} />, document.body)}
  </>);
}

function Page({ title, placeholder, value, onChange, text, onClose }: { title: string; placeholder: string; value: string; onChange: (v: string) => void; text: RefObject<HTMLTextAreaElement>; onClose: () => void }) {
  const page = useVisibleHeight(), close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    // Esc tanca només això, no el formulari de sota.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.isComposing) { e.preventDefault(); e.stopImmediatePropagation(); close.current(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  return (
    <div ref={page} className="fpt modal-overlay" role="dialog" aria-modal="true" aria-label={title}>
      <header><h2>{title}</h2><button type="button" className="fpt-done" onClick={onClose}><Icon name="check" size={18} />Fet</button></header>
      <textarea ref={text} aria-label={title} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
