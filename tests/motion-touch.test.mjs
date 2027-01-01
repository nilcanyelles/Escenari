// Tocar, desplegar, triar i afegir o treure files: src/lib/motion-touch.ts
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./support/app.mjs";

const { resized, rowMove, sink } = await load("lib/motion-touch.ts");
const still = { typing: false, folding: false };

test("el que es toca s'enfonsa poc, sigui petit o gran", () => {
  assert.equal(sink(40), 0.94);
  assert.equal(sink(150), 0.96);
  assert.equal(sink(1000), 0.985);
  assert.ok(sink(0) >= 0.94);
});

test("només es mouen les files que s'afegeixen o es treuen, no les llistes que canvien", () => {
  assert.equal(rowMove(1, 0, still), "in");
  assert.equal(rowMove(0, 1, still), "out");
  assert.equal(rowMove(1, 1, still), "none", "la provisional que es canvia per la desada");
  assert.equal(rowMove(40, 0, still), "none", "una llista nova no entra fila per fila");
  assert.equal(rowMove(0, 1, { ...still, typing: true }), "none", "una cerca");
  assert.equal(rowMove(2, 0, { ...still, folding: true }), "none", "ja ho mou el desplegable");
  assert.equal(rowMove(0, 0, still), "none");
});

test("un desplegable mou el bloc de més endins que ha canviat d'alçada", () => {
  const at = resized([{ el: "cap", was: 40, is: 40 }, { el: "caixa", was: 40, is: 200 }, { el: "pagina", was: 900, is: 1060 }]);
  assert.equal(at.el, "caixa");
  assert.equal(resized([{ el: "cap", was: 40, is: 40.4 }]), undefined);
});

test("les transicions de l'app fan servir la llista de durades", () => {
  const css = readFileSync(new URL("../style.css", import.meta.url), "utf8");
  const loose = [...css.matchAll(/transition: [^;}]*?(?<![\w.])0?\.\d+s[^;}]*/g)].length;
  assert.ok(loose < 20, `${loose} amb una durada pròpia (mode escenari, gràfics i portada d'obertura)`);
});
