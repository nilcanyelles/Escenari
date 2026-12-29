// Com avança una partitura (src/lib/score-layout.ts): en cap mida de pantalla no se
// salta res, no queda cap pentagrama tallat i en girar l'aparell no es perd el lloc.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

const M = await load("lib/score-layout.ts");

// Pàgines inventades: `n` línies ben repartides, cada una amb `staves` pentagrames units.
const page = (n, { w = 595, h = 842, staves = 0, end = 0.95 } = {}) => {
  const from = 0.12, tall = (end - from) / n;
  return { w, h, lines: Array.from({ length: n }, (_, i) => {
    const a = from + i * tall, b = a + tall * 0.94, part = (b - a) / (staves || 1);
    return { a, b, ...(staves && { staves: Array.from({ length: staves }, (_, k) => [a + k * part, a + (k + 1) * part]) }) };
  }) };
};
const wide = { w: 842, h: 595 };
const SCORES = {
  "una pàgina": [page(10)],
  "tres pàgines": [page(9), page(11), page(3, { end: 0.4 })],
  "banda": [page(3, { staves: 5 }), page(3, { staves: 5 }), page(1, { staves: 5, end: 0.36 })],
  "apaïsada": [page(5, wide)],
  "dues d'apaïsades": [page(2, { ...wide, staves: 3 }), page(2, { ...wide, staves: 3 })],
};
const SCREENS = {
  "mòbil dret": [390, 844, true], "mòbil petit": [360, 640, true], "mòbil girat": [844, 390, true],
  "tauleta dreta": [820, 1180, false], "tauleta girada": [1180, 820, false], ordinador: [1440, 800, false],
};
const score = (pages, screen, format = 0) => { const [w, h, phone] = SCREENS[screen]; return { pages, screen: { w, h, phone }, format }; };

// El que es veu: les línies senceres i les que quedarien a mitges sense tapar.
function seen(sc, at) {
  const H = sc.screen.h, look = M.lookOf(sc, at), covers = M.coversAt(sc, at), whole = [], cut = [];
  for (const l of M.linesIn(sc, look.boxes)) {
    const g = look.boxes.find((b) => b.p === l.p), music = l.k ? l.a : g.y + sc.pages[l.p].lines[0].a * g.h; // el títol es pot tallar
    const a = Math.max(music, at.y), b = Math.min(l.b, at.y + H);
    if (b - a <= 1.5 || Math.min(g.x + g.w, at.x + sc.screen.w) - Math.max(g.x, at.x) < Math.min(g.w, sc.screen.w) * 0.9) continue;
    const hidden = covers.filter((c) => c.p === l.p).reduce((n, c) => n + Math.max(0, Math.min(b, g.y + c.top + c.height) - Math.max(a, g.y + c.top)), 0);
    if (hidden > b - a - 3) continue;
    if (music >= at.y - 2 && l.b <= at.y + H + 2 && hidden < 2) { whole.push(`${l.p}.${l.k}`); continue; }
    // D'un sistema en pot faltar un pentagrama, si és l'únic i no se'n veu cap tros.
    const staves = (Number.isInteger(l.k) && sc.pages[l.p].lines[l.k].staves) || [], states = staves.map(([p, q]) => {
      const from = g.y + p * g.h, to = g.y + q * g.h, all = to - from;
      const open = Math.min(to, at.y + H) - Math.max(from, at.y) - covers.filter((c) => c.p === l.p).reduce((n, c) => n + Math.max(0, Math.min(to, at.y + H, g.y + c.top + c.height) - Math.max(from, at.y, g.y + c.top)), 0);
      return open > all - 3 ? "sencer" : open < 3 ? "amagat" : "tallat";
    });
    if (states.length > 1 && !states.includes("tallat") && states.filter((x) => x === "amagat").length === 1) continue;
    cut.push(`${l.p}.${l.k}`);
  }
  return { whole, cut };
}
function walk(sc, zoom, dir) {
  const spots = [];
  for (let at = M.enter(sc, zoom, dir); at; at = M.step(sc, at, dir)) { spots.push(at); assert.ok(spots.length < 150, "no s'acaba mai"); }
  return spots;
}

test("endavant i enrere, en totes les mides: ni tallats, ni saltats, ni encallats", () => {
  for (const [name, pages] of Object.entries(SCORES)) for (const screen of Object.keys(SCREENS)) for (const format of [0, 1, 2]) for (const zoom of [0.1, 0.7, 1, 1.3, 1.8, 2.7]) for (const dir of [1, -1]) {
    const sc = score(pages, screen, format), where = `${name}, ${screen}, format ${format}, ×${zoom}, ${dir > 0 ? "endavant" : "enrere"}`, all = new Set(), had = new Set();
    // Les línies que hi ha, tal com surten a aquesta mida (un sistema massa alt va per pentagrames).
    walk(sc, zoom, 1).forEach((at) => M.linesIn(sc, M.lookOf(sc, at).boxes).forEach((l) => { if (l.b - l.a <= sc.screen.h - 2) all.add(`${l.p}.${l.k}`); }));
    walk(sc, zoom, dir).forEach((at, i) => {
      const { whole, cut } = seen(sc, at);
      assert.deepEqual(cut, [], `${where}, pas ${i}: tallat`);
      assert.ok(whole.length, `${where}, pas ${i}: no s'hi veu res`);
      whole.forEach((x) => had.add(x));
    });
    assert.deepEqual([...all].filter((x) => !had.has(x)), [], `${where}: saltat`);
  }
});

test("en passar, els sistemes queden centrats i cap que hi cabria sencer no queda amagat", () => {
  let steps = 0;
  for (const [name, pages] of Object.entries(SCORES)) for (const screen of Object.keys(SCREENS)) for (const format of [0, 1]) for (const zoom of [1, 1.3, 1.8]) for (const dir of [1, -1]) {
    const sc = score(pages, screen, format), H = sc.screen.h;
    walk(sc, zoom, dir).slice(1).forEach((at, i) => {
      // Pujant, el primer de la pàgina compta des del pentagrama, sense el títol.
      const look = M.lookOf(sc, at), raw = M.linesIn(sc, look.boxes), lines = raw.map((l) => (dir > 0 ? l : { ...l, a: l.s })), { whole } = seen(sc, at);
      if (look.boxes.length > 1 && look.boxes[1].y < look.boxes[0].y + look.boxes[0].h || look.boxes.some((b) => b.h <= H + 2)) return;
      const first = lines.findIndex((l) => `${l.p}.${l.k}` === whole[0]), last = first + whole.length - 1, where = `${name}, ${screen}, format ${format}, ×${zoom}, ${dir}, pas ${i + 1}`;
      if (first > 0) assert.ok(lines[last].b - lines[first - 1].a > H - 3, `${where}: el de dalt hi cabia`);
      if (last < lines.length - 1) assert.ok(lines[last + 1].b - lines[first].a > H - 3, `${where}: el de baix hi cabia`);
      const y = ((lines[last].b - raw[first].a <= H - 2 ? raw : lines)[first].a + lines[last].b - H) / 2;
      assert.ok(Math.abs(at.y - Math.max(0, Math.min(y, look.height - H))) < 6, `${where}: descentrat`);
      steps++;
    });
  }
  assert.ok(steps > 100);
  // Cinc sistemes i tres a la vista: en avançar es repeteix el tercer, sencer, amb els dos que falten.
  const five = score([page(5, { staves: 3, end: 0.93 })], "ordinador", 1), zoom = 800 / (M.lookOf(five, M.START).boxes[0].h * 0.6);
  const [one, two, more] = walk(five, zoom, 1);
  assert.deepEqual(seen(five, one).whole, ["0.0", "0.1", "0.2"]);
  assert.deepEqual(seen(five, two).whole, ["0.2", "0.3", "0.4"]);
  assert.equal(more, undefined);
  // Tirant enrere no puja fins al títol si això en tallaria un de baix; i el pas següent ja és una altra pàgina.
  const ten = score([page(10), page(10)], "ordinador", 1), back = walk(ten, 1, -1);
  assert.deepEqual(back.map((at) => seen(ten, at).whole.length), [6, 6, 6, 6]);
  assert.ok(back[3].y > 0);
  assert.equal(M.step(ten, back[3], -1), null);
});

test("al mòbil dret, les pàgines van una sota l'altra i cada pas en porta una de centrada", () => {
  const sc = score(SCORES["tres pàgines"], "mòbil dret"), spots = walk(sc, 1, 1), look = M.lookOf(sc, spots[0]);
  assert.equal(look.kind, "strip");
  assert.deepEqual(spots.map((s) => s.reading), [0, 1, 2]);
  spots.forEach((s, i) => assert.ok(Math.abs(s.y + 844 / 2 - (look.boxes[i].y + look.boxes[i].h / 2)) < 1));
});

test("de dues en dues quan hi caben, i triar-ho canvia només el que es pot canviar", () => {
  const at = (n, screen, format) => M.lookOf(score(SCORES[n], screen, format), M.START).kind;
  assert.equal(at("tres pàgines", "ordinador", 0), "two");
  assert.equal(at("tres pàgines", "ordinador", 1), "strip");
  assert.deepEqual(walk(score(SCORES["tres pàgines"], "tauleta girada"), 1, 1).map((s) => s.turn), [0, 2]);
  assert.equal(at("dues d'apaïsades", "tauleta dreta", 2), "two"); // una a sobre de l'altra
  for (const s of ["mòbil dret", "mòbil girat"]) assert.equal(M.canChoose(score(SCORES["tres pàgines"], s)), false);
  assert.equal(M.canChoose(score(SCORES["una pàgina"], "tauleta girada")), true); // sencera o ampla
  assert.equal(M.canChoose(score(SCORES["apaïsada"], "ordinador")), false);
});

test("en girar l'aparell, el pentagrama que es llegia continua a la vista", () => {
  for (const [name, pages] of Object.entries(SCORES)) for (const from of Object.keys(SCREENS)) for (const to of Object.keys(SCREENS)) for (const steps of [0, 1, 3]) {
    const a = score(pages, from), b = score(pages, to); let at = M.enter(a);
    for (let i = 0; i < steps; i++) at = M.step(a, at, 1) || at;
    const page = (l) => l.split(".")[0], line = (l) => Math.floor(l.split(".").slice(1).join(".")), next = M.resettle(a, at, b), look = M.lookOf(b, next);
    const first = seen(a, at).whole.find((l) => +page(l) === at.reading), now = seen(b, next);
    assert.ok(now.whole.some((l) => page(l) === page(first) && line(l) === line(first)), `${name}, ${from} → ${to}, pas ${steps}: ${first} no és a ${now.whole}`);
    assert.deepEqual(now.cut, []);
    assert.ok(next.y >= 0 && next.y <= look.height - b.screen.h + 1 && next.x >= 0 && next.x <= look.width - b.screen.w + 1);
  }
});

test("ampliant amb els dits, el punt de sota els dits no es mou; amb els botons, es queda a la pàgina", () => {
  const sc = score(SCORES["tres pàgines"], "mòbil dret"), at = M.step(sc, M.enter(sc), 1), under = (s) => { const g = M.lookOf(sc, s).boxes[1]; return [(195 + s.x - g.x) / g.w, (300 + s.y - g.y) / g.h]; };
  const big = M.zoomAt(sc, at, 2.2, 195, 300);
  under(at).forEach((v, i) => assert.ok(Math.abs(v - under(big)[i]) < 0.005));
  assert.deepEqual(M.coversAt(sc, big), []); // a mà no es tapa res
  assert.equal(M.zoomAt(sc, at, 9, 10, 10).zoom, M.MAX_ZOOM);
  const two = score(SCORES["tres pàgines"], "ordinador"), back = M.step(two, M.step(two, M.enter(two), 1), -1);
  assert.equal([1.25, 1.5, 1.9].reduce((s, z) => M.zoomStep(two, s, z), back).reading, 0);
});

test("es pot allunyar fins a veure la pàgina sencera, i en girar l'aparell continua sencera", () => {
  const pages = SCORES["tres pàgines"], turned = score(pages, "mòbil girat"), whole = M.zoomAt(turned, M.enter(turned), 0.05, 400, 200);
  const box = (sc, at) => M.lookOf(sc, at).boxes[0];
  assert.equal(whole.zoom, M.minZoom(turned));
  assert.ok(box(turned, whole).h <= 390 && box(turned, whole).h > 385);
  assert.deepEqual(walk(turned, whole.zoom, 1).map((s) => s.reading), [0, 1, 2]); // cada pas, una pàgina
  const upright = score(pages, "mòbil dret"), back = M.resettle(turned, whole, upright);
  assert.equal(back.zoom, 1); // dret ja hi cap sencera
  assert.equal(M.enter(upright, whole.zoom).zoom, 1);
  assert.equal(M.zoomAt(turned, whole, 0.98, 400, 200).zoom, 1);
});

test("els botons d'ampliar van de 5 en 5, amunt i avall", () => {
  const tens = (z, dir, n) => Array.from({ length: n }, () => Math.round((z = M.zoomNotch(z, dir)) * 100));
  assert.deepEqual(tens(1, 1, 5), [105, 110, 115, 120, 125]);
  assert.deepEqual(tens(1.25, -1, 5), [120, 115, 110, 105, 100]);
  assert.deepEqual([M.zoomNotch(1.12, 1), M.zoomNotch(1.12, -1)], [1.15, 1.1]);
  const sc = score(SCORES["tres pàgines"], "ordinador", 1), up = M.zoomStep(sc, M.enter(sc), 1.05);
  assert.equal(up.zoom, 1.05);
  assert.equal(M.zoomStep(sc, up, 1).zoom, 1);
});

test("sense saber on són els pentagrames, avança a trossos fins al final i no tapa res", () => {
  const pages = SCORES["tres pàgines"].map((p) => ({ ...p, lines: null }));
  for (const screen of Object.keys(SCREENS)) {
    const sc = score(pages, screen), spots = walk(sc, 1, 1);
    spots.forEach((s) => assert.deepEqual(M.coversAt(sc, s), []));
    assert.ok(M.isEnd(sc, spots[spots.length - 1]));
  }
});

test("el scroll, amb dues pàgines, llegeix una, l'altra, passa de full i s'atura al final", () => {
  const sc = score(SCORES["tres pàgines"], "ordinador"), read = []; let at = M.enter(sc);
  while (at) { read.push([at.turn, at.reading]); at = M.readOn(sc, at); }
  assert.deepEqual(read, [[0, 0], [0, 1], [2, 2]]);
  assert.equal(M.readShare(sc, M.enter(sc), 0), 0);
});
test("dues pàgines es veuen sempre senceres, i ampliar-les en deixa una", () => {
  const pages = SCORES["tres pàgines"];
  for (const screen of ["ordinador", "tauleta girada"]) {
    const sc = score(pages, screen, 2), at = M.enter(sc, 1.7), look = M.lookOf(sc, at), left = look.boxes[0], right = look.boxes[1];
    assert.deepEqual([look.kind, at.zoom], ["two", 1]);
    assert.ok(look.width <= sc.screen.w + 1 && look.height <= sc.screen.h + 1);
    assert.equal(M.zoomAt(sc, at, 0.6, 300, 300), at); // reduir-les no fa res
    // Amb els dits: sota el dit, el mateix punt de la mateixa pàgina, i a la mida del gest.
    const x = right.x + right.w / 2, y = right.y + right.h * 0.4, big = M.zoomAt(sc, at, 1.6, x, y), one = M.forZoom(sc, at, 1.6), box = M.lookOf(one, big).boxes.find((b) => b.p === 1);
    assert.equal(one.format, 1);
    assert.equal(big.reading, 1);
    assert.ok(Math.abs(box.w - right.w * 1.6) < 1, `${box.w} ${right.w}`);
    assert.ok(Math.abs((big.y + y - box.y) / box.h - 0.4) < 0.01);
    // Amb el botó: una pàgina, més gran que abans; i el − no fa res.
    const plus = M.zoomPress(sc, at, 1);
    assert.equal(plus.score.format, 1);
    assert.ok(M.lookOf(plus.score, plus.at).boxes[0].w > left.w * 1.02);
    assert.equal(M.zoomPress(sc, at, -1).at, at);
  }
});
test("de la pàgina sencera, el botó + sempre amplia", () => {
  for (const screen of Object.keys(SCREENS)) for (const pages of Object.values(SCORES)) {
    const sc = score(pages, screen, 1), at = M.enter(sc, 0);
    assert.equal(at.zoom, M.minZoom(sc));
    assert.ok(M.zoomPress(sc, at, 1).at.zoom > at.zoom, screen);
  }
});
