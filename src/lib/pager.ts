// El moviment entre pestanyes: dues pantalles enganxades que segueixen el dit, com dues
// pàgines. Aquí només hi ha els números; qui les pinta és components/shell/slides.ts.
//
// L i R són les dues que es veuen i f, on s'és entre l'una i l'altra (0 a 1). Anant a una
// pestanya de lluny, L i R són la de sortida i la d'arribada, sense les del mig (far).

export const SLIDE_MS = 260; // cap moviment de pantalla no passa de 300
const CALM_MS = 120;
const FLICK = 0.0007; // en pantalles per mil·lisegon: a partir d'aquí és un cop, i no cal arribar a la meitat

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** La corba: comença a la velocitat del dit (k, de 2 a 3) i acaba quieta, sense passar-se mai. */
export const glide = (k: number, s: number) => k * s + (3 - 2 * k) * s * s + (k - 2) * s * s * s;

export type Seen = { i: number; at: number }; // una pantalla i on és: 0, al seu lloc; 1, tota a la dreta
type Hooks = {
  draw(seen: Seen[], L: number, R: number, f: number): void;
  goal(i: number): void; // cap a on va, tan bon punt se sap
  rest(): void;          // s'ha aturat
  calm(): boolean;       // vol menys moviment
};
type Grip = { base: number; was: boolean; dir: number; g0: number };

export class Pager {
  L: number; R: number | null = null; f = 0; goal: number;
  short = false; // un toc a l'ordinador: transició curta, sense lliscar tota la pantalla
  anim: { a: number; b: number } | null = null;
  held = false;  // agafada amb el dit o amb el trackpad
  private far = false;
  private raf = 0;
  private grip: Grip | null = null;

  constructor(public n: number, at: number, private on: Hooks) { this.L = this.goal = at; }

  // Passar d'una parella de pantalles a la següent.
  private norm(): void {
    const { anim, grip } = this;
    if (this.f >= 1 && this.R !== null) {
      this.L = this.R; this.far = false; this.f -= 1; this.R = this.L + 1 < this.n ? this.L + 1 : null;
      if (anim) { anim.a -= 1; anim.b -= 1; }
      if (grip) grip.base -= 1;
      return this.norm();
    }
    if (this.f < 0 && this.L > 0 && !this.far) {
      this.R = this.L; this.L -= 1; this.f += 1;
      if (anim) { anim.a += 1; anim.b += 1; }
      if (grip) grip.base += 1;
      return this.norm();
    }
    if (this.f > 0 && this.R === null && this.L + 1 < this.n) this.R = this.L + 1;
  }
  draw() {
    this.norm();
    const { L, R, f } = this, seen: Seen[] = [{ i: L, at: -f }];
    if (R !== null && f > 0.0005) seen.push({ i: R, at: 1 - f });
    this.on.draw(seen, L, R ?? L, R === null ? clamp(f, -0.15, 0.15) : f);
  }
  stop() { cancelAnimationFrame(this.raf); this.anim = null; }
  /** On és, comptant les pestanyes. */
  pos() { return this.far && this.R !== null ? this.L + (this.R - this.L) * this.f : this.L + this.f; }

  private run(to: number, v: number) {
    this.stop();
    const from = this.f, d = to - from;
    const end = () => { this.f = Math.round(this.f); this.far = this.short = false; this.draw(); this.on.rest(); };
    if (Math.abs(d) < 0.001) { this.f = to; end(); return; }
    let ms = this.on.calm() ? CALM_MS : SLIDE_MS, k = (v * ms) / d;
    if (k > 3) { ms = Math.max(110, (ms * 3) / k); k = 3; }
    k = clamp(k, 2, 3);
    const an = (this.anim = { a: from, b: to }), t0 = performance.now();
    const step = (t: number) => {
      if (this.anim !== an) return;
      const s = clamp((t - t0) / ms, 0, 1);
      this.f = an.a + (an.b - an.a) * glide(k, s);
      if (s < 1) { this.draw(); this.raf = requestAnimationFrame(step); return; }
      this.f = Math.round(an.b); this.anim = null;
      end();
    };
    this.raf = requestAnimationFrame(step);
  }
  /** Anar a una pestanya, també a mig moviment. */
  go(i: number, short = false) {
    i = clamp(i, 0, this.n - 1);
    const { L, R, f } = this, from = f > 0.5 && R !== null ? R : L;
    this.goal = i; this.short = short; this.held = false; this.grip = null;
    if (i !== L && i !== R) {
      // Surt de la que es veu més, des d'on és.
      const x = from === R ? f - 1 : f;
      this.far = true;
      if (i > from) { this.L = from; this.R = i; this.f = clamp(x, 0, 0.9999); }
      else { this.L = i; this.R = from; this.f = clamp(1 + x, 0, 0.9999); }
    }
    this.on.goal(i);
    this.run(i === this.L ? 0 : 1, 0);
  }

  /** Agafar-la: s'atura on és i, des d'aquí, segueix el dit. */
  grab() {
    const was = !!this.anim;
    this.grip = { base: 0, was, dir: this.anim ? Math.sign(this.anim.b - this.f) : 0, g0: this.goal };
    this.stop();
    this.short = false; this.held = true;
    this.grip.base = this.f;
  }
  /** Quant s'ha mogut des que s'ha agafat, en pantalles (positiu, cap a la següent). */
  drag(d: number) {
    if (!this.grip) return;
    const { L, R } = this, last = R === null && L === this.n - 1;
    let f = this.grip.base + d;
    if ((f < 0 && L === 0) || (last && f > 0)) f /= 5; // resistència a la primera i a l'última
    if (this.far && f < 0 && L > 0) this.far = false;
    this.f = f;
    this.draw();
  }
  /** Moure-la una mica més (trackpad). */
  nudge(d: number) {
    const { L, R, f } = this;
    if ((L === 0 && f <= 0 && d < 0) || (R === null && L === this.n - 1 && f >= 0 && d > 0)) d *= Math.max(0, 0.2 - Math.abs(f) * 2);
    this.f += d;
    this.draw();
  }
  /** És a l'extrem i estira cap a fora. */
  get past() { return this.f < 0 || (this.R === null && this.f > 0); }

  /** Sense haver-la mogut: continua cap on anava. */
  let() { const g = this.grip; this.held = false; this.grip = null; if (g?.was) this.go(g.g0); }
  /** Deixar-la anar, a la velocitat que porta (pantalles per mil·lisegon). */
  drop(v: number, half = 0.5) {
    const g = this.grip;
    this.held = false; this.grip = null;
    if (!g) return;
    let to = 0;
    if (Math.abs(v) > FLICK) to = v > 0 && this.f >= 0 ? 1 : 0;
    else to = this.f > half ? 1 : 0;
    if (this.R === null) to = 0;
    // Dos cops seguits en el mateix sentit: dues pestanyes.
    const s = Math.sign(v);
    if (Math.abs(v) > FLICK && g.was && g.dir === s && !this.far) {
      const here = to ? this.R : this.L;
      if (s > 0 && here === g.g0 && this.R !== null && g.g0 < this.n - 1) to += 1;
      if (s < 0 && here === g.g0 && g.g0 > 0) to -= 1;
    }
    this.goal = to > 1 ? this.R! + 1 : to < 0 ? this.L - 1 : to ? this.R! : this.L;
    this.on.goal(this.goal);
    this.run(to, v);
  }
}

// Dos dits al trackpad (o un al Magic Mouse). El navegador no diu quan s'aixequen els dits i
// continua enviant la inèrcia, que només baixa: cada cop passa una sola pantalla, i la resta del
// gest no compta fins que ha afluixat i torna a pujar de debò, o va al revés.
export class WheelSwipe {
  private on: "" | "wait" | "no" | "side" | "done" = "";
  private sx = 0; private sy = 0; private from = 0; private t1 = 0; private dir = 0;
  private pts: [number, number][] = []; private last: number[] = [];
  private peak = 0; private low = 0; private up = 0; private back = 0;
  private timer = 0;

  /** «open»: comença a lliscar; torna el Pager, o null si aquí no es pot. */
  constructor(private o: { width(): number; open(): Pager | null; pager(): Pager | null }) {}

  /** Torna si el gest és nostre i el navegador no n'ha de fer res. */
  event(dx: number, dy: number, t: number): boolean {
    const a = Math.abs(dx), ours = a > Math.abs(dy) || this.on === "side" || this.on === "done";
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.rest(), this.on === "side" ? 110 : 140);
    if (this.on === "done" && Math.abs(dy) > a && Math.abs(dy) > 5) this.on = ""; // de seguida es pot baixar per la llista
    if (this.on === "done" && !this.fresh(dx, a, t)) return ours;
    if (!this.on) { this.on = "wait"; this.sx = this.sy = this.peak = 0; this.pts = []; }
    if (this.on === "no") return false;
    this.pts.push([t, dx]);
    if (this.pts.length > 5) this.pts.shift();
    if (this.on === "wait") {
      this.sx += dx; this.sy += dy;
      if (Math.abs(this.sx) < 5 && Math.abs(this.sy) < 5) return ours;
      const p = Math.abs(this.sx) < Math.abs(this.sy) * 1.3 ? null : this.o.open();
      if (!p) { this.on = "no"; return false; }
      this.on = "side";
      p.grab();
      this.from = p.pos();
    }
    const p = this.o.pager();
    if (!p) { this.on = "done"; this.mark(0, t); return true; }
    const w = this.o.width();
    p.nudge(dx / w);
    this.peak = Math.max(this.peak, a);
    if (p.past && a < this.peak * 0.6) { p.drop(0); this.mark(dx, t); return true; } // a l'extrem, torna de seguida
    const v = this.speed(), gone = p.pos() - this.from;
    if ((Math.abs(v) > 0.7 && Math.abs(gone) > 0.07) || Math.abs(gone) > 0.6) {
      const s = Math.abs(gone) > 0.6 ? Math.sign(gone) : Math.sign(v);
      p.drop(s * Math.max(FLICK * 1.15, Math.abs(v) / w));
      this.mark(s, t);
    }
    return true;
  }
  stop() { window.clearTimeout(this.timer); this.on = ""; }

  private mark(dir: number, t: number) { this.on = "done"; this.dir = Math.sign(dir) || 1; this.t1 = t; this.peak = this.low = this.up = this.back = 0; this.last = []; }
  private fresh(dx: number, a: number, t: number): boolean {
    this.last.push(dx);
    if (this.last.length > 3) this.last.shift();
    const m = Math.abs(this.last.reduce((q, x) => q + x, 0)) / this.last.length, fell = this.low < this.peak * 0.4;
    if (m >= this.peak && !fell) { this.peak = this.low = m; this.up = 0; }
    else if (m < this.low) { this.low = m; this.up = 0; }
    else if (m > this.low * 1.6 + 4) this.up++;
    this.back = dx * this.dir < 0 && a > 5 ? this.back + 1 : 0;
    if (t - this.t1 < 150 || !((fell && this.up > 1) || this.back > 2)) return false;
    this.on = "";
    return true;
  }
  private speed() {
    const { pts } = this;
    return pts.length < 2 ? 0 : pts.slice(1).reduce((q, p) => q + p[1], 0) / Math.max(8, pts[pts.length - 1][0] - pts[0][0]);
  }
  // Els dits aturats: amb una tercera part n'hi ha prou per passar.
  private rest() {
    const was = this.on, p = this.o.pager();
    this.on = "";
    if (was === "side" && p?.held) p.drop(0, p.pos() - this.from > 0 ? 0.3 : 0.7);
  }
}
