// Com surt el logo a la pestanya Grup: sobre quina placa i sense el marge buit (src/lib/logo.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

const { logoPlate, logoBounds } = await load("lib/logo.ts");
// Una imatge de 100 píxels: [quants, [r, g, b, a]]
const image = (...parts) => parts.flatMap(([n, px]) => Array.from({ length: n }, () => px).flat());
const clear = [0, 0, 0, 0], white = [255, 255, 255, 255], black = [10, 10, 10, 255], pink = [194, 37, 92, 255];

test("un logo blanc amb el fons transparent va sobre placa fosca", () => {
  assert.equal(logoPlate(image([70, clear], [30, white])), "fosca");
});
test("un logo fosc o de color va sobre placa clara", () => {
  assert.equal(logoPlate(image([70, clear], [30, black])), "clara");
  assert.equal(logoPlate(image([70, clear], [30, pink])), "clara");
});
test("un logo amb més negre que blanc es queda a la clara, i al revés a la fosca", () => {
  assert.equal(logoPlate(image([60, clear], [25, black], [15, white])), "clara");
  assert.equal(logoPlate(image([60, clear], [10, black], [30, white])), "fosca");
});
test("un logo que ja porta fons omple la placa", () => {
  assert.equal(logoPlate(image([80, pink], [20, white])), "plena");
});
test("una imatge buida no peta", () => assert.equal(logoPlate(image([100, clear])), "clara"));

// Un dibuix de `dots` píxels opacs dins d'una imatge de 10 x 10.
const drawn = (dots) => { const px = new Uint8Array(400); for (const [x, y, a = 255] of dots) px[(y * 10 + x) * 4 + 3] = a; return px; };
test("el marge buit del voltant del logo no compta", () => {
  assert.deepEqual(logoBounds(drawn([[3, 4], [6, 5]]), 10, 10), { x: 0.2, y: 0.3, w: 0.6, h: 0.4 });
});
test("un dibuix que arriba a les vores es queda sencer", () => {
  assert.deepEqual(logoBounds(drawn([[0, 0], [9, 9]]), 10, 10), { x: 0, y: 0, w: 1, h: 1 });
});
test("les restes gairebé transparents no compten, i una imatge buida es queda igual", () => {
  assert.deepEqual(logoBounds(drawn([[0, 0, 12], [5, 5]]), 10, 10), { x: 0.4, y: 0.4, w: 0.3, h: 0.3 });
  assert.deepEqual(logoBounds(drawn([]), 10, 10), { x: 0, y: 0, w: 1, h: 1 });
});
