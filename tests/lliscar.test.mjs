import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

// Un rellotge de mentida: els fotogrames i les esperes corren quan ho diu la prova.
let now = 0, id = 0;
const frames = new Map(), waits = new Map();
globalThis.window = globalThis;
Object.defineProperty(globalThis, "performance", { value: { now: () => now }, configurable: true });
globalThis.requestAnimationFrame = (f) => { frames.set(++id, f); return id; };
globalThis.cancelAnimationFrame = (i) => { frames.delete(i); };
const realSet = globalThis.setTimeout, realClear = globalThis.clearTimeout;
const run = (ms) => {
  for (const end = now + ms; now < end;) {
    now += 4;
    for (const [i, w] of [...waits]) if (w.at <= now) { waits.delete(i); w.f(); }
    if (now % 16 === 0) { const all = [...frames.values()]; frames.clear(); all.forEach((f) => f(now)); }
  }
};
const fake = (fn) => async () => {
  globalThis.setTimeout = (f, ms = 0) => { waits.set(++id, { f, at: now + ms }); return id; };
  globalThis.clearTimeout = (i) => { waits.delete(i); };
  try { await fn(); } finally { globalThis.setTimeout = realSet; globalThis.clearTimeout = realClear; }
};

const { Pager, WheelSwipe, glide, SLIDE_MS } = await load("lib/pager.ts");
const make = (at, n = 5) => {
  const log = { seen: [], goals: [], rests: 0 };
  const p = new Pager(n, at, { draw: (s) => log.seen.push(s), goal: (i) => log.goals.push(i), rest: () => { log.rests++; }, calm: () => false });
  return [p, log];
};
const swipe = (p, by, v) => { p.grab(); for (let i = 1; i <= 5; i++) p.drag((by * i) / 5); p.drop(v); };

test("el moviment no passa mai de llarg i no dura més de 300 ms", () => {
  for (const k of [2, 2.5, 3]) for (let s = 0, was = 0; s <= 1; s += 0.01) { const g = glide(k, s); assert.ok(g >= was - 1e-9 && g <= 1 + 1e-9, `${k} ${s}`); was = g; }
  assert.ok(SLIDE_MS <= 300);
});

test("lliscar: un cop o més de mitja pantalla passa; si no, torna, i als extrems no se'n surt", fake(() => {
  for (const [at, by, v, to] of [[1, 0.2, 0.002, 2], [1, 0.3, 0, 1], [1, 0.6, 0, 2], [1, 0.6, -0.002, 1], [1, -0.2, -0.002, 0], [1, -0.3, 0, 1], [0, -0.8, -0.002, 0], [4, 0.8, 0.002, 4]]) {
    const [p, log] = make(at);
    swipe(p, by, v); run(400);
    assert.deepEqual([p.L, p.f, p.goal, log.rests], [to, 0, to, 1], `${at} ${by} ${v}`);
  }
}));

test("lliscar: no hi ha mai cap tros sense pantalla", fake(() => {
  const [p, log] = make(2);
  for (const [by, v, ms] of [[0.4, 0.003, 60], [0.5, 0.003, 90], [-0.7, -0.003, 40], [-0.2, 0, 120], [0.3, 0.003, 500]]) { swipe(p, by, v); run(ms); }
  for (const s of log.seen) assert.ok(s.length === 2 ? s[0].at <= 0 && Math.abs(s[1].at - s[0].at - 1) < 1e-9 : Math.abs(s[0].at) < 0.2, JSON.stringify(s));
}));

test("dos cops seguits passen dues pestanyes; agafar-la a mig moviment l'atura", fake(() => {
  const [p] = make(0);
  swipe(p, 0.3, 0.002); run(60); swipe(p, 0.3, 0.002); run(400);
  assert.equal(p.L, 2);
  swipe(p, 0.3, 0.002); run(60); p.grab(); const f = p.f; run(200);
  assert.equal(p.f, f);
  p.let(); run(400);
  assert.equal(p.L, 3);
}));

test("tocar una pestanya de lluny hi va directe, sense ensenyar les del mig", fake(() => {
  const [p, log] = make(0);
  p.go(4); run(400);
  assert.equal(p.L, 4);
  assert.deepEqual([...new Set(log.seen.flat().map((s) => s.i))].sort(), [0, 4]);
  p.go(1); run(80); p.go(3); run(400);
  assert.deepEqual([p.L, p.f], [3, 0]);
}));

test("al trackpad, cada cop passa una sola pantalla, per fort que sigui", fake(() => {
  let sd = 7; const rn = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  // Els dits (acceleren i afluixen) i després la inèrcia que hi afegeix el Mac.
  const stroke = (s, top, ms) => {
    const a = [], n = Math.round(ms / 16);
    for (let i = 1; i <= n; i++) a.push(Math.round(s * top * Math.sin(Math.PI * (0.08 + (0.72 * i) / n)) * (1 + (rn() - 0.5) * 0.35)));
    for (let v = top * 0.62; v > 0.8;) { v *= 0.945; a.push(Math.round(s * Math.max(1, v * (1 + (rn() - 0.5) * 0.35)))); }
    return a;
  };
  for (const top of [30, 60, 120, 200]) for (const ms of [120, 250, 400]) for (const width of [390, 1440]) {
    const [p, log] = make(2);
    const w = new WheelSwipe({ width: () => width, open: () => p, pager: () => p });
    const go = (ds) => { for (const d of ds) { w.event(d, 0, now); run(16); } };
    go(stroke(1, top, ms)); run(600);
    const one = p.L;
    assert.ok(one === 3 || (one === 2 && top <= 60 && width > 1000), `${top} ${ms} ${width}: ${one}`);
    go(stroke(-1, 120, 250)); run(600);
    assert.equal(p.L, one - 1);
    assert.equal(p.f, 0);
    assert.ok(log.rests >= 2);
  }
}));
