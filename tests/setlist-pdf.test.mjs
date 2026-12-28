// El PDF d'una setlist: fulls A4, totes les cançons i res de qui l'ha creat (src/lib/setlist-pdf.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { load } from "./support/app.mjs";

const { setlistPdf, sheetsOf, inkOf } = await load("lib/setlist-pdf.ts");
const songs = (n, title = "Cançó inventada") => Array.from({ length: n }, (_, i) => ({ title: `${title} ${i + 1}`, duration: "3:10", notes: i % 4 ? "" : "Enllaça amb la següent" }));
const make = (list, more = {}) => setlistPdf({ name: "Festa major", bandName: "Grup de prova", color: "#8b7bff", songs: list, ...more });

test("tots els fulls són A4 drets", async () => {
  for (const n of [0, 1, 12, 45, 120]) {
    const { bytes, sheets } = await make(songs(n)), pages = (await PDFDocument.load(bytes)).getPages();
    assert.equal(pages.length, sheets);
    for (const p of pages) assert.deepEqual([Math.round(p.getWidth()), Math.round(p.getHeight())], [595, 842]);
  }
});
test("un bolo normal hi cap en un sol full, i un de molt llarg en fa més", async () => {
  assert.equal((await make(songs(20))).sheets, 1);
  assert.ok((await make(songs(60))).sheets > 1);
});
test("cap cançó no es perd en passar de full", () => {
  assert.deepEqual(sheetsOf([10, 10, 10, 10, 10], 25, 30), [[0, 1], [2, 3, 4]]);
  assert.deepEqual(sheetsOf([], 25, 30), [[]]);
  assert.deepEqual(sheetsOf([50, 10], 25, 30), [[0], [1]]); // una que sola ja no hi cap
});
test("ni emojis, ni altres alfabets, ni paraules inacabables no el fan petar", async () => {
  await make([{ title: "Festa 🎉 Калинка", duration: "", notes: "l·l — “cometes” 🎺" }, { title: "a".repeat(400), duration: "3", notes: "" }], { name: "🎉", bandName: "" });
});
test("el PDF no diu qui l'ha fet", async () => {
  const doc = await PDFDocument.load((await make(songs(3))).bytes);
  assert.equal(doc.getAuthor(), undefined);
  assert.equal(doc.getTitle(), "Festa major · Grup de prova");
});
test("un color massa clar s'enfosqueix per llegir-se en paper", () => {
  assert.ok(inkOf("#ffee88").every((v, i) => v < [1, 0.94, 0.54][i]));
  assert.deepEqual(inkOf("#200040"), [32 / 255, 0, 64 / 255]);
  assert.equal(inkOf("").length, 3);
});
