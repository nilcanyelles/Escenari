// Els acords de la lletra (src/lib/chords.ts i chords-detect.ts): com es llegeixen,
// com es transporten i com s'ajunten amb la lletra en enganxar-la.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./support/app.mjs";

const { transposeChord, transposeKey, chordWords, parseKey, keyPitch, keyOfLyrics, parseChord, chordsUsed } = await load("lib/chords.ts");
const { convertChordLyrics } = await load("lib/chords-detect.ts");
const up = (chords, semis, key = "") => chords.split(" ").map((c) => transposeChord(c, semis, parseKey(key))).join(" ");

test("sense transportar, cada acord surt tal com s'ha escrit", () => {
  const written = "Bb Eb7 A# D#m7 Gb Cb E# Sib Fa#m Do/Sol C7(#9) sib SOL N.C. Tornada";
  assert.equal(up(written, 0, "F"), written);
  assert.equal(up(written, 0), written);
  assert.equal(up(written, 12, "F"), written);
  assert.equal(up(written, -12, "F"), written);
});

test("en transportar, el to tria entre bemolls i sostinguts", () => {
  assert.equal(up("C Am F G", 1, "C"), "Db Bbm Gb Ab");
  assert.equal(up("C Am F G", 2, "C"), "D Bm G A");
  assert.equal(up("C Em F G", 4, "C"), "E G#m A B");
  assert.equal(up("G D Em C", 1, "G"), "Ab Eb Fm Db");
  assert.equal(up("F Bb C Dm", 2, "F"), "G C D Em");
  assert.equal(up("D A Bm G", 2, "D"), "E B C#m A");
  assert.equal(up("Am F C G", 2, "Am"), "Bm G D A");
  assert.equal(up("Am Dm E", 4, "Am"), "C#m F#m G#");
  assert.equal(up("E B C#m", -1, "E"), "Eb Bb Cm");
});

test("els acords de fora del to també guarden el seu grau", () => {
  assert.equal(up("C Bb Ab Eb", 7, "C"), "G F Eb Bb"); // en Sol, mai D# ni A#
  assert.equal(up("G Bb Eb", 2, "G"), "A C F");
  assert.equal(up("D/F# G A7", 1, "D"), "Eb/G Ab Bb7");
  assert.equal(up("A7 Dm", 1, "Dm"), "Bb7 Ebm");
  assert.equal(/E#|B#|Cb|Fb|##|bb/.test([...Array(12).keys()].map((n) => up("C C# Db D D# Eb E F F# Gb G G# Ab A A# Bb B", n, "C")).join(" ")), false);
});

test("pujar i tornar a baixar deixa les mateixes notes, i els mateixos noms sense alteracions rares", () => {
  const notes = (list) => list.map((c) => keyPitch(c)).join(" ");
  for (const [key, chords] of [["C", "C Dm Em F G Am Bdim"], ["Eb", "Eb Fm Gm Ab Bb Cm"], ["F#m", "F#m A B C#m D E"], ["Bbm", "Bbm Db Eb Gb Ab"]]) {
    for (let n = 1; n < 12; n++) {
      const k = parseKey(key), there = chords.split(" ").map((c) => transposeChord(c, n, k));
      const back = there.map((c) => transposeChord(c, -n, keyOfLyrics("[" + transposeChord(key, n, k) + "]", "")));
      assert.equal(notes(back), notes(chords.split(" ")), `${key} +${n}: ${there.join(" ")}`);
      if (key !== "Bbm") assert.equal(back.join(" "), chords, `${key} +${n}: ${there.join(" ")}`); // Mi bemoll menor té un Cb, que aquí s'escriu B
    }
  }
});

test("els acords en català es transporten i es queden en català", () => {
  assert.equal(up("Do", 2), "Re");
  assert.equal(up("Sol", 2), "La");
  assert.equal(up("Do Rem Mim Fa Sol7 Lam Sidim", 2, "Do"), "Re Mim Fa#m Sol La7 Sim Do#dim");
  assert.equal(up("Do Sib Lab", 5, "Do"), "Fa Mib Reb");
  assert.equal(up("Domaj7 Fa#m7b5 Sol/Si Sibadd9", 1, "Do"), "Rebmaj7 Solm7b5 Lab/Do Siadd9");
  assert.equal(up("do SOLm", 2, "Do"), "re LAm");
});

test("tota mena d'acords, i més d'un entre els mateixos claudàtors", () => {
  assert.equal(up("Cmaj7 Cm7b5 C7#9 C7sus4 C6/9 C° C+ C-7 CΔ Cø Cmi7 Cma7 Co7 C(add9) C7(b9) Cadd11 C13", 2, "C"),
    "Dmaj7 Dm7b5 D7#9 D7sus4 D6/9 D° D+ D-7 DΔ Dø Dmi7 Dma7 Do7 D(add9) D7(b9) Dadd11 D13");
  assert.equal(transposeChord("Am - F", 2, parseKey("C")), "Bm - G");
  assert.equal(transposeChord("Am-F", 2, parseKey("C")), "Bm-G");
  assert.equal(transposeChord("| C | G/B |", 2, parseKey("C")), "| D | A/C# |");
  assert.equal(transposeChord("(G)", 2), "(A)");
  assert.equal(transposeChord("C x2", 2), "D x2");
});

test("el que no és cap acord no es toca", () => {
  for (const t of ["Tornada", "La tornada", "Solo", "Final", "Chorus", "Bridge", "Coda", "Estrofa 2", "N.C.", "Do no sona", "x4", "A capella", "Fade out"]) {
    for (const n of [1, 2, 5, 11]) assert.equal(transposeChord(t, n), t);
  }
});

test("el to de la cançó, escrit de totes les maneres", () => {
  const k = (t) => { const r = parseKey(t); return r && "CDEFGAB"[r.step] + ({ 1: "#", "-1": "b" }[r.acc] || "") + (r.minor ? "m" : ""); };
  assert.deepEqual(["Am", "La m", "lam", "La menor", "A minor", "A-", "Amin"].map(k), Array(7).fill("Am"));
  assert.deepEqual(["Bb", "Sib", "Si b", "Si bemoll", "Bb major", "Sib M", "Bbmaj"].map(k), ["Bb", "Bb", "B", "Bb", "Bb", "Bb", "Bb"]);
  assert.deepEqual(["F#m", "Fa# menor", "Fa sostingut m", "C / Am", "G (celleta 2)"].map(k), ["F#m", "F#m", "F#m", "C", "G"]);
  assert.deepEqual(["", "Lliure", "variable", "Final"].map(k), [null, null, null, null]);
  assert.deepEqual(["C", "Do", "La m", "Sib", "B", "?"].map(keyPitch), [0, 0, 9, 10, 11, null]);
});

test("si la cançó no té to, mana el primer acord de la lletra", () => {
  const moved = (lyrics, key, n) => { const k = keyOfLyrics(lyrics, key); return [...lyrics.matchAll(/\[([^\]]+)\]/g)].map((m) => transposeChord(m[1], n, k)).join(" "); };
  assert.equal(moved("[F]Quan surt el [Bb]sol [C7]", "", 3), "Ab Db Eb7");
  assert.equal(moved("[Tornada] [Em]la [C]la", "", 2), "Tornada F#m D");
  assert.equal(moved("[E]a [A]b", "", 2), "F# B");
  assert.equal(keyOfLyrics("Sense cap acord", ""), null);
});

test("en enganxar una lletra, els acords s'ajunten tal com estan escrits", () => {
  assert.equal(convertChordLyrics("Do        Sol7\nQuan surt el sol"), "[Do]Quan surt [Sol7]el sol");
  assert.equal(convertChordLyrics("Bb     Eb\nUna lletra"), "[Bb]Una lle[Eb]tra");
  assert.equal(convertChordLyrics("C#m7b5          G7(b9)\n\nLletra"), "[C#m7b5] [G7(b9)]\n\nLletra");
});

test("una línia de lletra no es confon mai amb una d'acords", () => {
  for (const t of ["sol     la     si", "SOL     LA     SI", "La nit és llarga", "Mi    amor", "DO    RE    MI", "A la plaça", "Fa      fred"]) assert.equal(convertChordLyrics(t + "\nI ja està"), t + "\nI ja està");
  assert.ok(parseChord("La"));
});

test("els acords no parteixen mai una paraula ni els espais", () => {
  const flat = (line) => chordWords(line).map((w) => (w ? w.map((c) => (c.chord ? `[${c.chord}]` : "") + c.text).join("") : " ")).join("");
  for (const line of ["[Bb]Quan surt el sol a la [Eb]plaça gran", "Canta[Am]rem to[F]ta la nit", "la[C]la[G7]la", "[Do] [Fa] [Sol]", "sense acords"]) assert.equal(flat(line), line);
  assert.deepEqual(chordWords("Canta[Am]rem to[F]ta").map((w) => w && w.map((c) => c.text)), [["Canta", "rem"], null, ["to", "ta"]]);
});

test("un acord amb poc text fins al següent eixampla la paraula; amb prou, no", () => {
  const loose = (line) => chordWords(line).flatMap((w) => w || []).filter((c) => c.chord).map((c) => !!c.loose);
  assert.deepEqual(loose("[Sol7][Lam]Ai"), [false, true]);
  assert.deepEqual(loose("I ve la [Sol7]nit cantarem [Do]ai"), [true, true]);
  assert.deepEqual(loose("la[C]la[G7]la"), [false, true]);
});

test("el to transportat es llegeix com el de la cançó", () => {
  assert.equal(transposeKey("Bb", 0), "Bb");
  assert.equal(transposeKey("Bb", 2), "C");
  assert.equal(transposeKey("La m", 3), transposeKey("Lam", 3));
  assert.equal(transposeKey("", 3), "");
});

test("els acords que ja surten a la lletra, per ordre, un sol cop i sense els noms de les parts", () => {
  assert.deepEqual(chordsUsed("[Tornada]\n[Am]Quan [F]surt el [Am]sol\n[ C7 ]la [Do/Sol]la [] ["), ["Am", "F", "C7", "Do/Sol"]);
  assert.deepEqual(chordsUsed("sense acords"), []);
});
