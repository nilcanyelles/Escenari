"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon, { type IconName } from "@/components/Icon";

export type RowMenuItem = { icon: IconName; label: string; danger?: boolean; onClick: () => void };

// Els tres punts d'una fila: un menú petit al costat del botó, sempre dins de la pantalla.
export default function RowMenu({ name, items, className = "me-round" }: { name: string; items: RowMenuItem[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const close = (back = true) => { setOpen(false); if (back) button.current?.focus(); };

  useLayoutEffect(() => {
    const m = menu.current, b = button.current;
    if (!open || !m || !b) return;
    const r = b.getBoundingClientRect(), below = r.bottom + 6 + m.offsetHeight <= window.innerHeight - 8;
    m.style.left = `${Math.max(8, Math.min(window.innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth))}px`;
    m.style.top = `${below ? r.bottom + 6 : Math.max(8, r.top - 6 - m.offsetHeight)}px`;
    m.querySelector("button")?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!menu.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => {
      const list = [...(menu.current?.querySelectorAll("button") || [])], at = list.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(); }
      else if (e.key === "Tab") setOpen(false);
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); list[(at + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus(); }
    };
    const gone = () => setOpen(false);
    document.addEventListener("pointerdown", away, true);
    window.addEventListener("scroll", away, true);
    window.addEventListener("resize", gone);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      window.removeEventListener("scroll", away, true);
      window.removeEventListener("resize", gone);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <>
      <button ref={button} type="button" className={className} aria-haspopup="menu" aria-expanded={open} aria-label={`Més opcions de ${name}`} title="Més opcions" onClick={() => setOpen(!open)}><Icon name="more" size={20} /></button>
      {open && createPortal(
        <div ref={menu} className="me row-menu" role="menu" aria-label={name} onClick={(e) => e.stopPropagation()}>
          {items.map((it) => <button key={it.label} type="button" role="menuitem" className={it.danger ? "danger" : ""} onClick={() => { close(false); it.onClick(); }}><Icon name={it.icon} size={18} />{it.label}</button>)}
        </div>,
        document.body
      )}
    </>
  );
}
