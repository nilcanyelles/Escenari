import { WheelSwipe, type Pager } from "@/lib/pager";

// Els gestos que passen de pantalla: el dit i dos dits al trackpad. Els fan servir les pestanyes
// de l'app (shell/slides.ts) i les de dins d'un esdeveniment (event/usePanes.ts).

const EDGE = 26; // la vora esquerra del telèfon és tornar enrere
/** El que, si és obert, tapa la pantalla: a sobre no es llisca. */
export const OVER = ":is(.modal-overlay, .route-modal-overlay, .te-scrim):not([data-leaving]), .trip-map-box";
export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const wide = () => window.matchMedia("(min-width: 900px)").matches;

/** Si el que hi ha sota el dit ja es mou de costat, o s'hi escriu, no és nostre. */
function taken(from: EventTarget | null, box: HTMLElement, touch: boolean): boolean {
  for (let el = from instanceof Element ? from : null; el && el !== box; el = el.parentElement) {
    if (el.matches(OVER) || (touch && el.matches("input, textarea, select"))) return true;
    const s = getComputedStyle(el);
    if ((touch && s.touchAction === "none") || (/auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1)) return true;
  }
  return false;
}

type Host = {
  box: HTMLElement;           // el que es llisca: fins aquí es mira si el que hi ha sota el dit ja es mou sol
  mine?(e: Event): boolean;   // si el gest ha començat a lloc
  ready(): boolean;           // si aquí es pot començar a lliscar
  busy?(): boolean;           // el dit ja fa una altra cosa
  width(): number;
  begin(): Pager | null;
  pager(): Pager | null;
};

/** Escolta els gestos sobre «on»; torna com deixar-ho estar. */
export function listenSwipes(on: HTMLElement, o: Host): () => void {
  const off: (() => void)[] = [], mine = (e: Event) => !o.mine || o.mine(e);
  const listen = <E extends Event>(type: string, fn: (e: E) => void, opt?: AddEventListenerOptions) => {
    on.addEventListener(type, fn as EventListener, opt);
    off.push(() => on.removeEventListener(type, fn as EventListener, opt));
  };
  let x0 = 0, y0 = 0, base = 0, at: "" | "wait" | "side" = "", pts: [number, number][] = [];
  listen("touchstart", (e: TouchEvent) => {
    const t = e.touches[0], p = o.pager();
    if (at === "side" && e.touches.length > 1) { at = ""; p?.drop(0); return; }
    at = "";
    if (e.touches.length !== 1 || t.clientX < EDGE || !mine(e) || (!p && (!o.ready() || taken(e.target, o.box, true)))) return;
    x0 = t.clientX; y0 = t.clientY; pts = [[e.timeStamp, x0]]; at = "wait";
    if (p?.anim) p.grab(); // a mig moviment: s'atura sota el dit
  }, { passive: true });
  listen("touchmove", (e: TouchEvent) => {
    if (!at) return;
    const t = e.touches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    if (at === "wait") {
      if (o.busy?.()) { at = ""; return; }
      if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return;
      // Si algú altre ja se n'ocupa (arrossegar una persona a la seva plaça), no.
      const p = Math.abs(dx) < Math.abs(dy) * 1.5 || !e.cancelable || e.defaultPrevented ? null : o.begin();
      if (!p) { at = ""; const was = o.pager(); if (was?.held) was.let(); return; }
      at = "side"; base = x0 + Math.sign(dx) * 9;
      if (!p.held) p.grab();
    }
    if (e.cancelable) e.preventDefault();
    pts.push([e.timeStamp, t.clientX]);
    if (pts.length > 8) pts.shift();
    o.pager()?.drag((base - t.clientX) / o.width());
  }, { passive: false });
  const end = (e: TouchEvent) => {
    const was = at, p = o.pager();
    at = "";
    if (!p?.held || !was) return;
    if (was === "wait") { p.let(); return; }
    const a = pts.find((q) => e.timeStamp - q[0] < 90) || pts[pts.length - 1], z = pts[pts.length - 1];
    p.drop(e.type === "touchcancel" ? 0 : (a[1] - z[1]) / Math.max(1, e.timeStamp - a[0]) / o.width());
  };
  listen("touchend", end);
  listen("touchcancel", end);

  const wheel = new WheelSwipe({ width: o.width, open: o.begin, pager: o.pager });
  let lane = 0, still = 0; // el gest en curs ja s'ha mirat: 1, nostre; -1, d'un altre
  listen("wheel", (e: WheelEvent) => {
    if (e.ctrlKey || e.shiftKey || !mine(e)) return;
    window.clearTimeout(still);
    still = window.setTimeout(() => { lane = 0; }, 140);
    if (!lane) lane = o.pager() || (o.ready() && !taken(e.target, o.box, false)) ? 1 : -1;
    if (lane < 0) return;
    const k = e.deltaMode ? 16 : 1;
    if (wheel.event(e.deltaX * k, e.deltaY * k, e.timeStamp)) e.preventDefault();
  }, { passive: false });
  return () => { off.forEach((f) => f()); window.clearTimeout(still); wheel.stop(); };
}
