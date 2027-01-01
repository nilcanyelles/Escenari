import { bringBack, ghosts, motionTimes, STILL } from "./motion";

// El moviment de les coses petites, per a tota l'app: el que s'enfonsa en tocar-ho, els
// desplegables, la marca dels selectors i les files que s'afegeixen o es treuen. Com a
// lib/motion.ts, qui ho pinta no en sap res: es mira què canvia i s'anima des d'aquí.

/** El que es pot tocar. */
const TAP = "button, a[href], summary, [role='button'], .clickable";
/** El que no s'enfonsa: barres amb marca pròpia, nanses d'arrossegar, mapes i el logo que es manté premut. */
const FLAT = ".tabbar, .es-tabs, .gpick-hit, .trip-map-box, .gm-style, .studio-stage-item, [class*='grip'], [class*='handle'], [data-nopress]";
/** Selectors d'una sola opció: la marca es desplaça de l'una a l'altra. */
export const MARKED = ".stats-tabs, .fm-seg, .cl-tabs, .te-tabs, .qe-day, .pm-role, .cd-seg, .cd-tabs, .mine-toggle, .db-view-toggle, .ev-switch, .dv-tabs";
/** Files que s'afegeixen i es treuen d'una en una. */
export const ROW = ".es-row, .gs-card, .gs-person, .sle-row, .rs-param-row, .rs-meal, .rs-field-row, .rs-contact-card, .rs-phase-row";

const MOST = 3; // files de cop: si en canvien més, és una altra llista

/** Fins on s'encongeix el que es toca: uns 3 px per banda, sigui un botó o una fitxa de tot l'ample. */
export const sink = (size: number): number => Math.round(Math.min(0.985, Math.max(0.94, 1 - 6 / Math.max(1, size))) * 1000) / 1000;

/** Què fer amb les files que han canviat de cop. «typing»: s'està escrivint (una cerca); «folding»: s'ha obert un desplegable. */
export function rowMove(added: number, removed: number, o: { typing: boolean; folding: boolean }): "in" | "out" | "none" {
  if (o.typing || o.folding || (added && removed) || added + removed > MOST) return "none";
  return added ? "in" : removed ? "out" : "none";
}

/** El bloc que ha canviat d'alçada: el de més endins. */
export const resized = <T,>(chain: { el: T; was: number; is: number }[]) => chain.find((x) => Math.abs(x.was - x.is) > 1);

const now = () => performance.now();
const num = (v: string) => parseFloat(v) || 0;
type Height = { el: HTMLElement; was: number };

export function startTouch(): () => void {
  const T = motionTimes();
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const quiet = () => !!document.querySelector(STILL);

  // ---- Tocar: s'enfonsa una mica i s'il·lumina
  let held: { el: HTMLElement; a: Animation | null; x: number; y: number; wait: number } | null = null;
  const press = () => {
    if (!held || held.a) return;
    const { el } = held, light = document.documentElement.dataset.theme === "light", r = el.getBoundingClientRect(), big = r.width > 220;
    const to: Keyframe = { filter: `brightness(${light ? (big ? 0.97 : 0.93) : big ? 1.1 : 1.2})` };
    if (!calm()) to.scale = String(sink(Math.max(r.width, r.height)));
    held.a = el.animate([to], { duration: T.tap, easing: T.ease, fill: "forwards" });
  };
  const release = () => {
    if (!held) return;
    const { a, wait } = held;
    window.clearTimeout(wait);
    held = null;
    if (!a) return;
    // Un toc curt també s'ha de veure: acaba d'enfonsar-se i llavors torna.
    const back = () => { a.onfinish = () => a.cancel(); a.playbackRate = -0.7; a.play(); };
    if (a.playState === "finished") back(); else a.onfinish = back;
  };
  const down = (e: PointerEvent) => {
    release();
    if (!e.isPrimary || e.button || !(e.target instanceof Element) || quiet()) return;
    let el = e.target.closest<HTMLElement>(TAP);
    if (!el || el.closest(FLAT) || el.matches(":disabled, [aria-disabled='true']") || e.target.closest("input, textarea, select")) return;
    if (el.matches(".gr-hit")) el = el.parentElement!; // el botó és invisible, a sota de tota la fitxa
    if (getComputedStyle(el).display === "inline") return;
    held = { el, a: null, x: e.clientX, y: e.clientY, wait: 0 };
    // Amb el dit, un instant de marge: si comença a desplaçar la pàgina, no ha de fer pampallugues.
    if (e.pointerType === "touch") held.wait = window.setTimeout(press, 45); else press();
  };
  const move = (e: PointerEvent) => { if (held && Math.hypot(e.clientX - held.x, e.clientY - held.y) > 10) release(); };
  const up = () => { press(); release(); };

  // ---- Desplegables: l'alçada d'abans es guarda en prémer
  let heights: Map<Element, Height[]> = new Map(), heightsAt = -1e9, typed = -1e9, hit: { row: Element; list: Element; at: number; i: number; h: number } | null = null;
  const chain = (from: Element): Height[] => {
    const out: Height[] = [];
    for (let el = from.parentElement; el && out.length < 6 && !el.matches("main, body, .route-modal-panel, .te-sheet, .modal, .per"); el = el.parentElement) {
      const css = getComputedStyle(el);
      if (/^(inline|contents|table)/.test(css.display)) continue;
      out.push({ el, was: num(css.height) });
      if (css.position === "fixed" || css.position === "absolute") break;
    }
    return out;
  };
  const look = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return;
    const row = target.closest(ROW);
    hit = row?.parentElement ? { row, list: row.parentElement, at: now(), h: (row as HTMLElement).offsetHeight, i: [...row.parentElement.children].filter((x) => x.matches(ROW)).indexOf(row) } : null;
    const b = target.closest("[aria-expanded]");
    if (!b || b.matches("input")) return;
    heights = new Map([b, ...document.querySelectorAll("button[aria-expanded='true'], [role='button'][aria-expanded='true']")].map((x) => [x, chain(x)]));
    heightsAt = now();
  };
  const grow = (el: HTMLElement, from: number, to: number) =>
    el.animate([{ height: from + "px", overflow: "clip" }, { height: to + "px", overflow: "clip" }], { duration: T.out, easing: T.ease, fill: to < from ? "forwards" : "none" }); // en plegar-se, aguanta fins que es treu el de dins

  // <details>: en tancar-se, el navegador n'amaga el contingut a l'acte. Es tanca quan ja s'ha plegat.
  const shutting = new WeakMap<HTMLElement, Animation>();
  const details = (e: MouseEvent) => {
    const box = e.target instanceof Element ? e.target.closest("summary")?.parentElement : null;
    if (!(box instanceof HTMLDetailsElement) || e.defaultPrevented || calm() || quiet() || (e.target as Element).closest("summary a, summary button")) return;
    const size = () => num(getComputedStyle(box).height), going = shutting.get(box), was = size();
    e.preventDefault();
    if (going) { going.onfinish = null; going.cancel(); shutting.delete(box); grow(box, was, size()); return; }
    box.open = !box.open;
    const is = size();
    if (box.open) { grow(box, was, is); return; }
    box.open = true;
    const a = grow(box, was, is);
    shutting.set(box, a);
    a.onfinish = () => { shutting.delete(box); box.open = false; a.cancel(); };
  };

  function fold(b: Element, removed: Gone[]): void {
    const was = now() - heightsAt < 700 ? heights.get(b) : undefined;
    if (!was || !b.isConnected || b.closest("[inert]")) return;
    const at = resized(was.filter((x) => x.el.isConnected).map((x) => ({ ...x, is: num(getComputedStyle(x.el).height) })));
    if (!at || calm()) return;
    const closing = at.is < at.was, a = grow(at.el, at.was, at.is);
    if (!closing) return;
    // Mentre es plega, el que hi havia a dins encara s'hi ha de veure.
    at.el.setAttribute("data-folding", "");
    const back = removed.filter((g) => at.el.contains(g.parent)).map((g) => bringBack(g.el, g.parent, g.next));
    const end = () => { at.el.removeAttribute("data-folding"); back.forEach((el) => el.remove()); a.cancel(); };
    a.finished.then(end, end);
  }

  // ---- Selectors: una peça que va de l'opció d'abans a la nova
  const marks = new WeakMap<Element, () => void>();
  const isOn = (el: Element) => el.matches("[aria-pressed='true'], [aria-selected='true'], .on, .active");
  function slide(box: HTMLElement, from: HTMLElement, to: HTMLElement): void {
    marks.get(box)?.();
    if (calm()) return;
    const b = box.getBoundingClientRect(), f = from.getBoundingClientRect(), t = to.getBoundingClientRect();
    if (!f.width || !t.width || Math.abs(f.top - t.top) > 4) return;
    const own = to.style.transition, css = getComputedStyle(to), mark = document.createElement("i");
    to.style.transition = "none"; // si no, el color encara hi estaria arribant
    Object.assign(mark.style, {
      position: "absolute", zIndex: "-1", pointerEvents: "none", boxSizing: "border-box", margin: "0", left: t.left - b.left - box.clientLeft + box.scrollLeft + "px", top: t.top - b.top - box.clientTop + box.scrollTop + "px",
      width: t.width + "px", height: t.height + "px", background: css.background, borderRadius: css.borderRadius, boxShadow: css.boxShadow, border: css.border, borderBottom: css.borderBottom,
    });
    to.style.transition = own;
    mark.setAttribute("aria-hidden", "true");
    const { isolation, position } = box.style;
    box.style.isolation = "isolate";
    if (getComputedStyle(box).position === "static") box.style.position = "relative";
    box.append(mark);
    const o = { duration: T.small, easing: T.ease };
    const bare = to.animate([{ background: "transparent", boxShadow: "none", borderColor: "transparent" }, { background: "transparent", boxShadow: "none", borderColor: "transparent" }], o);
    const a = mark.animate([{ left: f.left - b.left - box.clientLeft + box.scrollLeft + "px", width: f.width + "px" }, {}], o);
    const end = () => { if (marks.get(box) !== end) return; marks.delete(box); bare.cancel(); mark.remove(); box.style.isolation = isolation; box.style.position = position; };
    marks.set(box, end);
    a.finished.then(end, end);
  }
  /** L'interruptor que gira l'ordre del text i del botó: el botó hi arriba des de l'altra punta. */
  function flick(sw: Element): void {
    const knob = sw.querySelector(".perm-switch-knob"), s = sw.getBoundingClientRect(), k = knob?.getBoundingClientRect();
    if (!knob || !k || calm()) return;
    knob.animate([{ translate: `${Math.round(s.left + s.right - k.left - k.right)}px` }, { translate: "0px" }], { duration: T.small, easing: T.ease });
  }

  // ---- Files
  const flat = (el: HTMLElement): Keyframe | null => {
    const css = getComputedStyle(el), list = getComputedStyle(el.parentElement!);
    if (/^table/.test(css.display) || (list.display.includes("grid") && list.gridTemplateColumns.split(" ").length > 1)) return null;
    const gap = /flex|grid/.test(list.display) ? num(list.rowGap) : 0;
    return { height: "0px", minHeight: "0px", paddingTop: "0px", paddingBottom: "0px", marginTop: "0px", marginBottom: -gap + "px", borderTopWidth: "0px", borderBottomWidth: "0px", overflow: "clip" };
  };
  function rows(added: HTMLElement[], removed: Gone[]): void {
    for (const el of added) {
      const shut = calm() ? null : flat(el), o = { duration: T.out, easing: T.ease };
      el.animate([{ opacity: 0, offset: 0 }], o);
      if (shut) el.animate([shut, { height: getComputedStyle(el).height, overflow: "clip" }], o);
    }
    for (const g of removed) {
      // En algunes llistes la fila que marxa de la pàgina és l'última, i les altres es canvien el text: el buit s'ha de veure on s'ha tocat.
      const other = hit && hit.list === g.parent && now() - hit.at < 900 && hit.row !== g.el && hit.row.isConnected ? hit : null;
      let el = g.el, next = g.next;
      if (other) {
        el = document.createElement(g.el.tagName);
        el.style.cssText = `height:${other.h}px;list-style:none`;
        next = [...(g.parent as Element).children].filter((x) => x.matches(ROW))[other.i] || g.next;
      }
      bringBack(el, g.parent, next);
      const shut = calm() ? null : flat(el);
      const a = el.animate([shut ? { height: getComputedStyle(el).height, overflow: "clip" } : {}, { opacity: 0, ...shut }], { duration: T.out, easing: T.ease, fill: "forwards" });
      const end = () => el.remove();
      a.finished.then(end, end);
    }
  }

  type Gone = { el: HTMLElement; parent: Node; next: Node | null };
  const seen = new MutationObserver((records) => {
    const added: HTMLElement[] = [], removed: Gone[] = [], folds = new Set<Element>(), picks = new Map<HTMLElement, Set<HTMLElement>>(), flicks = new Set<Element>();
    for (const rec of records) {
      const at = rec.target as HTMLElement;
      if (rec.type === "attributes") {
        if (!at.isConnected) continue;
        if (rec.attributeName === "aria-expanded") { if (rec.oldValue !== at.getAttribute("aria-expanded")) folds.add(at); continue; }
        if (at.matches(".perm-switch")) { if (rec.attributeName === "aria-checked") flicks.add(at); continue; }
        const box = at.parentElement;
        if (box?.matches(MARKED)) { if (!picks.has(box)) picks.set(box, new Set()); picks.get(box)!.add(at); }
        continue;
      }
      rec.addedNodes.forEach((n) => { if (n instanceof HTMLElement && n.isConnected && !ghosts.has(n) && !added.includes(n)) added.push(n); });
      rec.removedNodes.forEach((n) => { if (n instanceof HTMLElement && !n.isConnected && !ghosts.has(n) && at.isConnected && !removed.some((g) => g.el === n)) removed.push({ el: n, parent: at, next: rec.nextSibling }); });
    }
    if (!(added.length || removed.length || folds.size || picks.size || flicks.size) || quiet()) return;
    folds.forEach((b) => fold(b, removed));
    picks.forEach((who, box) => {
      const to = [...who].filter(isOn), from = [...who].filter((x) => !isOn(x));
      if (to.length === 1 && from.length === 1) slide(box, from[0], to[0]);
    });
    flicks.forEach(flick);
    const row = (el: HTMLElement) => el.matches(ROW) && !el.closest("[inert]:not([data-leaving]), .peek");
    const moved = new Set(added), newRows = added.filter((el) => row(el) && !removed.some((g) => g.el === el)), oldRows = removed.filter((g) => g.el.matches(ROW) && !moved.has(g.el) && !(g.parent as Element).closest?.(".peek, [inert]"));
    const how = rowMove(newRows.length, oldRows.length, { typing: now() - typed < 600, folding: folds.size > 0 });
    if (how !== "none") rows(newRows, oldRows);
  });
  seen.observe(document.body, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ["aria-expanded", "aria-pressed", "aria-selected", "aria-checked", "class"] });

  const click = (e: MouseEvent) => look(e.target);
  const key = (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") look(e.target); };
  const input = (e: Event) => { if (e.target instanceof HTMLInputElement && /^(text|search)$/.test(e.target.type)) typed = now(); };
  const opt = { capture: true, passive: true };
  window.addEventListener("pointerdown", down, opt); window.addEventListener("pointermove", move, opt); window.addEventListener("pointerup", up, opt); window.addEventListener("pointercancel", release, opt);
  window.addEventListener("click", click, opt); window.addEventListener("keydown", key, opt); window.addEventListener("input", input, opt); window.addEventListener("click", details);
  return () => {
    seen.disconnect();
    window.removeEventListener("pointerdown", down, opt); window.removeEventListener("pointermove", move, opt); window.removeEventListener("pointerup", up, opt); window.removeEventListener("pointercancel", release, opt);
    window.removeEventListener("click", click, opt); window.removeEventListener("keydown", key, opt); window.removeEventListener("input", input, opt); window.removeEventListener("click", details);
  };
}
