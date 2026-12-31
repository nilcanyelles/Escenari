import { Pager, WheelSwipe, type Seen } from "@/lib/pager";
import type { MainTab } from "@/lib/my-groups";

// Lliscar entre les pestanyes de l'app, amb el dit, amb dos dits al trackpad o tocant el menú.
//
// La pàgina es desplaça sencera i cada pestanya pot ser una altra ruta: no n'hi pot haver dues
// de posades alhora. El que es mou és una imatge viva de cada una (una còpia del que s'hi veia),
// en una capa per sobre. A sota, la pestanya nova es va posant, i la capa no marxa fins que ja hi
// és: mai una pantalla buida. Les còpies no carreguen ni desen res: no tenen codi.

export type SlideTab = { key: MainTab; href: string };
type Snap = { el: HTMLElement; top: number; y: number; w: number; pins: [string, number, number][] };
/** El de l'app, si n'hi ha: el posa AppShell. */
export const slides: { now: TabSlides | null } = { now: null };

export type Paint = (L: MainTab, R: MainTab, f: number) => void;
type Env = {
  tabs(): SlideTab[];              // les que es poden obrir, en l'ordre de la barra
  here(): MainTab | null;          // la pestanya que hi ha posada, si s'és a la seva portada
  within(): MainTab | null;        // la pestanya d'on penja la pantalla que hi ha oberta
  push(href: string): void;        // anar a una altra ruta
};

const EDGE = 26; // la vora esquerra del telèfon és tornar enrere
const PINNED = [".gr-photo", ".gr-gear", ".ev-new", ".t-head"]; // el que no segueix la pàgina: es col·loca on es veia
const OVER = ".modal-overlay, .route-modal-overlay, .te-scrim, .trip-map-box";
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const wide = () => window.matchMedia("(min-width: 900px)").matches;

/** Si el que hi ha sota el dit ja es mou de costat, o s'hi escriu, no és nostre. */
function taken(from: EventTarget | null, box: HTMLElement, touch: boolean): boolean {
  for (let el = from instanceof Element ? from : null; el && el !== box; el = el.parentElement) {
    if (el.matches(OVER) || (touch && el.matches("input, textarea, select"))) return true;
    const s = getComputedStyle(el);
    if ((touch && s.touchAction === "none") || (/auto|scroll/.test(s.overflowX) && el.scrollWidth > el.clientWidth + 1)) return true;
  }
  return false;
}

const AWAY = 250; // fora de la pantalla, per sobre o per sota
const NOT = "iframe, video, audio, script, .peek", PINS = PINNED.join(",");

/** Una còpia per mirar: sense identificadors, noms de camp ni res que es carregui o soni sol. Del
 * que queda fora de la pantalla només se'n guarda el lloc: una llista de cent bolos no ha de pesar
 * més que una de deu. «up»: quant més amunt es veurà que on és ara. */
function copy(el: HTMLElement, up = 0): HTMLElement {
  const out = el.cloneNode(false) as HTMLElement;
  for (const n of ["id", "name", "data-help", "autofocus", "data-stage"]) out.removeAttribute(n);
  if (el.scrollLeft || el.scrollTop) out.dataset.at = el.scrollLeft + " " + el.scrollTop;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) (out as HTMLInputElement).value = el.type === "file" ? "" : el.value;
  for (const kid of el.childNodes) {
    if (!(kid instanceof HTMLElement)) { if (kid.nodeType !== Node.COMMENT_NODE) out.append(kid.cloneNode(true)); continue; }
    if (kid.matches(NOT)) continue;
    const r = kid.getBoundingClientRect(), top = r.top - up;
    if (r.height && (top + r.height < -AWAY || top > window.innerHeight + AWAY) && !kid.matches(PINS + ", tr, td") && !kid.querySelector(PINS)) {
      const gap = kid.cloneNode(false) as HTMLElement;
      gap.removeAttribute("id");
      Object.assign(gap.style, { boxSizing: "border-box", width: kid.offsetWidth + "px", height: kid.offsetHeight + "px" });
      out.append(gap);
    } else out.append(copy(kid, up));
  }
  if (el instanceof HTMLSelectElement) (out as HTMLSelectElement).value = el.value;
  return out;
}

/** La forma d'una pestanya que encara no s'ha vist: el títol i les fitxes, en gris. */
function shape(key: MainTab, main: HTMLElement): HTMLElement {
  const el = main.cloneNode(false) as HTMLElement, rows = (n: number, cls = "") => `<i class="${cls}"></i>`.repeat(n);
  el.innerHTML = `<div class="shape is-${key}">` + (key === "inici" ? rows(1, "big") + rows(3, "card")
    : key === "esdeveniments" ? rows(1, "bar") + rows(1, "title") + rows(9, "row")
    : key === "equip" ? rows(1, "title") + `<div>${rows(9, "face")}</div>`
    : rows(1, "title") + rows(9, "row")) + "</div>";
  return el;
}

export class TabSlides {
  private box: HTMLElement;
  private pager: Pager | null = null;
  private open: SlideTab[] = [];
  private panes = new Map<MainTab, HTMLElement>();
  private shaped = new Set<MainTab>(); // les que ara es veuen en gris
  private snaps = new Map<MainTab, Snap>();
  private target: MainTab | null = null;
  private ready = false;
  private wheel: WheelSwipe;
  private paints = new Set<Paint>();
  private last: [MainTab, MainTab, number] | null = null;
  private off: (() => void)[] = [];

  constructor(private col: HTMLElement, private main: HTMLElement, private env: Env) {
    this.box = document.createElement("div");
    this.box.className = "slides";
    this.box.setAttribute("aria-hidden", "true");
    this.box.hidden = true;
    col.append(this.box);
    this.wheel = new WheelSwipe({ width: () => this.box.clientWidth || window.innerWidth, open: () => this.begin(), pager: () => this.pager });
    this.touches();
    this.listen(window, "popstate", () => this.cancel());
    this.listen(window, "resize", () => { if (this.pager && !this.pager.held && !this.pager.anim) this.pager.draw(); });
  }
  private listen(on: EventTarget, type: string, fn: (e: any) => void, o?: AddEventListenerOptions) {
    on.addEventListener(type, fn, o);
    this.off.push(() => on.removeEventListener(type, fn, o));
  }
  destroy() { this.off.forEach((f) => f()); this.wheel.stop(); this.cancel(); this.box.remove(); }

  get busy() { return !!this.pager; }
  /** Qui pinta el menú: la pestanya de cada costat i on s'és entre l'una i l'altra. */
  watch(p: Paint) { this.paints.add(p); if (this.last && this.busy) p(...this.last); return () => { this.paints.delete(p); }; }
  /** Oblidar les imatges: un altre grup, o la pestanya s'ha actualitzat. */
  forget(key?: MainTab) { if (key) this.snaps.delete(key); else this.snaps.clear(); }

  // ---- Les imatges ----
  private snap(): Snap {
    const top = this.main.getBoundingClientRect().top, pins: Snap["pins"] = [];
    for (const s of PINNED) {
      const el = this.main.querySelector(s), r = el?.getBoundingClientRect();
      if (r?.height) pins.push([s, r.left, r.top]);
    }
    return { el: copy(this.main), top, y: window.scrollY, w: window.innerWidth, pins };
  }
  /** Quina pestanya del costat, amb les dades ja aquí, encara no té imatge. L'Inici no: la portada mou la pàgina. */
  wants(): MainTab | null {
    const tabs = this.env.tabs(), at = tabs.findIndex((t) => t.key === this.env.here());
    if (at < 0 || this.busy) return null;
    return [tabs[at + 1], tabs[at - 1]].find((t) => t && t.key !== "inici" && !this.snaps.has(t.key) && new URL(t.href, location.href).pathname === location.pathname)?.key ?? null;
  }
  /** Una pestanya del grup que ja té les dades però encara no s'ha obert (GroupHomeView). */
  peek(key: MainTab, node: HTMLElement) {
    if (this.busy || this.snaps.has(key)) return;
    // «peek» és a sota de tot de la pàgina; es veurà a dalt.
    const el = this.main.cloneNode(false) as HTMLElement, page = this.main.firstElementChild!.cloneNode(false), inside = copy(node, node.getBoundingClientRect().top - this.main.getBoundingClientRect().top);
    inside.classList.remove("peek");
    page.appendChild(inside);
    el.append(page);
    this.snaps.set(key, { el, top: this.headBottom(), y: 0, w: window.innerWidth, pins: [] });
  }
  private headBottom() { return this.main.getBoundingClientRect().top + window.scrollY; }
  private fill(pane: HTMLElement, s: Snap) {
    const r = this.main.getBoundingClientRect();
    Object.assign(s.el.style, { position: "absolute", margin: "0", top: s.top + "px", left: r.left + "px", width: r.width + "px" });
    pane.replaceChildren(s.el);
    s.el.querySelectorAll<HTMLElement>("[data-at]").forEach((x) => { const [l, t] = x.dataset.at!.split(" "); x.scrollLeft = +l; x.scrollTop = +t; });
    const base = pane.getBoundingClientRect().left;
    for (const [sel, left, top] of s.pins) {
      const x = s.el.querySelector<HTMLElement>(sel);
      if (!x) continue;
      x.style.translate = "";
      const now = x.getBoundingClientRect();
      x.style.translate = `${left - now.left + base}px ${top - now.top}px`;
    }
  }
  private pane(i: number): HTMLElement {
    const { key } = this.open[i];
    let el = this.panes.get(key);
    if (el) return el;
    el = document.createElement("div");
    el.className = "slide";
    this.box.append(el);
    this.panes.set(key, el);
    const s = this.snaps.get(key);
    if (s && s.w === window.innerWidth) this.fill(el, s);
    else { this.shaped.add(key); this.fill(el, { el: shape(key, this.main), top: this.headBottom(), y: 0, w: 0, pins: [] }); }
    return el;
  }

  // ---- Començar i acabar ----
  private begin(): Pager | null {
    if (this.pager) return this.pager;
    const tabs = this.env.tabs(), at = tabs.findIndex((t) => t.key === this.env.here());
    return at < 0 || tabs.length < 1 ? null : this.start(tabs, at, true);
  }
  private start(tabs: SlideTab[], at: number, root: boolean): Pager {
    this.box.getAnimations().forEach((a) => a.cancel());
    this.box.replaceChildren();
    this.panes.clear(); this.shaped.clear();
    this.open = tabs; this.target = tabs[at].key; this.ready = true;
    const s = this.snap(), el = document.createElement("div");
    if (root) this.snaps.set(this.target, s);
    el.className = "slide";
    this.box.hidden = false;
    this.box.append(el);
    this.fill(el, s);
    this.panes.set(this.target, el);
    this.pager = new Pager(tabs.length, at, {
      calm, draw: (seen, L, R, f) => this.draw(seen, L, R, f), goal: (i) => this.leave(i), rest: () => this.finish(),
    });
    return this.pager;
  }
  private draw(seen: Seen[], L: number, R: number, f: number) {
    const w = this.box.clientWidth, p = this.pager!, fade = seen.length > 1 && !p.held && (calm() || p.short);
    const on = new Set(seen.map((s) => this.pane(s.i)));
    this.panes.forEach((el) => { if (!on.has(el)) el.style.visibility = "hidden"; });
    for (const { i, at } of seen) {
      const el = this.pane(i);
      el.style.visibility = "visible";
      el.style.transform = fade ? (calm() ? "" : `translate3d(${at * 28}px,0,0)`) : at ? `translate3d(${Math.round(at * w * 2) / 2}px,0,0)` : "";
      el.style.opacity = fade ? String(Math.max(0, 1 - Math.abs(at) * 1.6)) : "";
    }
    this.tell(this.open[L].key, this.open[R].key, f);
  }
  private tell(L: MainTab, R: MainTab, f: number) { this.last = [L, R, f]; this.paints.forEach((p) => p(L, R, f)); }

  private leave(i: number) {
    const to = this.open[i];
    if (to.key === this.target) return;
    this.target = to.key;
    this.ready = false;
    const url = new URL(to.href, location.href);
    if (to.key === this.env.here()) {
      // Encara hi és: s'ha tornat enrere abans que arribés l'altra, que ja no ha de sortir.
      if (url.pathname + url.search !== location.pathname + location.search) window.history.pushState(null, "", to.href);
      else this.env.push(to.href);
      this.arrived();
    } else if (url.pathname === location.pathname) {
      // Dins del grup ja hi és tot carregat. Es comença a dalt, i en arribar es torna on s'era.
      window.history.pushState(null, "", to.href);
      window.scrollTo(0, 0);
    } else this.env.push(to.href);
  }
  /** Ha canviat la pantalla de sota (AppShell, abans que es pinti). */
  arrived() {
    if (!this.pager) return;
    if (this.env.here() !== this.target) { if (!this.env.here()) this.cancel(); return; }
    // La capa ja fa la transició: que la pàgina no en faci una altra.
    const page = this.main.firstElementChild as HTMLElement | null, key = this.target!;
    if (page) page.style.animation = "none";
    const look = (n: number) => {
      if (this.target !== key || !this.pager) return;
      // Amb mala cobertura pot arribar a trossos: s'espera que hi hagi alguna cosa.
      if (n > 0 || (this.main.firstElementChild?.getBoundingClientRect().height || 0) < 60) { requestAnimationFrame(() => look(n - 1)); return; }
      const y = this.snaps.get(key)?.y;
      if (y !== undefined) window.scrollTo(0, y); // també a dalt de tot: la portada mou la pàgina quan es posa
      this.ready = true;
      if (this.shaped.has(key)) this.reveal(key);
      this.finish();
    };
    look(2);
  }
  // La que es veia en gris s'omple amb el contingut, sense esperar que acabi el moviment.
  private reveal(key: MainTab) {
    const pane = this.panes.get(key);
    this.shaped.delete(key);
    if (!pane || !this.pager?.anim) return;
    const old = pane.firstElementChild as HTMLElement | null, s = this.snap();
    this.fill(pane, s);
    if (old) { pane.append(old); old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).onfinish = () => old.remove(); }
  }
  private finish() {
    const p = this.pager;
    if (!p || p.anim || p.held || !this.ready || this.open[p.goal].key !== this.target) return;
    this.pager = null; this.last = null;
    this.box.style.pointerEvents = "none";
    const a = this.box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120 });
    a.onfinish = () => { this.clear(); };
    a.oncancel = () => { this.box.style.pointerEvents = ""; };
    const at = this.target!;
    this.paints.forEach((f) => f(at, at, 0));
  }
  private clear() { this.box.hidden = true; this.box.style.pointerEvents = ""; this.box.replaceChildren(); this.panes.clear(); this.shaped.clear(); }
  /** Deixar-ho estar: s'ha anat a un altre lloc per una altra banda. */
  cancel() { this.pager?.stop(); this.pager = null; this.last = null; this.target = null; this.clear(); }

  /** Tocar una pestanya del menú. Torna si se n'ocupa (si no, és un enllaç normal). */
  tap(key: MainTab): boolean {
    if (!this.pager) {
      const tabs = this.env.tabs(), from = this.env.within(), at = tabs.findIndex((t) => t.key === from);
      if (at < 0 || from === key || !tabs.some((t) => t.key === key) || document.querySelector(OVER)) return false;
      this.start(tabs, at, this.env.here() === from);
    }
    const i = this.open.findIndex((t) => t.key === key);
    if (i < 0) return false;
    this.pager!.go(i, wide());
    return true;
  }

  // ---- Els gestos ----
  private touches() {
    let x0 = 0, y0 = 0, base = 0, on: "" | "wait" | "side" = "", pts: [number, number][] = [];
    const mine = (e: Event) => { const t = e.target as Node; return this.box.contains(t) || this.main.contains(t); };
    this.listen(this.col, "touchstart", (e: TouchEvent) => {
      const t = e.touches[0];
      if (on === "side" && e.touches.length > 1) { on = ""; this.pager?.drop(0); return; }
      on = "";
      if (e.touches.length !== 1 || t.clientX < EDGE || !mine(e) || (!this.pager && (!this.env.here() || taken(e.target, this.main, true)))) return;
      x0 = t.clientX; y0 = t.clientY; pts = [[e.timeStamp, x0]]; on = "wait";
      if (this.pager?.anim) this.pager.grab(); // a mig moviment: s'atura sota el dit
    }, { passive: true });
    this.listen(this.col, "touchmove", (e: TouchEvent) => {
      if (!on) return;
      const t = e.touches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      if (on === "wait") {
        if (Math.abs(dx) < 9 && Math.abs(dy) < 9) return;
        // Si algú altre ja se n'ocupa (arrossegar una persona a la seva plaça), no.
        const p = Math.abs(dx) < Math.abs(dy) * 1.5 || !e.cancelable || e.defaultPrevented ? null : this.begin();
        if (!p) { on = ""; if (this.pager?.held) this.pager.let(); return; }
        on = "side"; base = x0 + Math.sign(dx) * 9;
        if (!p.held) p.grab();
      }
      if (e.cancelable) e.preventDefault();
      pts.push([e.timeStamp, t.clientX]);
      if (pts.length > 8) pts.shift();
      this.pager?.drag((base - t.clientX) / this.box.clientWidth);
    }, { passive: false });
    const end = (e: TouchEvent) => {
      const was = on, p = this.pager;
      on = "";
      if (!p?.held || !was) return;
      if (was === "wait") { p.let(); return; }
      const a = pts.find((q) => e.timeStamp - q[0] < 90) || pts[pts.length - 1], z = pts[pts.length - 1];
      p.drop(e.type === "touchcancel" ? 0 : (a[1] - z[1]) / Math.max(1, e.timeStamp - a[0]) / this.box.clientWidth);
    };
    this.listen(this.col, "touchend", end);
    this.listen(this.col, "touchcancel", end);

    let lane = 0; // el gest en curs ja s'ha mirat: 1, nostre; -1, d'un altre
    let still = 0;
    this.listen(this.col, "wheel", (e: WheelEvent) => {
      if (e.ctrlKey || e.shiftKey || !mine(e)) return;
      window.clearTimeout(still);
      still = window.setTimeout(() => { lane = 0; }, 140);
      if (!lane) lane = this.pager || (this.env.here() && !taken(e.target, this.main, false)) ? 1 : -1;
      if (lane < 0) return;
      const k = e.deltaMode ? 16 : 1;
      if (this.wheel.event(e.deltaX * k, e.deltaY * k, e.timeStamp)) e.preventDefault();
    }, { passive: false });
  }
}
