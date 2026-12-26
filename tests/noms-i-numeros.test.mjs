// Els noms compactes (src/lib/names.ts) i les caselles numèriques (src/lib/number-text.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

const { compactNames, shorterInstrument } = await import("../src/lib/names.ts");
const { cleanNumber, numberOf, numberText } = await import("../src/lib/number-text.ts");
const one = (n) => compactNames([n])(n);

test("nom i inicial del cognom", () => {
  assert.equal(one("Maria Puig"), "Maria P.");
  assert.equal(one("Anna Puig Vila"), "Anna P.");
  assert.equal(one("anna de la Torre"), "anna T.");
  assert.equal(one("Jaume d'Oriola"), "Jaume O.");
  assert.equal(one("Biel"), "Biel");
  assert.equal(one(""), "");
});

test("noms compostos: no es confonen amb el cognom", () => {
  assert.equal(one("Maria del Mar Puig"), "Maria del Mar P.");
  assert.equal(one("Maria del Mar"), "Maria del Mar");
  assert.equal(one("Maria de la Torre"), "Maria T.");
  assert.equal(one("Josep Maria Vila"), "Josep Maria V.");
  assert.equal(one("Josep Maria"), "Josep Maria");
  assert.equal(one("Joan Miquel"), "Joan M.");
});

test("si dues persones queden igual, s'hi afegeixen lletres", () => {
  const c = compactNames(["Maria Puig", "Maria Pou", "Maria Soler", "Pau Puig"]);
  assert.deepEqual(["Maria Puig", "Maria Pou", "Maria Soler", "Pau Puig"].map(c), ["Maria Pu.", "Maria Po.", "Maria S.", "Pau P."]);
  const d = compactNames(["Maria Puig Vila", "Maria Puig Soler"]);
  assert.deepEqual([d("Maria Puig Vila"), d("Maria Puig Soler")], ["Maria Puig V.", "Maria Puig S."]);
  const e = compactNames(["Maria Pou", "Maria Pouet"]);
  assert.deepEqual([e("Maria Pou"), e("Maria Pouet")], ["Maria Pou", "Maria Poue."]);
  assert.equal(compactNames(["Maria Puig", "Maria Puig"])("Maria Puig"), "Maria P.");
});

test("esborrar i tornar a escriure un import no hi deixa cap 0 al davant", () => {
  assert.equal(cleanNumber("0150", 2), "150");
  assert.equal(cleanNumber("", 2), "");
  assert.equal(numberOf(""), 0);
  assert.equal(numberText(0, 2), "");
  assert.equal(numberText(0, 0, true), "0");
});

test("es pot escriure 0,50, amb coma o amb punt", () => {
  const typed = ["0", "0,", "0,5", "0,50"].map((t) => cleanNumber(t, 2));
  assert.deepEqual(typed, ["0", "0,", "0,5", "0,50"]);
  assert.equal(cleanNumber("0.50", 2), "0,50");
  assert.equal(cleanNumber(",5", 2), "0,5");
  assert.equal(numberOf("0,50"), 0.5);
  assert.equal(cleanNumber("12,345", 2), "12,34");
  assert.equal(cleanNumber("12,3", 0), "12");
  assert.equal(numberText(12.5, 2), "12,5");
  assert.equal(cleanNumber("1.500", 0), "1500");
  assert.equal(cleanNumber("1.500,50", 2), "1500,50");
});

test("el número de WhatsApp porta el prefix del país un sol cop", async () => {
  const { waNumber } = await load("lib/phone.ts");
  assert.equal(waNumber("600 000 111"), "34600000111");
  assert.equal(waNumber("+34 600 000 111"), "34600000111");
  assert.equal(waNumber("34600000111"), "34600000111");
  assert.equal(waNumber("0033 6 12 34 56 78"), "33612345678");
  assert.equal(waNumber("+376 300-111"), "376300111");
  assert.equal(waNumber(""), "");
  assert.equal(waNumber(undefined), "");
});

test("un instrument només s'escurça tant com calgui, i sense confondre'l amb un altre", () => {
  assert.deepEqual(shorterInstrument("Saxofon baríton"), ["Saxo baríton", "Saxo b."]);
  assert.deepEqual(shorterInstrument("Gralla dolça"), ["Gralla d.", "Gral. d."]);
  assert.deepEqual(shorterInstrument("Timbal de llautó"), ["Timbal ll.", "Timb. ll."]);
  assert.equal(shorterInstrument("Saxofon tenor 2")[1], "Saxo t. 2");
  assert.equal(shorterInstrument("Tècnic de FOH")[0], "Tècnic FOH");
  assert.equal(shorterInstrument("Guitarra elèctrica")[0], "Guitarra e.");
  assert.equal(shorterInstrument("Guitarra elèctrica", ["Guitarra elèctrica", "Guitarra espanyola"])[0], "Guitarra el.");
  assert.deepEqual(shorterInstrument("Sintetitzador"), ["Sintet."]);
  assert.deepEqual(shorterInstrument("Bateria"), []);
});
