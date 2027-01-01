// Com entren i surten les finestres, els diàlegs, els menús i les pantalles que s'obren a sobre.
//
// Qui les obre només les posa i les treu, com sempre. D'aquí es mira què apareix i què
// desapareix de la pàgina (startMotion, posat un sol cop a app/layout.tsx): el que apareix entra
// amb el seu moviment; el que es treu es torna a posar un instant, ja sense vida, mentre surt.
// Les durades i les corbes són a style.css (--t-…), les mateixes per a tot.

/** Finestres amb la pàgina enfosquida al darrere. */
export const LAYER = ".modal-overlay, .te-scrim, .per-veil, .ev-filters-backdrop, .ev-filters-pop.sheet";
/** Una pantalla sencera a sobre de la que hi havia: un esdeveniment o el seu formulari. */
export const PAGE = ".route-modal-overlay";
/** Menús petits, que creixen des del botó que els obre. */
export const MENU = ".cd-dropdown-menu, .dia-share-menu, .row-menu, .pmenu-panel, .gpick-panel, .te-tip, .ev-filters-pop:not(.sheet), .year-dropdown";
/** El contingut del cercador i de l'ajuda: la finestra és un <dialog> i s'esvaeix des dels estils. */
const HOLD = ".cmdk-body";
/** L'atribut del que ja s'ha tancat i només es veu sortir: no compta com a obert. */
export const LEAVING = "data-leaving";
const ARRIVING = "data-arriving";
/** Aquí no s'hi mou res de nou: el mode escenari i les partitures. */
export const STILL = ".stg, .perform, .me-viewer";

export type Look = "sheet" | "full" | "box";
/** Quina mena de finestra és, per com queda a la pantalla: un full enganxat a baix, tota la pantalla o una caixa. */
export function lookOf(r: { top: number; bottom: number; width: number; height: number }, w: number, h: number): Look {
  if (r.height >= h * 0.94 && r.width >= w - 2) return "full";
  return r.bottom >= h - 2 && r.width >= w - 2 ? "sheet" : "box";
}
/** D'on ve el panell (i cap on se'n va): el full, de sota de tot; la resta, d'una mica més avall. */
export function offset(look: Look, r: { top: number }, h: number): Keyframe {
  return look === "sheet" ? { translate: `0 ${Math.ceil(h - r.top)}px` } : look === "full" ? { translate: "0 36px" } : { translate: "0 8px", scale: "0.97" };
}

export type Batch = { added: boolean; removed: boolean; preview: boolean; under: boolean; arrived: boolean; back: boolean; system: boolean };
/** Què fa una pantalla sencera quan n'apareix o en marxa una. «preview»: la que apareix o la que
 * marxa és la provisional; «under»: n'hi ha una altra de posada; «arrived»: la de debò acaba
 * d'arribar; «back»: es torna enrere; «system»: qui torna enrere és el telèfon o el navegador,
 * que ja fan el seu moviment. */
export function pageMove(b: Batch): "enter" | "carry" | "leave" | "none" {
  if (b.added && b.removed) return b.back && !b.system && !b.preview ? "leave" : "carry"; // una per una altra
  if (b.added) return b.under && !b.preview ? "carry" : b.system ? "none" : "enter";
  return b.system || (b.preview && b.arrived) ? "none" : "leave";
}

/** «250ms» o «.25s» (en compilar els estils, l'una pot acabar sent l'altra). */
export const toMs = (v: string): number => (parseFloat(v) || 0) * (/[\d.]\s*s\s*$/.test(v) ? 1000 : 1);

const now = () => performance.now();

/** Les durades i les corbes, tal com són als estils. */
export function motionTimes() {
  const css = getComputedStyle(document.documentElement), ms = (name: string) => toMs(css.getPropertyValue(name));
  return { screen: ms("--t-screen"), out: ms("--t-out"), small: ms("--t-small"), tap: ms("--t-tap"), ease: css.getPropertyValue("--ease").trim() || "ease-out", easeOut: css.getPropertyValue("--ease-out").trim() || "ease-in" };
}

/** El que s'ha tornat a posar a la pàgina només per veure'l marxar. */
export const ghosts = new WeakSet<Node>();
/** Torna a posar al seu lloc una cosa que s'ha tret, sense vida: ni es toca, ni sona, ni carrega res. */
export function bringBack(el: HTMLElement, parent: Node, next: Node | null, wrap?: HTMLElement): HTMLElement {
  el.setAttribute(LEAVING, "");
  el.inert = true;
  for (const x of [el, ...el.getElementsByTagName("*")]) for (const name of ["data-help", "aria-modal", "autofocus", "data-part"]) x.removeAttribute(name);
  el.querySelectorAll("iframe").forEach((f) => { const gap = document.createElement("div"); gap.className = f.className; gap.style.cssText = f.style.cssText; f.replaceWith(gap); });
  el.querySelectorAll<HTMLMediaElement>("video, audio").forEach((m) => { m.autoplay = false; m.pause(); });
  if (wrap) wrap.append(el);
  const top = wrap || el;
  ghosts.add(top); ghosts.add(el);
  parent.insertBefore(top, next && next.parentNode === parent ? next : null);
  return top;
}

// Tornar enrere: «system» si ho fa el telèfon o el navegador, i no un botó de l'app.
let popped = -1e9, system = false;

/** Una pantalla de dins: entra curta des de la dreta i, tornant enrere, des de l'esquerra. */
export function screenIn(box: HTMLElement, back: boolean): void {
  if (system && now() - popped < 3000) return;
  const T = motionTimes(), calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches, o = { duration: calm ? T.tap : T.out, easing: T.ease };
  for (const el of box.children) {
    if (!(el instanceof HTMLElement) || el.matches("[aria-hidden='true'], [data-leaving]")) continue;
    // Moure una peça descol·locaria el que hi ha fix a dins: aquella només s'esvaeix.
    const pinned = calm || el.matches(FIXED) || !!el.querySelector(FIXED);
    el.animate([{ opacity: 0, ...(pinned ? {} : { translate: `${back ? -28 : 28}px 0` }), offset: 0 }], o);
  }
}
const FIXED = ".gr-photo, .gr-gear, .ev-new, .lib-bar";

/** Comença a mirar la pàgina. Torna com deixar-ho estar. */
export function startMotion(): () => void {
  const T = motionTimes(), IN = T.ease, OUT = T.easeOut;
  const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let asked = -1e9, arrived = -1e9, at = { x: 0, y: 0 }, keyed = false, pageFrom = -1e9;
  const scrolls = new WeakMap<Element, Map<Element, [number, number]>>();

  const origin = (el: HTMLElement) => {
    const r = el.getBoundingClientRect(), b = keyed ? document.activeElement?.getBoundingClientRect() : null;
    const x = b && !el.contains(document.activeElement) ? b.left + b.width / 2 : keyed ? r.left + r.width / 2 : at.x, y = b && !el.contains(document.activeElement) ? b.top + b.height / 2 : keyed ? r.top : at.y;
    el.style.transformOrigin = `${Math.round(x - r.left)}px ${Math.round(y - r.top)}px`;
  };
  const panelOf = (el: HTMLElement) => (el.matches(".ev-filters-pop") ? el : (el.firstElementChild as HTMLElement | null));
  const fade = (el: Element, o: KeyframeAnimationOptions, out: boolean) => el.animate(out ? [{ opacity: 0 }] : [{ opacity: 0, offset: 0 }], o);

  function enter(el: HTMLElement, swap: boolean) {
    const o = { duration: T.screen, easing: IN };
    if (calm()) { if (!swap) fade(el, { duration: T.tap }, false); return; }
    if (el.matches(".ev-filters-backdrop")) { fade(el, o, false); return; }
    const panel = panelOf(el);
    if (!panel || el.matches(".fpt")) { fade(el, o, false); return; } // el text a tota la pantalla s'obre amb el teclat
    const r = panel.getBoundingClientRect(), look = lookOf(r, document.documentElement.clientWidth, window.innerHeight);
    panel.animate([{ ...offset(look, r, window.innerHeight), offset: 0 }], o);
    if (look === "sheet") { if (!swap && panel !== el) el.animate([{ backgroundColor: "transparent", offset: 0 }], o); } else if (swap) fade(panel, o, false); else fade(el, o, false);
  }
  /** Torna a posar el que s'ha tret, sense vida, i el treu quan acaba de sortir. */
  function ghost(el: HTMLElement, parent: Node, next: Node | null, run: (el: HTMLElement) => Animation[]) {
    // Una pantalla sencera va dins d'una capsa: així el que hi és fix es mou amb ella.
    const wrap = el.matches(PAGE) ? document.createElement("div") : undefined;
    if (wrap) wrap.className = "page-leaving";
    const top = bringBack(el, parent, next, wrap);
    scrolls.get(el)?.forEach(([x, y], box) => { box.scrollLeft = x; box.scrollTop = y; });
    const gone = () => top.remove();
    Promise.all(run(top).map((a) => a.finished)).then(gone, gone);
  }
  const leave = (el: HTMLElement) => {
    const o = { duration: calm() ? T.tap : T.out, easing: OUT, fill: "forwards" as const }, panel = panelOf(el);
    if (calm() || el.matches(".ev-filters-backdrop, .fpt") || !panel) return [fade(el, o, true)];
    const r = panel.getBoundingClientRect(), look = lookOf(r, document.documentElement.clientWidth, window.innerHeight), dragged = panel.style.transform;
    const list = [panel.animate([offset(dragged ? "sheet" : look, r, window.innerHeight)], o)];
    if (panel !== el) list.push(look === "sheet" ? el.animate([{ backgroundColor: "transparent" }], o) : fade(el, o, true));
    return list;
  };

  function pages(added: HTMLElement[], removed: Gone[]) {
    const fresh = added[0], old = removed.find((g) => !g.el.matches(".event-preview")) || removed[0], t = now();
    const under = [...document.querySelectorAll(PAGE)].some((p) => p !== fresh && !p.closest(`[${LEAVING}]`));
    const move = pageMove({ added: !!fresh, removed: !!old, preview: (fresh || old.el).matches(".event-preview") || (!!fresh && !!old && old.el.matches(".event-preview")), under, arrived: t - arrived < 500, back: t - popped < 3000, system: system && t - popped < 3000 });
    if (fresh && !fresh.matches(".event-preview")) arrived = t;
    if (move === "leave") {
      ghost(old.el, old.parent, old.next, (el) => [el.animate([{ opacity: 0, ...(calm() ? {} : { translate: "0 36px" }) }], { duration: calm() ? T.tap : T.out, easing: OUT, fill: "forwards" })]);
      return;
    }
    if (!fresh || move === "none") return;
    const length = calm() ? T.tap : T.screen;
    if (move === "enter") pageFrom = t;
    if (t - pageFrom >= length) return;
    // La de debò arriba mentre la provisional encara entra: continua des d'on era.
    fresh.setAttribute(ARRIVING, "");
    const a = fresh.animate([{ opacity: 0, ...(calm() ? {} : { translate: "0 36px" }), offset: 0 }], { duration: length, easing: IN }), end = () => fresh.removeAttribute(ARRIVING);
    a.currentTime = t - pageFrom;
    a.finished.then(end, end);
  }

  type Gone = { el: HTMLElement; parent: Node; next: Node | null };
  const seen = new MutationObserver((records) => {
    const added: HTMLElement[] = [], removed: Gone[] = [];
    // El que s'ha posat i tret d'una tirada no s'ha arribat a veure: tampoc no surt.
    const unseen = new Set<Node>();
    for (const rec of records) {
      rec.addedNodes.forEach((n) => {
        if (!n.isConnected) unseen.add(n);
        if (!(n instanceof HTMLElement) || ghosts.has(n) || !n.isConnected || added.includes(n)) return;
        if (n.matches(`${LAYER}, ${PAGE}, ${MENU}`)) added.push(n); else if (n.childElementCount) { const inside = n.querySelector<HTMLElement>(LAYER); if (inside && !added.includes(inside)) added.push(inside); }
      });
      rec.removedNodes.forEach((n) => {
        if (!(n instanceof HTMLElement) || ghosts.has(n) || unseen.has(n) || n.isConnected || !rec.target.isConnected || removed.some((g) => g.el === n)) return;
        if (n.matches(`${LAYER}, ${PAGE}, ${MENU}, ${HOLD}`)) removed.push({ el: n, parent: rec.target, next: rec.nextSibling });
      });
    }
    if ((!added.length && !removed.length) || document.querySelector(STILL)) return;
    const of = (kind: string) => [added.filter((n) => n.matches(kind)), removed.filter((g) => g.el.matches(kind))] as const;
    const [pagesIn, pagesOut] = of(PAGE);
    if (pagesIn.length || pagesOut.length) pages(pagesIn, pagesOut);
    // Una finestra per una altra: el fons ja hi és, i només entra la nova.
    const [layersIn, layersOut] = of(LAYER), swap = layersIn.length > 0 && layersOut.length > 0;
    layersIn.forEach((el) => enter(el, swap));
    // La fitxa d'una persona té adreça: si és el telèfon qui torna enrere, ja fa el seu moviment.
    const phone = system && now() - popped < 3000;
    if (!swap) layersOut.forEach((g) => { if (!(phone && g.el.matches(".per-veil"))) ghost(g.el, g.parent, g.next, leave); });
    const [menusIn, menusOut] = of(MENU);
    for (const el of menusIn) {
      const o = { duration: calm() ? T.tap : T.small, easing: IN };
      el.animate([{ opacity: 0, ...(calm() ? {} : { scale: "0.9" }), offset: 0 }], o);
      requestAnimationFrame(() => origin(el)); // llavors ja és al seu lloc
    }
    menusOut.forEach((g) => ghost(g.el, g.parent, g.next, (el) => [el.animate([{ opacity: 0, ...(calm() ? {} : { scale: "0.95" }) }], { duration: T.tap, easing: OUT, fill: "forwards" })]));
    of(HOLD)[1].forEach((g) => ghost(g.el, g.parent, g.next, (el) => [el.animate([{ opacity: 1 }], { duration: T.out })]));
  });
  seen.observe(document.body, { childList: true, subtree: true });

  const point = (e: PointerEvent) => { at = { x: e.clientX, y: e.clientY }; keyed = false; };
  const click = () => { popped = -1e9; }, key = () => { popped = -1e9; keyed = true; };
  // Tornar enrere des de l'app passa per history.back() o history.go(); si no hi ha passat, és el telèfon o el navegador.
  const pop = () => { popped = now(); system = popped - asked > 1500; }, goBack = window.history.back, go = window.history.go;
  window.history.back = function () { asked = now(); goBack.call(window.history); };
  window.history.go = function (n?: number) { asked = now(); go.call(window.history, n); };
  // En treure una cosa de la pàgina es perd fins on s'havia baixat: es recorda.
  const scroll = (e: Event) => {
    const box = e.target, root = box instanceof Element ? box.closest(`${PAGE}, ${LAYER}, ${MENU}`) : null;
    if (!root || ghosts.has(root)) return;
    const own = scrolls.get(root) || new Map<Element, [number, number]>();
    own.set(box as Element, [(box as Element).scrollLeft, (box as Element).scrollTop]);
    scrolls.set(root, own);
  };
  const opt = { capture: true, passive: true };
  window.addEventListener("pointerdown", point, opt); window.addEventListener("click", click, opt); window.addEventListener("keydown", key, opt);
  window.addEventListener("popstate", pop, true); document.addEventListener("scroll", scroll, opt);
  return () => {
    seen.disconnect();
    window.history.back = goBack; window.history.go = go;
    window.removeEventListener("pointerdown", point, opt); window.removeEventListener("click", click, opt); window.removeEventListener("keydown", key, opt);
    window.removeEventListener("popstate", pop, true); document.removeEventListener("scroll", scroll, opt);
  };
}
