"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import Icon, { type IconName } from "@/components/Icon";

export type MenuLink = { href: string; label: string; icon: IconName };

// El que encara no té lloc a la nova estructura (agència, calendari, biblioteca,
// suplències…). Provisional: marxa quan tot sigui al menú personal i a les pestanyes.
export default function SideMenu({ links }: { links: MenuLink[] }) {
  const path = usePathname(), [open, setOpen] = useState(false), button = useRef<HTMLButtonElement>(null), first = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    first.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  return (
    <>
      <button ref={button} type="button" className="side-btn" aria-label="Més apartats" title="Més apartats" aria-expanded={open} onClick={() => setOpen(true)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
      </button>
      {open && (
        <div className="side-scrim" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <nav className="side-menu" aria-label="Més apartats">
            <button ref={first} type="button" className="side-close" aria-label="Tanca el menú" onClick={() => setOpen(false)}><Icon name="x" size={17} /></button>
            {links.map((l) => (
              <Link key={l.href} href={l.href} aria-current={path === l.href || path.startsWith(l.href + "/") ? "page" : undefined} onClick={() => setOpen(false)}>
                <Icon name={l.icon} size={18} />{l.label}
              </Link>
            ))}
          </nav>
        </div>
      )}
    </>
  );
}
