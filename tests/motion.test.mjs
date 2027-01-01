// Com entren i surten finestres i pantalles: src/lib/motion.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lookOf, offset, pageMove, toMs } from "../src/lib/motion.ts";

const at = (b) => pageMove({ added: false, removed: false, preview: false, under: false, arrived: false, back: false, system: false, ...b });

test("cada finestra es mou segons com queda a la pantalla", () => {
  assert.equal(lookOf({ top: 300, bottom: 800, width: 390, height: 500 }, 390, 800), "sheet");
  assert.equal(lookOf({ top: 0, bottom: 800, width: 390, height: 800 }, 390, 800), "full");
  assert.equal(lookOf({ top: 250, bottom: 500, width: 320, height: 250 }, 390, 800), "box");
  assert.equal(lookOf({ top: 300, bottom: 800, width: 560, height: 500 }, 1400, 800), "box");
  assert.deepEqual(offset("sheet", { top: 300 }, 800), { translate: "0 500px" });
});

test("obrir i tancar un esdeveniment", () => {
  assert.equal(at({ added: true, preview: true }), "enter");
  assert.equal(at({ added: true, removed: true, preview: true }), "carry", "la de debò substitueix la provisional sense tornar a entrar");
  assert.equal(at({ added: true, under: true }), "carry");
  assert.equal(at({ removed: true, preview: true, arrived: true }), "none");
  assert.equal(at({ removed: true, back: true }), "leave");
  assert.equal(at({ removed: true, preview: true, under: true }), "leave", "el formulari que es tanca abans d'arribar");
  assert.equal(at({ added: true, preview: true, under: true }), "enter", "el formulari, a sobre de l'esdeveniment");
  assert.equal(at({ added: true, removed: true, back: true }), "leave", "del formulari a l'esdeveniment");
});

test("si és el telèfon qui torna enrere, no es mou dos cops", () => {
  assert.equal(at({ removed: true, back: true, system: true }), "none");
  assert.equal(at({ added: true, back: true, system: true }), "none");
  assert.equal(at({ added: true, removed: true, back: true, system: true }), "carry");
});

test("les durades són als estils i cap no passa de 300 ms", () => {
  const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
  for (const name of ["--t-tap", "--t-small", "--t-out", "--t-screen"]) {
    const ms = toMs(css.match(new RegExp(`${name}: ([^;]+);`))[1]);
    assert.ok(ms >= 80 && ms <= 300, `${name}: ${ms}`);
  }
  assert.equal(toMs(".25s"), 250);
  assert.equal(toMs(" 160ms "), 160);
  assert.equal(toMs(""), 0);
});
