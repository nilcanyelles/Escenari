// La veu de cadascú al mode escenari (src/lib/stage-voices.ts): quins botons hi ha, quina
// s'obre d'entrada i amb què s'obre cada cançó.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

const { voicesOf, myVoice, scoreFor, hasVoice, opensWith, sings } = await load("lib/stage-voices.ts");
const song = (scores = [], more = {}) => ({ scores: scores.map((instrument) => ({ instrument })), instruments: [], lyrics: "", ...more });

test("un botó per instrument, «Totes les veus» al davant i la veu al final", () => {
  assert.deepEqual(voicesOf([song(["Clarinet", "Totes les veus"]), song(["clarinet"], { instruments: ["Gralla"], lyrics: "La la" })]), ["Totes les veus", "Clarinet", "Gralla", "Veu"]);
  assert.deepEqual(voicesOf([song(["Clarinet"])]), ["Clarinet"]);
  assert.deepEqual(voicesOf([song()]), []);
});

test("s'obre la que un toca, si no se n'ha triat cap altra", () => {
  const voices = ["Totes les veus", "Clarinet", "Gralla", "Veu"];
  assert.equal(myVoice(null, ["Gralla"], voices), "Gralla");
  assert.equal(myVoice("Clarinet", ["Gralla"], voices), "Clarinet");
  assert.equal(myVoice(null, ["Gralla 2"], voices), "Gralla");
  assert.equal(myVoice(null, ["Gralla dolça"], voices), "Gralla");
  assert.equal(myVoice(null, ["Tuba"], voices), "Totes les veus");
  assert.equal(myVoice("Tuba", ["Veu"], voices), "Veu"); // la triada ja no hi és
  assert.equal(myVoice(null, [], []), "Totes les veus");
});

test("la partitura de la veu i, si no hi és, la que més s'hi acosta", () => {
  const s = [{ instrument: "Totes les veus" }, { instrument: "Clarinet 1" }, { instrument: "Clarinet 2" }];
  assert.equal(scoreFor(s, "Clarinet 2"), 2);
  assert.equal(scoreFor(s, "Clarinet"), 1);
  assert.equal(scoreFor(s, "Tuba"), 0);
  assert.equal(scoreFor([{ instrument: "Gralla" }], "Tuba"), 0);
  assert.equal(scoreFor([], "Tuba"), -1);
});

test("les cançons que no tenen la veu triada surten més grises", () => {
  assert.equal(hasVoice(song(["Clarinet 1"]), "Clarinet 2"), false);
  assert.equal(hasVoice(song(["Clarinet"]), "Clarinet 2"), true);
  assert.equal(hasVoice(song(["Totes les veus"]), "Clarinet"), false);
  assert.equal(hasVoice(song([], { lyrics: "La la" }), "Veu"), true);
  assert.equal(hasVoice(song([], { lyrics: "La la" }), "Clarinet"), false);
});

test("qui canta hi veu la lletra; els altres, la partitura", () => {
  const both = song(["Clarinet"], { lyrics: "La la" });
  assert.equal(opensWith(both, "Veu"), "lyrics");
  assert.equal(opensWith(both, "Cors 2"), "lyrics");
  assert.equal(opensWith(both, "Clarinet"), "score");
  assert.equal(opensWith(song([], { lyrics: "La la" }), "Clarinet"), "lyrics");
  assert.equal(opensWith(song(["Clarinet"]), "Veu"), "score");
  assert.equal(opensWith(song(), "Veu"), "none");
  assert.equal(sings("Totes les veus"), false);
});
