// Les dreceres del mode escenari (src/lib/stage-keys.ts): el pedal i el teclat hi
// van sempre, menys mentre s'escriu.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

const { stageKey } = await load("lib/stage-keys.ts");
const KEYS = ["ArrowRight", "PageDown", "ArrowLeft", "PageUp", " "];
const press = (target, more = {}) => KEYS.map((key) => stageKey({ key, altKey: false, ctrlKey: false, metaKey: false, target, ...more }));
const ALL = ["next", "next", "prev", "prev", "scroll"], NONE = [null, null, null, null, null];

test("fletxes, pàgines i espai, a la partitura", () => {
  assert.deepEqual(press({ tagName: "BODY" }), ALL);
  assert.deepEqual(press(null), ALL);
  assert.equal(stageKey({ key: "a", target: null }), null);
  assert.deepEqual(["ArrowUp", "ArrowDown"].map((key) => stageKey({ key, target: { tagName: "BODY" } })), ["faster", "slower"]);
});

test("amb un botó triat amb el tabulador, l'espai el prem i les altres tecles avancen", () => {
  for (const tagName of ["BUTTON", "A"]) assert.deepEqual(press({ tagName }), ["next", "next", "prev", "prev", null]);
});

test("escrivint el nom d'un canal, les tecles escriuen", () => {
  for (const t of [{ tagName: "INPUT", type: "text" }, { tagName: "INPUT", type: "number" }, { tagName: "TEXTAREA" }, { tagName: "SELECT" }, { tagName: "DIV", isContentEditable: true }]) assert.deepEqual(press(t), NONE);
});

test("després de tocar una barra de volum, el pedal continua anant", () => {
  assert.deepEqual(press({ tagName: "INPUT", type: "range" }), ALL);
  assert.equal(stageKey({ key: "ArrowUp", target: { tagName: "INPUT", type: "range" } }), null); // amunt i avall sí que la mouen
});

test("les dreceres del navegador es queden al navegador", () => {
  for (const k of ["altKey", "ctrlKey", "metaKey"]) assert.deepEqual(press({ tagName: "BODY" }, { [k]: true }), NONE);
});
