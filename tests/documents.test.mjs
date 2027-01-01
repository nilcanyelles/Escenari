// «Documents», el drive del grup: src/lib/drive.ts, src/lib/drive-data.ts i la pantalla.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { load } from "./support/app.mjs";
const { shown, spaceState, usageOf, megas, clock } = await load("lib/drive.ts");
const F = [["a", "foto", "x"], ["b", "video", null], ["c", "premsa", "x"], ["d", "foto", null]].map(([id, kind, folderId]) => ({ id, kind, folderId }));
const ids = (r) => [r.media, r.press].map((l) => l.map((f) => f.id).join("")).join("|");

test("«Tot» ensenya fotos i vídeos junts, en ordre, i la premsa a part", () => assert.equal(ids(shown(F, "tot", null)), "abd|c"));
test("es pot triar un sol tipus, i una carpeta", () => {
  assert.equal(ids(shown(F, "foto", null)), "ad|");
  assert.equal(ids(shown(F, "premsa", null)), "|c");
  assert.equal(ids(shown(F, "tot", "x")), "a|c");
  assert.equal(ids(shown(F, "video", "x")), "|");
});
test("l'avís de l'espai mira el de tota l'app, que és el que Vercel compta", () => {
  const u = (all) => ({ audios: 1, scores: 2, other: 3, all, limit: 100 });
  assert.deepEqual([79, 80, 99, 100, 120].map((n) => spaceState(u(n))), ["good", "low", "low", "full", "full"]);
  assert.equal(usageOf(u(50)), 6);
});
test("les mides i les durades es llegeixen bé", () => {
  assert.deepEqual([0, 20000, 600000, 2e6, 244e6, 1.25e9].map(megas), ["0 MB", "0,1 MB", "0,6 MB", "2 MB", "244 MB", "1,3 GB"]);
  assert.deepEqual([9, 32, 75].map(clock), ["0:09", "0:32", "1:15"]);
});
test("encara no es pot pujar res: la pantalla no crida cap acció ni té cap camp de fitxer", () => {
  const s = ["GroupDrive", "DriveViewer"].map((f) => readFileSync(`src/components/${f}.tsx`, "utf8")).join("");
  assert.doesNotMatch(s, /Action\b|fetch\(|type="file"/);
  const d = readFileSync("src/lib/drive-data.ts", "utf8");
  assert.doesNotMatch(d, /\b(insert|update|delete)\b/i);
});
test("qui no pot entrar a Documents no en rep res", () => assert.match(readFileSync("src/app/(artist)/artista/grup/page.tsx", "utf8"), /caps\.riders \|\| caps\.contacts \? getDrive\(bandId\) : undefined/));
