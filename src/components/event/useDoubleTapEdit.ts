"use client";

import { useEffect, useRef, type RefObject } from "react";

// Dos tocs seguits al mateix lloc d'un bloc de la pantalla (amb el ratolí, doble clic o el botó
// dret) per editar-lo. Cada bloc que es pot editar porta data-edit amb què s'edita; un de dins
// d'un altre mana. Els botons i els enllaços continuen fent el seu, i tocar-los de pressa no
// edita el que hi ha a sota, tret dels que porten data-through (i els desplegables dels viatges):
// fan el seu a l'acte i, amb dos tocs, el segon ho deixa com estava i s'edita. Amb
// data-through="right", només amb el botó dret. Lliscar, mantenir premut o moure el mapa no compta.

const OWN = "a, button, input, textarea, select, label, [contenteditable], [role='button']";
const NEVER = ".trip-map-box, .cd-dropdown, .modal-overlay, .te-scrim, [data-noedit]";
export const DOUBLE_TAP = "escenari:double-tap";
const BETWEEN = 350, LONG = 500; // ms entre un toc i l'altre; més d'això amb el dit posat és mantenir premut

const zoneOf = (target: EventTarget | null, right = false): HTMLElement | null => {
  const el = target instanceof Element ? target : null, own = el?.closest(OWN);
  if (!el || el.closest(NEVER) || (own && !own.matches(right ? "[data-through]" : "[data-through='']"))) return null;
  return el.closest<HTMLElement>("[data-edit]");
};
// El que es toca i ja fa alguna cosa: un botó de data-through o un desplegable.
const doerOf = (target: EventTarget | null) => (target as Element).closest<HTMLElement>("[data-through], summary");
const picked = () => { const s = window.getSelection(); return !!s && !s.isCollapsed && !!s.toString().trim(); };
const writing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || "");

// Just després d'obrir l'editor, un toc de més no hi ha de prémer res; i si el navegador ha
// triat la paraula que s'ha tocat, es treu.
function shield() {
  const stop = (e: Event) => { e.preventDefault(); e.stopPropagation(); }, kinds = ["click", "mousedown", "pointerdown"] as const;
  const clear = () => { if (!writing() && picked()) window.getSelection()!.removeAllRanges(); };
  kinds.forEach((k) => window.addEventListener(k, stop, true));
  clear();
  window.setTimeout(() => { kinds.forEach((k) => window.removeEventListener(k, stop, true)); clear(); }, 400);
}

type Tap = { zone: HTMLElement; doer: HTMLElement | null; top: number; x: number; y: number; at: number };

/** «edit»: què s'ha tocat dos cops (data-edit). «hint»: s'ha tocat un sol cop un bloc que no fa res més. */
export function useDoubleTapEdit(ref: RefObject<HTMLElement | null>, edit: (what: string) => void, hint: (mouse: boolean) => void) {
  const now = useRef({ edit, hint });
  now.current = { edit, hint };
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let press: { x: number; y: number; at: number; mouse: boolean; again: boolean } | null = null, first: Tap | null = null, last: { x: number; y: number; at: number; own: Element | null } = { x: 0, y: 0, at: -BETWEEN, own: null }, tell = 0;
    const forget = () => { first = null; };
    const fire = (zone: HTMLElement) => {
      forget();
      window.clearTimeout(tell);
      zone.dispatchEvent(new CustomEvent(DOUBLE_TAP, { bubbles: true })); // la guia de l'ajuda hi avança
      shield();
      now.current.edit(zone.dataset.edit!);
    };
    const down = (e: PointerEvent) => {
      if (!e.isPrimary) { press = null; forget(); return; } // dos dits: fer gran la pàgina
      const mouse = e.pointerType === "mouse", at = performance.now();
      const again = !!first && at - first.at < BETWEEN && Math.hypot(e.clientX - first.x, e.clientY - first.y) < (mouse ? 8 : 28);
      press = e.button || e.ctrlKey ? null : { x: e.clientX, y: e.clientY, at, mouse, again };
      if (again) window.clearTimeout(tell); else forget();
    };
    const move = (e: PointerEvent) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > (press.mouse ? 4 : 10)) { press = null; forget(); } };
    const lost = () => { press = null; forget(); };
    // Abans que el clic arribi a ningú: si és el segon, es decideix aquí.
    const click = (e: MouseEvent) => {
      const p = press, was = first, target = e.target as Element;
      press = null;
      if (!p || performance.now() - p.at > LONG) { forget(); return; }
      const echo = p.at - last.at < BETWEEN && Math.hypot(p.x - last.x, p.y - last.y) < 28;
      const before = last.own, own = target.closest(`${OWN}, summary`);
      last = { x: p.x, y: p.y, at: performance.now(), own };
      if (was && p.again) {
        const zone = zoneOf(target), doer = doerOf(target);
        // El primer toc pot haver fet moure la pantalla: el segon ha caigut en una altra cosa.
        const moved = !!was.doer && doer !== was.doer && Math.abs(was.doer.getBoundingClientRect().top - was.top) > 4;
        if (moved || (zone === was.zone && doer === was.doer)) {
          if (moved) { e.preventDefault(); e.stopPropagation(); was.doer!.click(); }
          // El segon toc desfà el que ha fet el primer; després, s'edita. Si no feia res, a l'acte:
          // a l'iPhone, el teclat només surt mentre dura el toc.
          if (was.doer) { forget(); window.setTimeout(() => { if (was.zone.isConnected) fire(was.zone); }, 0); } else fire(was.zone);
          return;
        }
      }
      forget();
      // El segon toc en un botó, quan el primer ja ha fet que a sota hi hagi una altra cosa: no la prem.
      if (echo && before && own !== before) { e.preventDefault(); e.stopPropagation(); }
      if (echo || picked()) return;
      const zone = zoneOf(target), doer = doerOf(target);
      if (!zone) return;
      first = { zone, doer, top: doer?.getBoundingClientRect().top || 0, x: p.x, y: p.y, at: performance.now() };
      if ((doer && !doer.matches("[data-idle]")) || target.closest("[data-nohint]")) return;
      // Com s'edita: quan ja se sap que no n'hi ha cap més.
      window.clearTimeout(tell);
      tell = window.setTimeout(() => now.current.hint(p.mouse), BETWEEN);
    };
    // Amb el ratolí, el doble clic no ha de deixar cap paraula triada; arrossegar en tria com sempre.
    const mouse = (e: MouseEvent) => { if (e.detail > 1 && !e.button && zoneOf(e.target)) e.preventDefault(); };
    const menu = (e: MouseEvent) => {
      // Amb el dit, o sobre un text triat, el menú del navegador, per copiar-lo.
      const zone = (e as PointerEvent).pointerType === "touch" || e.defaultPrevented || picked() ? null : zoneOf(e.target, true);
      if (!zone) return;
      e.preventDefault();
      fire(zone);
    };
    root.addEventListener("pointerdown", down);
    root.addEventListener("mousedown", mouse);
    root.addEventListener("contextmenu", menu);
    root.addEventListener("click", click, true);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointercancel", lost);
    window.addEventListener("wheel", lost, { capture: true, passive: true });
    return () => {
      window.clearTimeout(tell);
      root.removeEventListener("pointerdown", down); root.removeEventListener("mousedown", mouse); root.removeEventListener("contextmenu", menu); root.removeEventListener("click", click, true);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointercancel", lost); window.removeEventListener("wheel", lost, { capture: true });
    };
  }, [ref]);
}
