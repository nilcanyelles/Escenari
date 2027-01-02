"use client";

import { useCallback, useEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useIsomorphicLayoutEffect } from "@/lib/layout-effect";
import { roomFor, underField } from "@/lib/under-field";

// La llista que surt a sota d'un camp mentre s'hi escriu. Va fora del formulari (portal) perquè cap apartat la talli, i
// no hi ha cap capa a sobre de la pantalla: tocar un altre camp hi va directament. Segueix el camp si la pàgina es mou.
export default function SuggestBox({ field, id, label, active = -1, children }: {
  field: RefObject<HTMLInputElement | null>; id?: string; label: string; active?: number; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null), zero = useRef<HTMLElement>(null);
  const look = useCallback(() => {
    const f = field.current, b = box.current, z = zero.current, vv = window.visualViewport;
    if (!f || !b || !z) return null;
    return { f, b, rect: f.getBoundingClientRect(), from: z.getBoundingClientRect(), view: { top: vv?.offsetTop || 0, height: vv?.height || window.innerHeight, wide: document.documentElement.clientWidth } };
  }, [field]);
  const put = useCallback(() => {
    const at = look();
    if (!at) return;
    const p = underField(at.rect, at.from, at.view);
    Object.assign(at.b.style, { left: `${p.left}px`, top: `${p.top}px`, width: `${p.width}px`, maxHeight: `${p.max}px`, transform: p.up ? "translateY(-100%)" : "" });
  }, [look]);
  useIsomorphicLayoutEffect(put);
  useEffect(() => {
    // Si a sota no hi cap (el teclat), la pàgina puja una mica; un sol cop, en sortir.
    const at = look(), up = at ? roomFor(at.rect, at.from, at.view, at.b.scrollHeight) : 0;
    if (at && up > 0) {
      let el: HTMLElement | null = at.f.parentElement;
      while (el && !(el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement;
      (el || window).scrollBy({ top: up, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    const vv = window.visualViewport;
    window.addEventListener("scroll", put, true);
    window.addEventListener("resize", put);
    vv?.addEventListener("resize", put);
    vv?.addEventListener("scroll", put);
    return () => {
      window.removeEventListener("scroll", put, true);
      window.removeEventListener("resize", put);
      vv?.removeEventListener("resize", put);
      vv?.removeEventListener("scroll", put);
    };
  }, [look, put]);
  useEffect(() => { if (active >= 0) box.current?.children[active]?.scrollIntoView({ block: "nearest" }); }, [active]);
  return createPortal(<>
    <i ref={zero} className="sug-zero" aria-hidden="true" />
    {/* Sense el preventDefault, tocar un suggeriment trauria el focus i la llista marxaria abans de triar-lo. */}
    <div ref={box} id={id} className="me sug" role="listbox" aria-label={label} onMouseDown={(e) => e.preventDefault()}>{children}</div>
  </>, document.body);
}
