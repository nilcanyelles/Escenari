// Sobre quina placa surt el logo a la pestanya Grup (src/lib/logo.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

const { logoPlate } = await load("lib/logo.ts");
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
