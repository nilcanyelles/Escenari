// Els colors d'un grup (src/lib/band-colors.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";
const { COLOR_PAIRS, toHsl, toHex, logoColors } = await load("lib/band-colors.ts");
const paint = (...parts) => parts.flatMap(([n, c]) => Array.from({ length: n }, () => c)).flat();

test("anar i tornar dels mandos no canvia el color a la vista", () => {
  for (const c of [...COLOR_PAIRS.flatMap((x) => x.pair), "#000000", "#ffffff", "#808080"]) {
    const back = toHex(toHsl(c)), at = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
    for (const i of [0, 1, 2]) assert.ok(Math.abs(at(c, i) - at(back, i)) <= 4, c + " " + back);
  }
});
test("del logo, els dos colors que més es veuen; el blanc, el negre i el gris no compten", () => {
  assert.deepEqual(logoColors(paint([60, [255, 255, 255, 255]], [30, [220, 30, 40, 255]], [10, [30, 80, 220, 255]])), ["#dc1e28", "#1e50dc"]);
  assert.equal(logoColors(paint([50, [0, 0, 0, 255]], [50, [200, 200, 200, 255]], [90, [255, 0, 0, 0]])), null);
  const one = logoColors(paint([10, [220, 30, 40, 255]]));
  assert.equal(one[0], "#dc1e28"); assert.notEqual(one[1], one[0]);
});
