// Els pentagrames d'una pàgina (src/lib/score-lines.ts), buscats en fulls inventats:
// ratlles, notes, acords a sobre i lletra a sota, dibuixats punt a punt.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

const { findLines } = await load("lib/score-lines.ts");
const W = 1000, H = 1400, GAP = 9;

function sheet(w = W, h = H, paper = 255) {
  const data = new Uint8ClampedArray(w * h * 4).fill(paper);
  const dot = (x, y, v) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; };
  const box = (x, y, ww, hh, v = 0) => { for (let b = 0; b < hh; b++) for (let a = 0; a < ww; a++) dot(x + a, y + b, v); };
  const text = (x, y, n = 6, size = 14) => { for (let k = 0; k < n; k++) for (let a = 0; a < size * 0.6; a++) for (let b = 0; b < size; b++) if ((a + b) % 3) dot(x + k * size + a, y + b, 0); };
  return {
    img: { data, width: w, height: h }, box, text, dot,
    // Cinc ratlles des de dalt `y`, amb notes; `tort` n'inclina el dibuix (píxels per píxel).
    staff(y, { x = 80, to = w - 80, tort = 0 } = {}) {
      for (let l = 0; l < 5; l++) for (let a = x; a < to; a++) dot(a, y + l * GAP + (a - w / 2) * tort, 0);
      for (let a = x + 90; a < to; a += 70) box(a, y + ((a / 7) % 4) * GAP - 4 + (a - w / 2) * tort, 10, 8);
      return y + 4 * GAP;
    },
  };
}
const px = (lines, h = H) => lines.map((l) => [Math.round(l.a * h), Math.round(l.b * h)]);
const holds = ([a, b], from, to) => a <= from && b >= to - 1;

test("cada pentagrama, amb els seus acords i la seva lletra", () => {
  const s = sheet(), tops = [200, 420, 640, 860];
  s.text(350, 60, 14, 26); // el títol
  for (const y of tops) { for (let x = 120; x < 900; x += 190) s.text(x, y - 34, 2); s.staff(y); s.text(90, y + 60, 50); }
  const lines = px(findLines(s.img));
  assert.equal(lines.length, 4);
  tops.forEach((y, i) => assert.ok(holds(lines[i], y - 34, y + 74), `la ${i + 1}: ${lines[i]}`));
  lines.slice(1).forEach(([a], i) => assert.ok(a >= lines[i][1], "no es trepitgen"));
});

test("dues estrofes sota la mateixa música hi van totes dues", () => {
  const s = sheet(), tops = [200, 420, 640];
  for (const y of tops) { s.staff(y); s.text(90, y + 58, 50); s.text(90, y + 80, 50); s.text(200, y - 30, 2); }
  findLines(s.img).forEach((l, i) => assert.ok(holds(px([l])[0], tops[i] - 30, tops[i] + 94)));
});

test("els que van units (piano, banda) són una sola línia que sap els seus pentagrames", () => {
  const s = sheet();
  for (const y of [150, 520]) { for (let k = 0; k < 3; k++) s.staff(y + k * 90); s.box(80, y, 2, 180 + 4 * GAP); }
  const lines = findLines(s.img);
  assert.deepEqual(lines.map((l) => l.staves?.length), [3, 3]);
  const [a, b, c] = px(lines[0].staves.map(([x, y]) => ({ a: x, b: y })));
  assert.ok(holds(a, 150, 186) && holds(b, 240, 276) && holds(c, 330, 366) && a[1] <= b[0] && b[1] <= c[0]);
});

test("una última línia curta també hi és", () => {
  const s = sheet();
  s.staff(200); s.staff(400); s.staff(600, { to: 330 });
  assert.equal(findLines(s.img).length, 3);
});

test("un full escanejat una mica tort", () => {
  const s = sheet();
  for (const y of [200, 400, 600, 800]) s.staff(y, { tort: 0.02 });
  assert.equal(findLines(s.img).length, 4);
});

test("una foto amb ombra i la taula al voltant", () => {
  const s = sheet();
  for (const y of [250, 450, 650, 850]) s.staff(y, { x: 130, to: 870, tort: 0.01 });
  s.box(0, 0, 60, H, 70); s.box(W - 50, 0, 50, H, 70); s.box(0, 0, W, 50, 70); s.box(0, H - 60, W, 60, 70);
  for (let i = 0, y = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) for (let c = 0; c < 3; c++) s.img.data[i + c] *= 1 - 0.45 * ((x + y) / (W + H));
  const lines = findLines(s.img, true);
  assert.deepEqual(lines.map((l) => !!l.staves), [false, false, false, false]);
});

test("el text de sota l'última línia no es perd, i el peu de pàgina no compta", () => {
  const s = sheet();
  s.staff(150); s.staff(330);
  s.text(90, 560, 40); s.text(90, 600, 40); // més estrofes
  s.text(420, 1350, 8); // el peu
  const lines = px(findLines(s.img));
  assert.equal(lines.length, 4);
  assert.ok(lines[3][1] < 700);
});

test("un full només amb text va renglò a renglò; un de blanc o una foto sense música, no se sap", () => {
  const s = sheet();
  for (let y = 100; y < 700; y += 40) s.text(90, y, 40);
  assert.equal(findLines(s.img).length, 15);
  assert.deepEqual(findLines(sheet().img), []);
  assert.deepEqual(findLines(s.img, true), []);
});
