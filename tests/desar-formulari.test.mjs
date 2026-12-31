// Punt 37: el botó «Desa» del formulari (src/lib/save-touched.ts).
import assert from "node:assert/strict";
import { test } from "node:test";
import "./support/app.mjs";

const { saveTouched } = await import("../src/lib/save-touched.ts");

test("es desa només el que s'ha tocat, i ja no hi queda res pendent", async () => {
  const touched = new Set(["info", "ruta"]), saved = [];
  await saveTouched(touched, async (saveIf) => { for (const k of ["info", "ruta", "despeses"]) await saveIf(k, async () => { saved.push(k); }); });
  assert.deepEqual([saved, [...touched]], [["info", "ruta"], []]);
});

test("un canvi fet mentre es desa hi queda pendent", async () => {
  const touched = new Set(["info"]);
  await saveTouched(touched, (saveIf) => saveIf("info", async () => { touched.add("info"); touched.add("despeses"); }));
  assert.deepEqual([...touched].sort(), ["despeses", "info"]);
});

test("si falla, torna a quedar pendent el que no s'ha desat, i el que sí, no", async () => {
  const touched = new Set(["info", "ruta", "despeses"]);
  await assert.rejects(saveTouched(touched, async (saveIf) => {
    await saveIf("info", async () => {});
    await saveIf("ruta", async () => { throw new Error("sense connexió"); });
    await saveIf("despeses", async () => {});
  }));
  assert.deepEqual([...touched].sort(), ["despeses", "ruta"]);
});
