// Els fulls per imprimir les partitures: verticals, o horitzontals si totes ho són (src/lib/print-sheets.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, degrees } from "pdf-lib";
import { load } from "./support/app.mjs";

const { sheetsPdf, layoutFor } = await load("lib/print-sheets.ts");
const UP = [595, 842], DOWN = [842, 595];
async function sheets(size, pages) {
  const doc = await PDFDocument.create();
  for (const [w, h, turn = 0] of pages) { const p = doc.addPage([w, h]); p.setRotation(degrees(turn)); p.drawLine({ start: { x: 9, y: 9 }, end: { x: 50, y: 9 } }); }
  const out = await PDFDocument.load(await sheetsPdf(doc, pages.length, size));
  return out.getPages().map((p) => (p.getWidth() > p.getHeight() ? "horitzontal" : "vertical"));
}

test("A4: horitzontal només si totes les partitures ho són", async () => {
  assert.deepEqual(await sheets("A4", [DOWN, DOWN]), ["horitzontal", "horitzontal"]);
  assert.deepEqual(await sheets("A4", [UP, UP]), ["vertical", "vertical"]);
  assert.deepEqual(await sheets("A4", [DOWN, UP]), ["vertical", "vertical"]);
});
test("A6: el full també es posa horitzontal, amb quatre per full", async () => {
  assert.deepEqual(await sheets("A6", [DOWN, DOWN, DOWN, DOWN, DOWN]), ["horitzontal", "horitzontal"]);
  assert.deepEqual(await sheets("A6", [DOWN, UP]), ["vertical"]);
});
test("cada partitura queda dreta dins del seu tros de full", () => {
  for (const size of ["A5", "A6"]) for (const lying of [true, false]) {
    const l = layoutFor(size, lying);
    assert.equal(l.sheetW / l.cols > l.sheetH / l.rows, lying, `${size} ${lying}`);
    assert.equal(l.cols * l.rows, size === "A5" ? 2 : 4);
  }
});
test("compta el gir que ja porti la pàgina", async () => {
  assert.deepEqual(await sheets("A4", [[595, 842, 90], [595, 842, 270], DOWN]), ["horitzontal", "horitzontal", "horitzontal"]);
  assert.deepEqual(await sheets("A4", [[842, 595, 90]]), ["vertical"]);
});
