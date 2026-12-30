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

// ---------- Un logo negre sense fons, en mode fosc surt en blanc ----------
const { logoIsInk, inkToWhite } = await load("lib/logo.ts");
const grey = [90, 90, 90, 255], half = [0, 0, 0, 120];

test("només es giren els logos negres i sense fons", () => {
  assert.equal(logoIsInk(image([60, clear], [40, black])), true);
  assert.equal(logoIsInk(image([92, clear], [8, black])), true, "de línia fina");
  assert.equal(logoIsInk(image([61, clear], [20, black], [15, grey], [4, white])), true, "amb grisos i una mica de blanc entremig");
  assert.equal(logoIsInk(image([70, clear], [20, black], [10, pink])), false, "amb color");
  assert.equal(logoIsInk(image([60, clear], [40, pink])), false);
  assert.equal(logoIsInk(image([60, clear], [40, white])), false, "ja és blanc");
  assert.equal(logoIsInk(image([30, black], [70, white])), false, "amb el seu propi fons");
  assert.equal(logoIsInk(image([100, black])), false, "un quadrat ple");
  assert.equal(logoIsInk(image([100, clear])), false, "buida");
});

test("el negre passa a blanc, els grisos es conserven i el que és transparent ho segueix sent", () => {
  const px = Array.from(image([1, black], [1, grey], [1, half], [1, white], [96, clear]));
  inkToWhite(px);
  assert.ok(px[0] > 240 && px[3] === 255);
  assert.ok(px[4] > 170 && px[4] < 255 && px[4] === px[5] && px[5] === px[6]);
  assert.deepEqual(px.slice(8, 12), [255, 255, 255, 120]);
  assert.deepEqual(px.slice(12, 16), [0, 0, 0, 255]);
  assert.equal(px[19], 0);
});

// ---------- Logos amb colors: només es gira el que es perdria ----------
const { adaptLogo } = await load("lib/logo.ts");
// Un dibuix de 40 x 40: cada peça és [x, y, ample, alt, color], una damunt de l'altra.
const draw = (...parts) => {
  const px = new Uint8ClampedArray(40 * 40 * 4);
  for (const [x, y, w, h, c] of parts) for (let b = y; b < y + h; b++) for (let a = x; a < x + w; a++) px.set(c, (b * 40 + a) * 4);
  return px;
};
const at = (px, x, y) => [...px.slice((y * 40 + x) * 4, (y * 40 + x) * 4 + 4)];

test("en fosc, el marge i les lletres negres surten en blanc, i els colors i el negre de dins no es toquen", () => {
  const px = draw([4, 4, 24, 24, black], [7, 7, 18, 18, pink], [14, 14, 4, 4, black], [32, 4, 4, 24, black]);
  assert.equal(adaptLogo(px, 40, 40, true), true);
  assert.ok(at(px, 5, 5)[0] > 240, "el marge");
  assert.ok(at(px, 33, 10)[0] > 240, "la lletra");
  assert.deepEqual(at(px, 10, 10), pink);
  assert.deepEqual(at(px, 15, 15), black, "el negre de dins del color");
  assert.deepEqual(at(px, 0, 0), clear);
});
test("en clar, les lletres blanques surten en negre; en fosc ja es llegeixen", () => {
  const parts = [[4, 4, 14, 24, pink], [24, 4, 4, 24, white]], light = draw(...parts), dark = draw(...parts);
  assert.equal(adaptLogo(light, 40, 40, false), true);
  assert.ok(at(light, 25, 10)[0] < 15);
  assert.deepEqual(at(light, 10, 10), pink);
  assert.equal(adaptLogo(dark, 40, 40, true), false);
  assert.deepEqual(dark, draw(...parts));
});
test("no es toquen els logos amb fons propi, les plaques ni les fotos", () => {
  const same = (parts, dark) => { const px = draw(...parts); assert.equal(adaptLogo(px, 40, 40, dark), false); assert.deepEqual(px, draw(...parts)); };
  same([[0, 0, 40, 40, black], [10, 10, 10, 10, pink]], true);
  same([[4, 4, 32, 32, black], [14, 14, 12, 12, pink]], true);
  const tone = (v) => [v, v, v, 255];
  same([[4, 4, 24, 24, tone(60)], [6, 6, 20, 20, pink], [30, 4, 6, 24, tone(65)]], true);
});

// ---------- La forma es detecta sola ----------
const { logoRatio, logoShape, LOGO_ASPECT } = await load("lib/logo.ts");
test("la forma del logo surt de la mida del dibuix, sencer i entre quadrat i tres a un", () => {
  assert.deepEqual(logoShape(800, 400), { w: 800, h: 400 });
  assert.deepEqual(logoShape(300, 500), { w: 500, h: 500 }, "alt: aire als costats");
  assert.deepEqual(logoShape(1200, 100), { w: 1200, h: 400 }, "molt llarg: aire a dalt i a baix");
  assert.equal(logoRatio("800:400"), 2);
});
test("les formes que ja hi havia desades es llegeixen igual", () => {
  assert.equal(logoRatio("1:1"), 1); assert.equal(logoRatio("4:3"), 4 / 3); assert.equal(logoRatio("16:9"), 16 / 9); assert.equal(logoRatio("3:1"), 3);
  for (const bad of ["", null, undefined, "hola", "0:1", "1:0"]) assert.equal(logoRatio(bad), 1);
  assert.ok(!LOGO_ASPECT.test("1:1; drop"));
});
