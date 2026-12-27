// Les formacions: en files corbades o lliures, i com es desen i es tornen a obrir.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./support/app.mjs";

const { arc, freeSize, guessRows, layFormation, layRows, layTags, moveTo, placeLabels, rowsOf, slotLabel, slotsFromRows, snapRows, SMALL_STAGE, wrapTag } = await load("lib/formation-layout.ts");
const { INSTRUMENT_ICON_CHOICES, instrumentIconFit, instrumentIconFor } = await load("lib/tags.ts");
const row = (bend, ...ids) => ({ bend, items: ids.map((id) => ({ id, instrument: "Tible" })) });
const ids = (rows) => rows.map((r) => r.items.map((i) => i.id).join(""));
const phone = { w: 336, h: 380 }, many = (n, p) => Array.from({ length: n }, (_, i) => p + i);

test("una fila recta és recta, i corbada porta les puntes cap al públic", () => {
  const flat = layRows([row(0, "a", "b", "c")], phone).at, bent = layRows([row(1, "a", "b", "c")], phone).at;
  assert.equal(flat.a.y, flat.b.y);
  assert.ok(bent.a.y > bent.b.y && Math.abs(bent.a.y - bent.c.y) < 1e-9);
  assert.equal(bent.b.x, 50);
});

test("la fila de davant queda més a prop del públic que la de darrere", () => {
  const { at } = layRows([row(0.5, "a", "b"), row(0.5, "c", "d")], phone);
  assert.ok(at.a.y > at.c.y);
});

test("una orquestra gran cap sencera a l'escenari i ningú no en tapa un altre", () => {
  for (const box of [phone, SMALL_STAGE, { w: 960, h: 620 }]) for (const bend of [0, 0.5, 1]) {
    const rows = [9, 11, 8, 8].map((n, i) => row(bend, ...many(n, "abcd"[i]))), { at, size } = layRows(rows, box), all = Object.values(at);
    all.forEach((p) => assert.ok(p.x >= 5 && p.x <= 95 && p.y >= 5 && p.y <= 92, JSON.stringify(p)));
    rows.forEach((r) => r.items.slice(1).forEach((it, i) => assert.ok(((at[it.id].x - at[r.items[i].id].x) / 100) * box.w >= size)));
  }
});

test("desar i tornar a obrir deixa les mateixes files, corbes i places", () => {
  const rows = [row(0.35, "a", "b", "c"), row(0), row(0.8, "d", "e")], back = rowsOf(slotsFromRows(rows));
  assert.deepEqual(ids(back), ["abc", "de"]); // una fila buida no es desa
  assert.deepEqual(back.map((r) => r.bend), [0.35, 0.8]);
});

test("les formacions d'abans, sense files, continuen on eren", () => {
  const old = [{ id: "a", instrument: "Veu", x: 50, y: 68 }, { id: "b", instrument: "Baix", x: 28.4, y: 40 }];
  assert.equal(rowsOf(old), null);
  assert.deepEqual(layFormation(old, phone).at, { a: { x: 50, y: 68 }, b: { x: 28.4, y: 40 } });
  assert.equal(rowsOf([]), null);
  assert.equal(rowsOf([{ ...old[0], row: 0, bend: 0 }, old[1]]), null);
});

test("una colla lliure molt junta s'eixampla sense canviar l'ordre ni sortir de l'escenari", () => {
  const line = [29.6, 39.6, 50, 59, 68].map((x, i) => ({ id: "p" + i, instrument: "Gralla dolça", x, y: 45 - i * 0.2 })), { at, size } = layFormation(line, phone);
  const xs = line.map((s) => at[s.id].x);
  assert.ok(xs[0] >= 9 - 1e-9 && xs[4] <= 91 + 1e-9 && size > 40);
  xs.slice(1).forEach((x, i) => assert.ok(((x - xs[i]) / 100) * phone.w > 45));
  const wide = layFormation(line, { w: 1000, h: 440 }).at; // on ja hi caben, no es mou res
  line.forEach((s) => assert.deepEqual(wide[s.id], { x: s.x, y: s.y }));
  assert.deepEqual(layFormation([{ id: "a", instrument: "Veu", x: 50, y: 50 }], phone).at, { a: { x: 50, y: 50 } });
  const pile = layFormation([{ ...line[0], x: 97, y: 5 }, { ...line[1], x: 96, y: 5 }], phone).at;
  Object.values(pile).forEach((p) => assert.ok(p.x <= 91 && p.x >= 9 && p.y >= 14));
});

test("en passar de lliure a files, van junts els que són a la mateixa alçada", () => {
  const s = (id, x, y) => ({ id, instrument: "Veu", x, y });
  assert.deepEqual(ids(guessRows([s("a", 70, 66), s("b", 20, 68), s("c", 50, 14), s("d", 30, 40), s("e", 60, 43)])), ["ba", "de", "c"]);
  assert.equal(guessRows([]).length, 1);
  assert.ok(guessRows(Array.from({ length: 9 }, (_, i) => s("p" + i, 50, 5 + i * 10))).length <= 6);
});

test("arrossegar algú el posa entre els que té al costat, a la seva fila o a una altra", () => {
  const rows = [row(0.5, "a", "b", "c"), row(0.5, "d", "e")], { at } = layRows(rows, phone);
  assert.deepEqual(ids(moveTo(rows, "a", { x: 95, y: at.c.y }, phone).rows), ["bca", "de"]);
  const up = moveTo(rows, "b", { x: 50, y: at.d.y }, phone);
  assert.deepEqual([ids(up.rows), up.row], [["ac", "dbe"], 1]);
  assert.equal(moveTo(rows, "zz", { x: 5, y: 5 }, phone).rows, rows);
});

test("tornar a files després d'una estona en lliure no perd ningú ni les corbes", () => {
  const rows = [row(0.2, "a", "b"), row(0.9, "c", "d")], { at } = layRows(rows, phone);
  const back = snapRows(rows, { ...at, a: { x: 90, y: at.c.y } }, phone);
  assert.deepEqual(ids(back), ["b", "cda"]);
  assert.deepEqual(back.map((r) => r.bend), [0.2, 0.9]);
});

test("els noms no es tapen entre ells; el que no hi cap s'escurça o no surt", () => {
  const at = [{ x: 20, y: 50 }, { x: 34, y: 50 }], one = (extra) => at.map((p, i) => ({ key: "k" + i, texts: ["Montserrat"], at: [p], ...extra }));
  assert.equal(placeLabels(one({}), at, 40, phone).length, 1);
  assert.equal(placeLabels(one({ always: true }), at, 40, phone).length, 2);
  assert.deepEqual(placeLabels(at.map((p, i) => ({ key: "k" + i, texts: ["Montserrat", "Mo."], at: [p] })), at, 40, phone).map((l) => l.text), ["Montserrat", "Mo."].slice(0, 2));
  assert.ok(freeSize(at, phone) < 45);
  assert.match(arc(layRows([row(1, "a", "b")], phone).rows[0]), /^M[\d.]+ [\d.]+Q50 [\d.-]+ [\d.]+ [\d.]+$/);
});

test("el nom d'una colla («×2», «×3») va al punt mig de tots, també en una fila corbada", () => {
  for (const box of [phone, SMALL_STAGE, { w: 900, h: 560 }]) for (const bend of [0, 0.5, 1]) for (const runs of [[2, 1, 1, 2], [1, 2, 2], [3, 3], [2, 3], [5]]) {
    let k = 0;
    const colles = runs.map((n) => Array.from({ length: n }, () => "m" + k++)), lay = layRows([row(bend, ...colles.flat())], box), discs = Object.values(lay.at);
    const groups = colles.map((c, i) => ({ key: "c" + i, texts: ["Trompeta" + (c.length > 1 ? " ×" + c.length : "")], at: c.map((id) => lay.at[id]), above: true })), out = placeLabels(groups, discs, lay.size, box);
    assert.equal(out.length, groups.length);
    out.forEach((l) => {
      const at = groups.find((g) => g.key === l.key).at, half = ((l.text.length * 6) / 2 / box.w) * 100;
      assert.ok(Math.abs(l.x - Math.min(99 - half, Math.max(1 + half, at.reduce((n, p) => n + p.x, 0) / at.length))) < 1e-9, JSON.stringify([box.w, bend, runs, l]));
    });
  }
});

test("a la convocatòria, cada plaça porta l'instrument, amb número només si n'hi ha més d'un", () => {
  const slots = ["Trompeta", "Trombó", "trompeta", "Gralla dolça", "Gralla dolça"].map((instrument, i) => ({ id: "s" + i, instrument }));
  assert.deepEqual(slots.map((s) => slotLabel(slots, s)), ["Trompeta 1", "Trombó", "trompeta 2", "Gralla dolça 1", "Gralla dolça 2"]);
  // Es parteix entre paraules, mai per dins, i el número no es queda sol.
  assert.deepEqual(wrapTag("Flauta travessera 2", 20), ["Flauta", "travessera 2"]);
  assert.deepEqual(wrapTag("Flauta travessera 2", 200), ["Flauta travessera 2"]);
});

// Dibuixa les plaques com la pantalla: primer amb el lloc que hi ha i, després, amb l'escenari que demana.
const tagged = (slots, base) => {
  const tags = Object.fromEntries(slots.map((s, i) => [s.id, { what: slotLabel(slots, s), name: ["Laia P.", "Montserrat R.", "Lliure", "Oriol C."][i % 4] }]));
  let box = base, lay;
  for (let i = 0; i < 4; i++) { lay = layTags(slots, tags, box, base); box = { w: Math.max(base.w, lay.need.w), h: Math.max(base.h, lay.need.h) }; }
  assert.ok(lay.need.w <= box.w && lay.need.h <= box.h);
  const px = (t, n) => t.length * n * 0.5; // per sota del que ocupen, perquè només falli si es tapen de debò
  return { box, lay, plates: slots.map((s) => {
    const p = lay.at[s.id], t = lay.tags[s.id], x = (p.x / 100) * box.w, y = (p.y / 100) * box.h, w = Math.max(px(t.name, 11), ...t.lines.map((l) => px(l, 10)));
    assert.equal(t.lines.join(" "), tags[s.id].what);
    return { id: s.id, disc: [x - lay.size / 2, y - lay.size / 2, x + lay.size / 2, y + lay.size / 2], tag: [x + t.shift - w / 2, y + lay.size / 2 + 3, x + t.shift + w / 2, y + lay.size / 2 + 3 + 13 * (t.lines.length + 1)] };
  }) };
};
const cross = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
function clear({ box, plates }) {
  plates.forEach((a, i) => {
    assert.ok(a.tag[0] >= 0 && a.tag[2] <= box.w && a.tag[3] <= box.h && a.disc[1] >= 0, a.id + " surt de l'escenari");
    plates.forEach((b, j) => { if (i !== j) { assert.ok(!cross(a.tag, b.disc), `${a.id} tapa la icona ${b.id}`); assert.ok(!cross(a.tag, b.tag), `${a.id} tapa el nom ${b.id}`); } });
  });
}

test("les plaques de sota les icones no es tapen, amb una fila o amb una orquestra, corbes o rectes", () => {
  const of = (bend, sizes, names) => { let n = 0; return slotsFromRows(sizes.map((k) => ({ bend, items: Array.from({ length: k }, () => ({ id: "s" + n, instrument: names[n++ % names.length] })) }))); };
  for (const base of [{ w: 332, h: 370 }, { w: 372, h: 370 }, { w: 852, h: 440 }]) for (const bend of [0, 0.5, 1])
    for (const sizes of [[1], [5], [5, 6], [2, 9], [9, 11, 8, 8]]) clear(tagged(of(bend, sizes, ["Trompeta", "Flauta travessera", "Contrafagot", "Tible", "Guitarra elèctrica"]), base));
  // Una cobla de sis en una fila hi cap sencera en un mòbil corrent, sense desplaçar-la.
  assert.equal(tagged(of(0.5, [5, 6], ["Tible", "Tible", "Tenora", "Trombó", "Fiscorn"]), { w: 372, h: 370 }).box.w, 372);
});

test("les plaques tampoc no es tapen en una col·locació lliure molt junta", () => {
  const line = [29.6, 39.6, 50, 59, 68].map((x, i) => ({ id: "p" + i, instrument: "Gralla dolça", x, y: 45 - i * 0.2 }));
  const two = [...line, { id: "q0", instrument: "Contrabaix", x: 40, y: 58 }, { id: "q1", instrument: "Bateria", x: 60, y: 58 }];
  for (const base of [{ w: 372, h: 370 }, { w: 852, h: 440 }]) { clear(tagged(line, base)); clear(tagged(two, base)); }
});

test("cada icona sap com encaixa a la rodona, i les tallades són quadrades", () => {
  const fit = (name) => instrumentIconFit(instrumentIconFor(name));
  assert.deepEqual(["Gralla seca", "Trombó", "Violí", "Corneta", "Bateria", "Un que no existeix"].map(fit), ["cut", "cut", "tip", "tip", "flat", "flat"]);
  for (const { file } of INSTRUMENT_ICON_CHOICES) {
    const png = readFileSync("public/instruments/" + file);
    if (instrumentIconFit("/instruments/" + file) === "cut") assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [160, 160], file);
  }
});
