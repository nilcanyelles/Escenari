"use client";

import { Children, isValidElement, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import { isTyped, useTypeAhead } from "@/lib/use-type-ahead";

type OptionProps = { value?: string; children?: ReactNode; disabled?: boolean; style?: CSSProperties; className?: string };

// Substitut genèric d'un <select> natiu: mateixa API (value, onChange amb
// e.target.value, fills <option>) perquè es pugui fer servir allà on hi
// havia un <select> sense haver de tocar la lògica que ja hi havia — però
// el menú sempre surt just a sota de la casella, amb la seva mateixa
// amplada, en comptes de deixar-ho decidir al navegador (que no es pot
// forçar amb CSS en un <select> natiu).
export default function Dropdown({
  value, onChange, onBlur, className, style, title, disabled, label, reveal, opened, onClose, children,
}: {
  value: string;
  onChange: (e: { target: { value: string } }) => void;
  onBlur?: () => void;
  className?: string;
  style?: CSSProperties;
  title?: string;
  disabled?: boolean;
  label?: ReactNode; // el text del botó, si no és el de l'opció triada
  reveal?: boolean; // en obrir-lo, la pantalla baixa fins que es veu tot el menú
  opened?: boolean; // sense botó propi: el menú l'obre i el tanca qui el fa servir
  onClose?: () => void;
  children: ReactNode;
}) {
  const [own, setOwn] = useState(false), bare = opened !== undefined, open = opened ?? own;
  const close = useRef(onClose);
  close.current = onClose;
  const setOpen = (to: boolean) => { if (!bare) setOwn(to); else if (!to) close.current?.(); };
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [marked, setMarked] = useState(-1); // opció assenyalada amb el teclat
  const typeAhead = useTypeAhead();
  useEffect(() => {
    function onDocClick(e: MouseEvent) { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); }
    if (!open) return;
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => { if (bare && open) ref.current?.focus({ preventScroll: true }); }, [bare, open]);

  useEffect(() => {
    if (open && reveal) menuRef.current?.scrollIntoView({ block: "nearest", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  }, [open, reveal]);

  const options = Children.toArray(children).filter(isValidElement) as ReactElement<OptionProps>[];
  function optionValue(o: ReactElement<OptionProps>, i: number): string {
    if (o.props.value !== undefined) return o.props.value;
    if (typeof o.props.children === "string") return o.props.children;
    return String(i);
  }
  const current = options.find((o, i) => optionValue(o, i) === value);

  function pick(v: string) {
    onChange({ target: { value: v } });
    setOpen(false);
    onBlur?.();
  }

  function mark(i: number) {
    setMarked(i);
    menuRef.current?.children[i]?.scrollIntoView({ block: "nearest" });
  }

  // Amb el menú obert, escriure el començament d'una opció la tria si és
  // l'única que hi encaixa; si n'hi ha més, l'assenyala i Retorn la tria.
  function onKeyDown(e: KeyboardEvent) {
    if (!open) return;
    if (e.key === "Escape") { e.stopPropagation(); setOpen(false); return; }
    const usable = options.map((o, i) => i).filter((i) => !options[i].props.disabled);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const at = usable.indexOf(marked >= 0 ? marked : options.findIndex((o, i) => optionValue(o, i) === value));
      const to = usable[Math.max(0, Math.min(usable.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)))];
      if (to !== undefined) mark(to);
    } else if ((e.key === "Enter" || e.key === " ") && marked >= 0 && options[marked]) {
      e.preventDefault();
      pick(optionValue(options[marked], marked));
    } else if (isTyped(e)) {
      const text = (i: number) => menuRef.current?.children[i]?.textContent || "";
      // Les opcions buides ("Per decidir", "Tots"…) només compten si no hi ha res més.
      const full = usable.filter((i) => optionValue(options[i], i) !== ""), empty = usable.filter((i) => !full.includes(i));
      const order = [...full, ...empty];
      const hit = typeAhead(e.key, full.map(text)) || typeAhead(e.key, order.map(text));
      if (!hit) return;
      e.preventDefault();
      if (hit.only) pick(optionValue(options[order[hit.index]], order[hit.index])); else mark(order[hit.index]);
    }
  }

  return (
    <div ref={ref} className="cd-dropdown" tabIndex={bare ? -1 : undefined} onKeyDown={onKeyDown}>
      {!bare && <button
        type="button" className={(className ? className + " " : "") + "cd-dropdown-trigger"} style={style} title={title}
        disabled={disabled} aria-expanded={open}
        onClick={(e) => {
          if (disabled) return;
          e.currentTarget.focus({ preventScroll: true }); // Safari no posa el focus als botons en clicar-los
          setMarked(-1);
          setOpen(!open);
        }}
      >
        <span>{label ?? (current ? current.props.children : (options[0]?.props.children ?? ""))}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
      </button>}
      {open && (
        <div ref={menuRef} className="cd-dropdown-menu">
          {options.map((o, i) => {
            const v = optionValue(o, i);
            return (
              <button
                key={v + i} type="button" className={"cd-dropdown-item" + (v === value ? " active" : "") + (i === marked ? " marked" : "") + (o.props.className ? " " + o.props.className : "")} aria-current={v === value || undefined}
                disabled={o.props.disabled} style={o.props.style}
                onClick={() => pick(v)}
              >
                {o.props.children}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
